-- 0007 Table lock, bill and cancel rules (25 Dec 2026)
-- 1) Cancelling the only order on a table closes the empty bill and frees the table.
-- 2) Cancelling food that is already cooked (ready / served) no longer puts its ingredients back in stock.
-- 3) A bill can't be settled or paid until every order on it is served or cancelled.
-- 4) The first QR order locks the table to that phone. Other phones must ask to join, and a phone on the
--    table allows or denies them. Staff can release the table. The list belongs to the bill, so it ends with it.
-- Run this BEFORE deploying the new website. The previous website keeps working with it (without locking).

-- ── 1. Cancelling the only order frees the table ──────────────────────────────
create or replace function private.on_order_after_update() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    -- Same lock order as place_order_core (table, then bill), so a new order can't slip in between.
    perform 1 from public.dining_tables where id = new.table_id for update;
    perform private.recalc_bill(new.bill_id);
    perform private.auto_toggle_menu(new.restaurant_id);
    -- Keep the bill if any online payment was started, so that money is never left without a bill.
    update public.bills b set status = 'cancelled'
      where b.id = new.bill_id and b.status = 'open'
        and not exists (select 1 from public.orders o where o.bill_id = b.id and o.status <> 'cancelled')
        and not exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'failed');
    if found then
      update public.dining_tables set status = 'free' where id = new.table_id;
    end if;
  end if;
  return null;
end $$;

-- ── 2. Cooked food does not go back into stock ────────────────────────────────
create or replace function private.on_order_update() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  new.updated_at := now();
  if new.status = 'ready' and old.status <> 'ready' then new.ready_at := now(); end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_at := now();
    new.cancelled_by := auth.uid();
    if old.status not in ('ready', 'served') then
      with back as (
        select rl.inventory_item_id, sum(rl.qty * oi.qty) q
        from public.order_items oi join public.recipe_lines rl on rl.menu_item_id = oi.menu_item_id
        where oi.order_id = new.id group by 1
      ), upd as (
        update public.inventory_items ii set stock = ii.stock + back.q, updated_at = now()
        from back where ii.id = back.inventory_item_id returning ii.id, back.q
      )
      insert into public.inventory_txns (restaurant_id, inventory_item_id, change, reason, ref_id)
      select new.restaurant_id, upd.id, upd.q, 'order_cancel', new.id from upd;
    end if;
  end if;
  return new;
end $$;

-- ── 3. No bill until every item is served ─────────────────────────────────────
create or replace function private.require_all_served(p_bill uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  -- Lock the table first (as place_order_core does), so an order being placed right now is counted.
  perform 1 from public.dining_tables where id = (select table_id from public.bills where id = p_bill) for update;
  select count(*) into n from public.orders where bill_id = p_bill and status not in ('served', 'cancelled');
  if n > 0 then
    raise exception 'The bill can be made only after every item is served. Orders still open: %. Mark them served or cancel them first.', n using errcode = 'TC002';
  end if;
end $$;
revoke all on function private.require_all_served(uuid) from public, anon, authenticated;

create or replace function private.staff_settle_bill_core(p_bill uuid, p_method text, p_ref text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_rid uuid; b public.bills; v_due numeric;
begin
  select restaurant_id into v_rid from public.bills where id = p_bill;
  if v_rid is null or v_rid <> private.my_restaurant() or private.my_role() not in ('owner','manager','cashier','waiter') then
    raise exception 'FORBIDDEN';
  end if;
  if p_method not in ('Cash','Card','UPI','Razorpay','Complimentary') then raise exception 'BAD_METHOD'; end if;
  if p_method = 'Complimentary' and not private.is_admin() then raise exception 'ONLY_MANAGER_COMPLIMENTARY'; end if;
  perform private.require_all_served(p_bill);
  if p_method = 'Complimentary' then
    update public.bills set discount = 999999999 where id = p_bill and status = 'open';
  end if;
  perform private.recalc_bill(p_bill);
  select * into b from public.bills where id = p_bill;
  v_due := greatest(b.total - b.paid_amount, 0);
  if b.status = 'open' and v_due > 0 then
    insert into public.payments (restaurant_id, bill_id, provider, amount, status, provider_payment_id)
    values (b.restaurant_id, b.id, case p_method when 'Cash' then 'cash' when 'Card' then 'card' when 'Razorpay' then 'razorpay' else 'upi' end,
      v_due, 'paid', p_ref);
  end if;
  return private.settle_bill_core(p_bill, p_method, p_ref);
end $$;

-- ── 4. Table lock ─────────────────────────────────────────────────────────────
-- device = random secret kept in the guest's browser. Never returned to anyone.
create table if not exists private.bill_guests (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills(id) on delete cascade,
  device text not null,
  name text,
  status text not null check (status in ('allowed', 'pending', 'denied')),
  created_at timestamptz not null default now(),
  unique (bill_id, device)
);
create index if not exists bill_guests_created on private.bill_guests (created_at);
alter table private.bill_guests enable row level security;
revoke all on private.bill_guests from public, anon, authenticated;

create or replace function private.check_device(p_device text) returns void
language plpgsql immutable set search_path to '' as $$
begin
  if p_device is not null and p_device !~ '^[0-9a-f]{32}$' then
    raise exception 'Invalid input: Please refresh the page and try again.' using errcode = '22023';
  end if;
end $$;

-- 'open' = nobody has locked this bill (staff opened it, or staff released the table)
create or replace function private.guest_access(p_bill uuid, p_device text) returns text
language sql stable security definer set search_path to '' as $$
  select case when not exists (select 1 from private.bill_guests where bill_id = p_bill and status = 'allowed') then 'open'
    else coalesce((select status from private.bill_guests where bill_id = p_bill and device = p_device), 'none') end
$$;

create or replace function private.require_guest_access(p_bill uuid, p_device text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if private.guest_access(p_bill, p_device) not in ('open', 'allowed') then
    raise exception 'This table is in use by another guest. Ask to join the table first.' using errcode = 'TC003';
  end if;
end $$;

drop function if exists private.guest_bill_core(text);
create or replace function private.guest_bill_core(p_token text, p_device text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t public.dining_tables; b public.bills; v_bill uuid; v_open uuid; v_access text := 'open'; v_has boolean := false;
begin
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select id into v_open from public.bills where table_id = t.id and status = 'open';
  if v_open is not null then v_access := private.guest_access(v_open, p_device); end if;

  if v_open is not null and v_access in ('open', 'allowed') then
    select * into b from public.bills where id = v_open; v_has := true;
  else
    -- the receipt of this phone's last visit
    select x.* into b from public.bills x where x.table_id = t.id and x.status = 'paid'
      and x.paid_at > now() - interval '30 minutes' and private.guest_access(x.id, p_device) in ('open', 'allowed')
      -- on a locked table, only a phone that was on that bill
      and (v_open is null or exists (select 1 from private.bill_guests g where g.bill_id = x.id and g.device = p_device))
      -- the next guests' cancelled order matters more than the last guests' paid bill
      and not exists (select 1 from public.orders o join public.bills cb on cb.id = o.bill_id and cb.status = 'cancelled'
        where o.table_id = t.id and o.created_at > x.paid_at and o.cancelled_at > now() - interval '15 minutes'
          and private.guest_access(cb.id, p_device) in ('open', 'allowed'))
      order by x.paid_at desc limit 1;
    v_has := found;
    if not v_has and v_open is null then
      select o.bill_id into v_bill from public.orders o join public.bills cb on cb.id = o.bill_id and cb.status = 'cancelled'
        where o.table_id = t.id and o.cancelled_at > now() - interval '15 minutes'
          and private.guest_access(cb.id, p_device) in ('open', 'allowed')
        order by o.cancelled_at desc limit 1;
    end if;
  end if;
  if v_has then v_bill := b.id; end if;
  return jsonb_build_object(
    'table_status', t.status,
    'access', v_access,
    'phones', case when v_access = 'allowed' then coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'status', g.status,
        'me', g.device = p_device) order by g.created_at) from private.bill_guests g where g.bill_id = v_open), '[]') else '[]'::jsonb end,
    'bill', case when v_has then jsonb_build_object('id', b.id, 'status', b.status, 'invoice_no', b.invoice_no, 'subtotal', b.subtotal,
      'discount', b.discount, 'service_charge', b.service_charge, 'cgst', b.cgst, 'sgst', b.sgst,
      'round_off', b.round_off, 'total', b.total, 'paid_amount', b.paid_amount, 'payment_method', b.payment_method, 'paid_at', b.paid_at) end,
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'kot_no', o.kot_no, 'status', o.status,
       'created_at', o.created_at, 'items', (select jsonb_agg(jsonb_build_object('name', oi.name, 'qty', oi.qty, 'price', oi.price, 'is_veg', oi.is_veg))
          from public.order_items oi where oi.order_id = o.id)) order by o.created_at)
       from public.orders o where o.bill_id = v_bill), '[]'));
end $$;

drop function if exists private.guest_place_order_core(text, jsonb, text, text);
create or replace function private.guest_place_order_core(p_token text, p_items jsonb, p_note text, p_name text, p_device text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t public.dining_tables; v_bill uuid; v_recent int; j jsonb;
begin
  -- Locking the table row means two phones ordering at the same moment can't both be first.
  select * into t from public.dining_tables where qr_token = p_token and is_active for update;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select id into v_bill from public.bills where table_id = t.id and status = 'open';
  if v_bill is not null then perform private.require_guest_access(v_bill, p_device); end if;
  -- basic abuse guard: max 6 orders per table per 10 minutes
  select count(*) into v_recent from public.orders where table_id = t.id and created_at > now() - interval '10 minutes';
  if v_recent >= 6 then raise exception 'TOO_MANY_ORDERS'; end if;
  j := private.place_order_core(t.id, p_items, p_note, p_name, 'qr');
  v_bill := (j->>'bill_id')::uuid;
  if p_device is not null and private.guest_access(v_bill, p_device) = 'open' then
    insert into private.bill_guests (bill_id, device, name, status) values (v_bill, p_device, left(nullif(trim(p_name), ''), 40), 'allowed')
      on conflict (bill_id, device) do update set status = 'allowed';
    delete from private.bill_guests g using public.bills x where g.created_at < now() - interval '2 days' and x.id = g.bill_id and x.status <> 'open';
  end if;
  return j;
end $$;

drop function if exists private.guest_request_core(text, text);
create or replace function private.guest_request_core(p_token text, p_kind text, p_device text) returns void
language plpgsql security definer set search_path to '' as $$
declare t public.dining_tables; v_bill uuid;
begin
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  if p_kind not in ('waiter','water','bill','cleaning') then raise exception 'BAD_KIND'; end if;
  select id into v_bill from public.bills where table_id = t.id and status = 'open';
  if v_bill is not null then perform private.require_guest_access(v_bill, p_device); end if;
  if exists (select 1 from public.service_requests where table_id = t.id and kind = p_kind and status = 'open') then return; end if;
  insert into public.service_requests (restaurant_id, table_id, kind) values (t.restaurant_id, t.id, p_kind);
  if p_kind = 'bill' then
    update public.dining_tables set status = 'bill_requested' where id = t.id and status = 'occupied';
  end if;
end $$;

drop function if exists private.guest_demo_pay_core(text, text);
create or replace function private.guest_demo_pay_core(p_token text, p_method text, p_device text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t public.dining_tables; r public.restaurants; b public.bills;
begin
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select * into r from public.restaurants where id = t.restaurant_id;
  if not r.demo_mode then raise exception 'DEMO_DISABLED'; end if;
  select * into b from public.bills where table_id = t.id and status = 'open';
  if not found then raise exception 'NO_OPEN_BILL'; end if;
  perform private.require_guest_access(b.id, p_device);
  perform private.require_all_served(b.id);
  perform private.recalc_bill(b.id);
  select * into b from public.bills where id = b.id;
  insert into public.payments (restaurant_id, bill_id, provider, amount, status) values (r.id, b.id, 'demo', greatest(b.total - b.paid_amount, 0), 'paid');
  return private.apply_bill_payment(b.id, 'UPI (demo)', 'DEMO-' || to_char(now(), 'HH24MISS'));
end $$;

-- gateway_mark_paid is left alone: money already taken is always recorded.
drop function if exists public.gateway_bill_for_payment(text, text);
create or replace function public.gateway_bill_for_payment(p_secret text, p_token text, p_device text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t public.dining_tables; b public.bills;
begin
  if p_secret is distinct from (select value from private.app_config where key = 'gateway_secret') then raise exception 'FORBIDDEN'; end if;
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select * into b from public.bills where table_id = t.id and status = 'open';
  if not found then raise exception 'NO_OPEN_BILL'; end if;
  perform private.require_guest_access(b.id, p_device);
  perform private.require_all_served(b.id);
  perform private.recalc_bill(b.id);
  select * into b from public.bills where id = b.id;
  return jsonb_build_object('bill_id', b.id, 'restaurant_id', b.restaurant_id, 'total', greatest(b.total - b.paid_amount, 0), 'bill_total', b.total);
end $$;

-- Public guest functions: same limits as before, plus the phone's ID.
drop function if exists public.guest_bill(text);
create or replace function public.guest_bill(p_token text, p_device text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_device(p_device);
  perform private.rate_limit('bill:t:' || left(coalesce(p_token, ''), 64), 240, 60);
  perform private.rl_ip('bill', 2400, 60);
  return private.guest_bill_core(p_token, p_device);
end $$;

drop function if exists public.guest_place_order(text, jsonb, text, text);
create or replace function public.guest_place_order(p_token text, p_items jsonb, p_note text default null, p_name text default null, p_device text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if length(coalesce(p_name, '')) > 60 then raise exception 'Invalid input: Name can be at most 60 characters.' using errcode = '22023'; end if;
  if length(coalesce(p_note, '')) > 300 then raise exception 'Invalid input: Note can be at most 300 characters.' using errcode = '22023'; end if;
  perform private.check_device(p_device);
  perform private.rl_ip('order', 30, 600);
  return private.guest_place_order_core(p_token, p_items, p_note, p_name, p_device);
end $$;

drop function if exists public.guest_request(text, text);
create or replace function public.guest_request(p_token text, p_kind text, p_device text default null) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_device(p_device);
  perform private.rate_limit('req:t:' || left(coalesce(p_token, ''), 64), 10, 600);
  perform private.rl_ip('req', 60, 600);
  perform private.guest_request_core(p_token, p_kind, p_device);
end $$;

drop function if exists public.guest_demo_pay(text, text);
create or replace function public.guest_demo_pay(p_token text, p_method text default 'demo', p_device text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  perform private.check_device(p_device);
  perform private.rate_limit('demopay:t:' || left(coalesce(p_token, ''), 64), 10, 600);
  return private.guest_demo_pay_core(p_token, p_method, p_device);
end $$;

-- A new phone asks to join. A denied phone stays denied until someone at the table changes it.
create or replace function public.guest_join(p_token text, p_device text, p_name text) returns text
language plpgsql security definer set search_path to '' as $$
declare v_table uuid; v_bill uuid; v_name text := left(trim(coalesce(p_name, '')), 40); v_access text;
begin
  if p_device is null then raise exception 'Invalid input: Please refresh the page and try again.' using errcode = '22023'; end if;
  perform private.check_device(p_device);
  perform private.rl_ip('join', 30, 600);
  if v_name = '' then raise exception 'Invalid input: Please enter your name.' using errcode = '22023'; end if;
  select id into v_table from public.dining_tables where qr_token = p_token and is_active for update;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select id into v_bill from public.bills where table_id = v_table and status = 'open';
  if v_bill is null then return 'open'; end if;
  v_access := private.guest_access(v_bill, p_device);
  if v_access <> 'none' then return v_access; end if;
  if (select count(*) from private.bill_guests where bill_id = v_bill and status = 'pending') >= 10
     or (select count(*) from private.bill_guests where bill_id = v_bill) >= 60 then
    raise exception 'Too many phones have asked to join this table. Please ask the staff for help.' using errcode = 'TC003';
  end if;
  insert into private.bill_guests (bill_id, device, name, status) values (v_bill, p_device, v_name, 'pending');
  return 'pending';
end $$;

-- Any phone already on the table can answer, so a friend can let the first guest back in.
create or replace function public.guest_answer_join(p_token text, p_device text, p_request uuid, p_allow boolean) returns void
language plpgsql security definer set search_path to '' as $$
declare v_bill uuid;
begin
  perform private.rl_ip('joinans', 120, 600);
  select b.id into v_bill from public.dining_tables t join public.bills b on b.table_id = t.id and b.status = 'open'
    where t.qr_token = p_token and t.is_active;
  if v_bill is null or private.guest_access(v_bill, p_device) <> 'allowed' then
    raise exception 'Only a phone that is already on this table can do that.' using errcode = 'TC003';
  end if;
  update private.bill_guests set status = case when p_allow then 'allowed' else 'denied' end
    where id = p_request and bill_id = v_bill and status <> 'allowed';
end $$;

-- The public demo shares its tables between strangers, so a visitor can restart a locked demo table.
create or replace function public.guest_demo_release(p_token text) returns void
language plpgsql security definer set search_path to '' as $$
declare t public.dining_tables;
begin
  perform private.rl_ip('demorel', 20, 600);
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  if not (select demo_mode from public.restaurants where id = t.restaurant_id) then raise exception 'FORBIDDEN'; end if;
  delete from private.bill_guests g using public.bills b where b.id = g.bill_id and b.table_id = t.id and b.status = 'open';
end $$;

-- Staff: who is on each running table (names only, never the phone IDs), and the Release button.
create or replace function public.staff_table_guests() returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(x.table_id, x.guests), '{}') from (
    select b.table_id, jsonb_agg(jsonb_build_object('name', g.name, 'status', g.status) order by g.created_at) guests
    from public.bills b join private.bill_guests g on g.bill_id = b.id
    where b.restaurant_id = private.my_restaurant() and b.status = 'open'
    group by b.table_id) x
$$;

create or replace function public.staff_release_table(p_table uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare v_rid uuid;
begin
  perform private.rl_user('release', 60, 60);
  select restaurant_id into v_rid from public.dining_tables where id = p_table for update;
  if v_rid is null or v_rid is distinct from private.my_restaurant()
     or coalesce(private.my_role(), '') not in ('owner','manager','cashier','waiter') then raise exception 'FORBIDDEN'; end if;
  delete from private.bill_guests g using public.bills b where b.id = g.bill_id and b.table_id = p_table and b.status = 'open';
end $$;

revoke all on function private.check_device(text), private.guest_access(uuid, text), private.require_guest_access(uuid, text),
  private.guest_bill_core(text, text), private.guest_place_order_core(text, jsonb, text, text, text),
  private.guest_request_core(text, text, text), private.guest_demo_pay_core(text, text, text) from public, anon, authenticated;
revoke all on function public.guest_bill(text, text), public.guest_place_order(text, jsonb, text, text, text), public.guest_request(text, text, text),
  public.guest_demo_pay(text, text, text), public.gateway_bill_for_payment(text, text, text), public.guest_join(text, text, text),
  public.guest_answer_join(text, text, uuid, boolean), public.guest_demo_release(text) from public;
grant execute on function public.guest_bill(text, text), public.guest_place_order(text, jsonb, text, text, text), public.guest_request(text, text, text),
  public.guest_demo_pay(text, text, text), public.gateway_bill_for_payment(text, text, text), public.guest_join(text, text, text),
  public.guest_answer_join(text, text, uuid, boolean), public.guest_demo_release(text) to anon, authenticated;
revoke all on function public.staff_table_guests(), public.staff_release_table(uuid) from public, anon;
grant execute on function public.staff_table_guests(), public.staff_release_table(uuid) to authenticated;

-- Close the empty bills that the old behaviour left behind.
do $$
declare x record;
begin
  for x in select b.id, b.table_id from public.bills b where b.status = 'open'
      and exists (select 1 from public.orders o where o.bill_id = b.id)
      and not exists (select 1 from public.orders o where o.bill_id = b.id and o.status <> 'cancelled')
      and not exists (select 1 from public.payments p where p.bill_id = b.id and p.status <> 'failed') loop
    update public.bills set status = 'cancelled' where id = x.id;
    update public.dining_tables set status = 'free' where id = x.table_id;
  end loop;
end $$;

notify pgrst, 'reload schema';
