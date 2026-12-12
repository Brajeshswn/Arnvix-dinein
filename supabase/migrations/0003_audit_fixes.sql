-- Arnvix Dinein: fixes from the 2026-12-12 audit

-- ── Columns ──
alter table public.bills add column if not exists paid_amount numeric(12,2) not null default 0;
alter table public.orders add column if not exists cancelled_by uuid;
alter table public.orders add column if not exists cancelled_at timestamptz;

-- ── 1. Non-admin staff may only switch dishes on/off ──
create or replace function private.guard_menu_items() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.is_admin()
     and (to_jsonb(new) - 'is_available' - 'auto_disabled') is distinct from (to_jsonb(old) - 'is_available' - 'auto_disabled') then
    raise exception 'ONLY_MANAGER_CAN_EDIT_MENU';
  end if;
  return new;
end $$;
drop trigger if exists menu_items_guard on public.menu_items;
create trigger menu_items_guard before update on public.menu_items for each row execute function private.guard_menu_items();

-- ── 11. Non-admin staff may only change a table's status ──
create or replace function private.guard_dining_tables() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.is_admin()
     and (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    raise exception 'ONLY_MANAGER_CAN_EDIT_TABLES';
  end if;
  return new;
end $$;
drop trigger if exists dining_tables_guard on public.dining_tables;
create trigger dining_tables_guard before update on public.dining_tables for each row execute function private.guard_dining_tables();

-- ── 2. Orders: staff can move status forward; cancelling served food needs a manager; paid bills are frozen ──
create or replace function private.guard_orders() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_admin boolean;
begin
  if auth.uid() is null then return new; end if;
  v_admin := private.is_admin();
  if not v_admin and (to_jsonb(new) - 'status' - 'updated_at' - 'ready_at' - 'cancelled_by' - 'cancelled_at')
       is distinct from (to_jsonb(old) - 'status' - 'updated_at' - 'ready_at' - 'cancelled_by' - 'cancelled_at') then
    raise exception 'ORDER_FIELDS_LOCKED';
  end if;
  if new.status is distinct from old.status then
    if new.status = 'cancelled' then
      if exists (select 1 from public.bills where id = old.bill_id and status = 'paid') then raise exception 'PAID_BILL_LOCKED'; end if;
      if not v_admin and old.status not in ('placed','accepted','preparing') then raise exception 'ONLY_MANAGER_CAN_CANCEL'; end if;
    end if;
    if not v_admin and old.status in ('served','cancelled') then raise exception 'ONLY_MANAGER_CAN_CANCEL'; end if;
  end if;
  return new;
end $$;
drop trigger if exists orders_guard on public.orders;
create trigger orders_guard before update on public.orders for each row execute function private.guard_orders();

-- record who cancelled
create or replace function private.on_order_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status = 'ready' and old.status <> 'ready' then new.ready_at := now(); end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_at := now();
    new.cancelled_by := auth.uid();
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
  return new;
end $$;

-- ── 4. Only the owner can create, change or remove owners/managers; nobody can move a login to another restaurant ──
create or replace function private.guard_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_role text;
begin
  if auth.uid() is null or private.my_restaurant() is null then
    if tg_op = 'DELETE' then return old; end if; return new;
  end if;
  v_role := private.my_role();
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id or new.restaurant_id is distinct from old.restaurant_id then raise exception 'FORBIDDEN'; end if;
    if old.user_id = auth.uid() and new.role is distinct from old.role then raise exception 'CANNOT_CHANGE_OWN_ROLE'; end if;
    if new.role = old.role and old.user_id = auth.uid() then return new; end if;
  end if;
  if v_role <> 'owner' and (
       (tg_op <> 'INSERT' and old.role in ('owner','manager')) or
       (tg_op <> 'DELETE' and new.role in ('owner','manager'))) then
    raise exception 'ONLY_OWNER_CAN_ADD_MANAGERS';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists staff_guard on public.staff;
create trigger staff_guard before insert or update or delete on public.staff for each row execute function private.guard_staff();

-- ── 8. No GST on bills when the restaurant has no GSTIN ──
create or replace function private.recalc_bill(p_bill uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills; r public.restaurants;
  v_sub numeric := 0; v_tax_base numeric := 0; v_tax numeric := 0; v_sc numeric := 0; v_ratio numeric := 1;
begin
  select * into b from public.bills where id = p_bill;
  if not found then return; end if;
  select * into r from public.restaurants where id = b.restaurant_id;
  select coalesce(sum(oi.price * oi.qty), 0), coalesce(sum(oi.price * oi.qty * oi.gst_rate / 100), 0)
    into v_sub, v_tax_base
  from public.order_items oi join public.orders o on o.id = oi.order_id
  where o.bill_id = p_bill and o.status <> 'cancelled';
  if b.discount > v_sub then b.discount := v_sub; end if;
  if v_sub > 0 then v_ratio := (v_sub - b.discount) / v_sub; end if;
  v_sc := round((v_sub - b.discount) * r.service_charge_pct / 100, 2);
  if nullif(trim(coalesce(r.gstin, '')), '') is null then
    v_tax := 0;
  else
    v_tax := v_tax_base * v_ratio + v_sc * r.default_gst_rate / 100;
  end if;
  update public.bills set subtotal = round(v_sub, 2), discount = b.discount, service_charge = v_sc,
    taxable = round(v_sub - b.discount + v_sc, 2), cgst = round(v_tax / 2, 2), sgst = round(v_tax / 2, 2)
  where id = p_bill;
  update public.bills set total = round(taxable + cgst + sgst), round_off = round(taxable + cgst + sgst) - (taxable + cgst + sgst)
  where id = p_bill;
end $$;

-- ── 3. Complimentary only for owner/manager, and it zeroes the bill instead of counting as UPI revenue ──
create or replace function public.staff_settle_bill(p_bill uuid, p_method text, p_ref text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_rid uuid; b public.bills; v_due numeric;
begin
  select restaurant_id into v_rid from public.bills where id = p_bill;
  if v_rid is null or v_rid <> private.my_restaurant() or private.my_role() not in ('owner','manager','cashier','waiter') then
    raise exception 'FORBIDDEN';
  end if;
  if p_method not in ('Cash','Card','UPI','Razorpay','Complimentary') then raise exception 'BAD_METHOD'; end if;
  if p_method = 'Complimentary' then
    if not private.is_admin() then raise exception 'ONLY_MANAGER_COMPLIMENTARY'; end if;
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

-- ── 5. Online payments: only close the bill when the money received covers the current total ──
create or replace function private.apply_bill_payment(p_bill uuid, p_method text, p_ref text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bills; v_paid numeric;
begin
  select * into b from public.bills where id = p_bill for update;
  if b.status = 'paid' then return jsonb_build_object('invoice_no', b.invoice_no, 'already', true); end if;
  perform private.recalc_bill(p_bill);
  select coalesce(sum(amount), 0) into v_paid from public.payments where bill_id = p_bill and status = 'paid';
  update public.bills set paid_amount = v_paid where id = p_bill returning * into b;
  if v_paid + 0.5 >= b.total then
    return private.settle_bill_core(p_bill, p_method, p_ref);
  end if;
  return jsonb_build_object('partial', true, 'paid', v_paid, 'due', b.total - v_paid);
end $$;

create or replace function public.gateway_mark_paid(p_secret text, p_provider_order text, p_payment_id text, p_method text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.payments;
begin
  if p_secret is distinct from (select value from private.app_config where key = 'gateway_secret') then raise exception 'FORBIDDEN'; end if;
  select * into p from public.payments where provider_order_id = p_provider_order for update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  update public.payments set status = 'paid', provider_payment_id = p_payment_id where id = p.id;
  return private.apply_bill_payment(p.bill_id, coalesce(p_method, 'Razorpay'), p_payment_id);
end $$;

create or replace function public.gateway_bill_for_payment(p_secret text, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.dining_tables; b public.bills;
begin
  if p_secret is distinct from (select value from private.app_config where key = 'gateway_secret') then raise exception 'FORBIDDEN'; end if;
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select * into b from public.bills where table_id = t.id and status = 'open';
  if not found then raise exception 'NO_OPEN_BILL'; end if;
  perform private.recalc_bill(b.id);
  select * into b from public.bills where id = b.id;
  -- 'total' is the amount still due, so a part-paid bill is charged only the balance
  return jsonb_build_object('bill_id', b.id, 'restaurant_id', b.restaurant_id, 'total', greatest(b.total - b.paid_amount, 0), 'bill_total', b.total);
end $$;

create or replace function public.guest_demo_pay(p_token text, p_method text default 'demo') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.dining_tables; r public.restaurants; b public.bills;
begin
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select * into r from public.restaurants where id = t.restaurant_id;
  if not r.demo_mode then raise exception 'DEMO_DISABLED'; end if;
  select * into b from public.bills where table_id = t.id and status = 'open';
  if not found then raise exception 'NO_OPEN_BILL'; end if;
  perform private.recalc_bill(b.id);
  select * into b from public.bills where id = b.id;
  insert into public.payments (restaurant_id, bill_id, provider, amount, status) values (r.id, b.id, 'demo', greatest(b.total - b.paid_amount, 0), 'paid');
  return private.apply_bill_payment(b.id, 'UPI (demo)', 'DEMO-' || to_char(now(), 'HH24MISS'));
end $$;

create or replace function public.guest_bill(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.dining_tables; b public.bills;
begin
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select * into b from public.bills where table_id = t.id and status = 'open';
  if not found then
    select * into b from public.bills where table_id = t.id and status = 'paid'
      and paid_at > now() - interval '30 minutes' order by paid_at desc limit 1;
    if not found then return jsonb_build_object('bill', null, 'orders', '[]'::jsonb, 'table_status', t.status); end if;
  end if;
  return jsonb_build_object(
    'table_status', t.status,
    'bill', jsonb_build_object('id', b.id, 'status', b.status, 'invoice_no', b.invoice_no, 'subtotal', b.subtotal,
      'discount', b.discount, 'service_charge', b.service_charge, 'cgst', b.cgst, 'sgst', b.sgst,
      'round_off', b.round_off, 'total', b.total, 'paid_amount', b.paid_amount, 'payment_method', b.payment_method, 'paid_at', b.paid_at),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'kot_no', o.kot_no, 'status', o.status,
       'created_at', o.created_at, 'items', (select jsonb_agg(jsonb_build_object('name', oi.name, 'qty', oi.qty, 'price', oi.price, 'is_veg', oi.is_veg))
          from public.order_items oi where oi.order_id = o.id)) order by o.created_at)
       from public.orders o where o.bill_id = b.id), '[]'));
end $$;

-- ── 6. No GST on subscription invoices until the platform GSTIN is filled in ──
create or replace function private.new_subscription_invoice(p_rid uuid, p_plan text, p_cycle text, p_months integer, p_amount numeric, p_provider text, p_note text)
returns public.subscription_invoices
language plpgsql security definer set search_path = '' as $$
declare s public.platform_settings; r public.restaurants; inv public.subscription_invoices; tax numeric; same_state boolean;
begin
  select * into s from public.platform_settings where id = 1;
  select * into r from public.restaurants where id = p_rid;
  tax := case when nullif(trim(coalesce(s.gstin, '')), '') is null then 0 else round(p_amount * s.gst_rate / 100, 2) end;
  same_state := lower(coalesce(r.state, s.state)) = lower(coalesce(s.state, ''));
  insert into public.subscription_invoices (restaurant_id, plan_id, cycle, months, taxable, cgst, sgst, igst, total, provider, note, bill_to)
  values (p_rid, p_plan, p_cycle, p_months, p_amount,
    case when same_state then round(tax / 2, 2) else 0 end, case when same_state then tax - round(tax / 2, 2) else 0 end,
    case when same_state then 0 else tax end, p_amount + tax, p_provider, p_note,
    jsonb_build_object('name', coalesce(r.legal_name, r.name), 'address', r.address, 'gstin', r.gstin, 'state', r.state, 'email', r.email, 'phone', r.phone))
  returning * into inv;
  return inv;
end $$;

-- ── 15. Indexes for foreign keys ──
create index if not exists categories_restaurant_id_idx on public.categories (restaurant_id);
create index if not exists inventory_items_restaurant_id_idx on public.inventory_items (restaurant_id);
create index if not exists inventory_txns_item_idx on public.inventory_txns (inventory_item_id);
create index if not exists inventory_txns_restaurant_id_idx on public.inventory_txns (restaurant_id);
create index if not exists menu_items_category_id_idx on public.menu_items (category_id);
create index if not exists order_items_menu_item_id_idx on public.order_items (menu_item_id);
create index if not exists order_items_restaurant_id_idx on public.order_items (restaurant_id);
create index if not exists orders_table_id_idx on public.orders (table_id);
create index if not exists payments_bill_id_idx on public.payments (bill_id);
create index if not exists payments_restaurant_id_idx on public.payments (restaurant_id);
create index if not exists recipe_lines_item_idx on public.recipe_lines (inventory_item_id);
create index if not exists recipe_lines_restaurant_id_idx on public.recipe_lines (restaurant_id);
create index if not exists restaurants_plan_id_idx on public.restaurants (plan_id);
create index if not exists service_requests_table_id_idx on public.service_requests (table_id);
create index if not exists staff_restaurant_id_idx on public.staff (restaurant_id);
create index if not exists subscription_invoices_plan_id_idx on public.subscription_invoices (plan_id);

-- ── 7. The pending lockdown (saas_2c): remove-staff function + tightened grants ──
create or replace function public.owner_remove_staff(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.staff;
begin
  select * into s from public.staff where user_id = p_user;
  if not found or s.restaurant_id <> private.my_restaurant() or not private.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_user = auth.uid() then raise exception 'CANNOT_REMOVE_SELF'; end if;
  if s.role in ('owner','manager') and private.my_role() <> 'owner' then raise exception 'FORBIDDEN'; end if;
  delete from auth.users where id = p_user;  -- cascades to staff
end $$;

-- ───────────────────────── Grants ─────────────────────────
revoke execute on all functions in schema public from public;
revoke execute on all functions in schema public from anon;
grant execute on function public.guest_menu(text), public.guest_bill(text), public.guest_place_order(text, jsonb, text, text),
  public.guest_request(text, text), public.guest_demo_pay(text, text),
  public.gateway_bill_for_payment(text, text), public.gateway_record_order(text, uuid, numeric, text),
  public.gateway_mark_paid(text, text, text, text),
  public.gateway_sub_invoice(text, uuid, uuid), public.gateway_sub_record_order(text, uuid, text), public.gateway_sub_mark_paid(text, text, text)
  to anon, authenticated;
grant execute on function public.staff_place_order(uuid, jsonb, text), public.staff_settle_bill(uuid, text, text),
  public.staff_set_discount(uuid, numeric, text, text, text), public.staff_adjust_stock(uuid, numeric, text, text),
  public.sales_report(date, date), public.am_platform_admin(), public.my_access(), public.signup_restaurant(jsonb),
  public.owner_add_staff(text, text, text, text), public.owner_remove_staff(uuid), public.owner_set_staff_password(uuid, text),
  public.owner_start_subscription(text, text), public.owner_demo_pay_subscription(uuid),
  public.platform_create_restaurant(jsonb), public.platform_restaurants(), public.platform_restaurant(uuid),
  public.platform_update_restaurant(uuid, jsonb), public.platform_record_payment(uuid, text, int, numeric, text, text),
  public.platform_reset_owner_password(uuid, text), public.platform_add_admin(text, text, text), public.platform_stats()
  to authenticated;
grant execute on function private.restaurant_access(uuid) to authenticated, anon;

-- Lock down private helpers; only the ones used by RLS policies stay callable
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_restaurant(), private.my_role(), private.is_admin(), private.is_platform_admin(),
  private.restaurant_access(uuid) to anon, authenticated;
revoke execute on function private.apply_bill_payment(uuid, text, text), private.guard_menu_items(), private.guard_dining_tables(),
  private.guard_orders(), private.guard_staff() from public, anon, authenticated;
