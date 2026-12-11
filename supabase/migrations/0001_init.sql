-- DineIn QR: core schema for single/multi outlet restaurant management (India)
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ───────────────────────── Tables ─────────────────────────
create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  address text,
  phone text,
  email text,
  gstin text,
  fssai text,
  upi_vpa text,
  upi_payee text,
  service_charge_pct numeric(5,2) not null default 0,
  default_gst_rate numeric(5,2) not null default 5,
  auto_accept_orders boolean not null default true,
  auto_print_kot boolean not null default false,
  demo_mode boolean not null default false,
  invoice_prefix text not null default 'INV',
  bill_footer text default 'Thank you! Visit again.',
  created_at timestamptz not null default now()
);

create table public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  role text not null check (role in ('owner','manager','cashier','kitchen','waiter')),
  created_at timestamptz not null default now()
);

create table public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  label text not null,
  area text not null default 'Main Hall',
  seats int not null default 4,
  qr_token text not null unique default encode(extensions.gen_random_bytes(9), 'hex'),
  status text not null default 'free' check (status in ('free','occupied','bill_requested')),
  is_active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (restaurant_id, label)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  sort int not null default 0,
  is_active boolean not null default true
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  description text,
  price numeric(10,2) not null check (price >= 0),
  gst_rate numeric(5,2) not null default 5,
  is_veg boolean not null default true,
  is_available boolean not null default true,
  is_bestseller boolean not null default false,
  auto_disabled boolean not null default false,
  image_url text,
  station text not null default 'Kitchen',
  prep_minutes int not null default 15,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  unit text not null default 'kg',
  stock numeric(12,3) not null default 0,
  reorder_level numeric(12,3) not null default 0,
  cost_per_unit numeric(10,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table public.recipe_lines (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  qty numeric(12,3) not null check (qty > 0),
  primary key (menu_item_id, inventory_item_id)
);

create table public.inventory_txns (
  id bigint generated always as identity primary key,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  change numeric(12,3) not null,
  reason text not null check (reason in ('order','order_cancel','purchase','wastage','adjustment')),
  ref_id uuid,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid references public.dining_tables(id) on delete set null,
  status text not null default 'open' check (status in ('open','paid','cancelled')),
  invoice_no text,
  customer_name text,
  customer_phone text,
  customer_gstin text,
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  service_charge numeric(12,2) not null default 0,
  taxable numeric(12,2) not null default 0,
  cgst numeric(12,2) not null default 0,
  sgst numeric(12,2) not null default 0,
  round_off numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  payment_method text,
  payment_ref text,
  opened_at timestamptz not null default now(),
  paid_at timestamptz,
  unique (restaurant_id, invoice_no)
);
create unique index one_open_bill_per_table on public.bills(table_id) where status = 'open';

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  bill_id uuid not null references public.bills(id) on delete cascade,
  table_id uuid references public.dining_tables(id) on delete set null,
  kot_no int not null,
  status text not null default 'placed' check (status in ('placed','accepted','preparing','ready','served','cancelled')),
  source text not null default 'qr' check (source in ('qr','staff')),
  note text,
  customer_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ready_at timestamptz
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  name text not null,
  price numeric(10,2) not null,
  gst_rate numeric(5,2) not null,
  qty int not null check (qty between 1 and 50),
  is_veg boolean not null default true,
  note text
);

create table public.service_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid not null references public.dining_tables(id) on delete cascade,
  kind text not null check (kind in ('waiter','water','bill','cleaning')),
  status text not null default 'open' check (status in ('open','done')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  bill_id uuid not null references public.bills(id) on delete cascade,
  provider text not null check (provider in ('razorpay','upi','cash','card','demo')),
  amount numeric(12,2) not null,
  status text not null default 'created' check (status in ('created','paid','failed')),
  provider_order_id text unique,
  provider_payment_id text,
  created_at timestamptz not null default now()
);

create table private.counters (
  restaurant_id uuid not null,
  key text not null,
  value int not null default 0,
  primary key (restaurant_id, key)
);

create table private.app_config (key text primary key, value text not null);

create index on public.orders (restaurant_id, created_at desc);
create index on public.orders (bill_id);
create index on public.order_items (order_id);
create index on public.bills (restaurant_id, paid_at);
create index on public.menu_items (restaurant_id, category_id);
create index on public.service_requests (restaurant_id, status);

-- ───────────────────────── Helpers ─────────────────────────
create or replace function private.my_restaurant() returns uuid
language sql stable security definer set search_path = '' as $$
  select restaurant_id from public.staff where user_id = auth.uid()
$$;

create or replace function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.staff where user_id = auth.uid()
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select role in ('owner','manager') from public.staff where user_id = auth.uid()), false)
$$;

grant usage on schema private to authenticated, anon;
grant execute on function private.my_restaurant(), private.my_role(), private.is_admin() to authenticated, anon;

create or replace function private.next_counter(p_restaurant uuid, p_key text) returns int
language sql security definer set search_path = '' as $$
  insert into private.counters as c (restaurant_id, key, value) values (p_restaurant, p_key, 1)
  on conflict (restaurant_id, key) do update set value = c.value + 1
  returning value
$$;
revoke execute on function private.next_counter(uuid, text) from public, anon, authenticated;

-- Recompute bill totals (GST exclusive pricing; CGST/SGST split for intra-state supply)
create or replace function private.recalc_bill(p_bill uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills;
  r public.restaurants;
  v_sub numeric := 0;
  v_tax_base numeric := 0;
  v_tax numeric := 0;
  v_sc numeric := 0;
  v_ratio numeric := 1;
  v_raw numeric;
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
  v_tax := v_tax_base * v_ratio + v_sc * r.default_gst_rate / 100;

  update public.bills set
    subtotal = round(v_sub, 2),
    discount = b.discount,
    service_charge = v_sc,
    taxable = round(v_sub - b.discount + v_sc, 2),
    cgst = round(v_tax / 2, 2),
    sgst = round(v_tax / 2, 2)
  where id = p_bill;

  update public.bills set
    total = round(taxable + cgst + sgst),
    round_off = round(taxable + cgst + sgst) - (taxable + cgst + sgst)
  where id = p_bill;
end $$;
revoke execute on function private.recalc_bill(uuid) from public, anon, authenticated;

-- Core order placement: validates items, prices from DB, KOT number, inventory auto-deduct
create or replace function private.place_order_core(
  p_table uuid, p_items jsonb, p_note text, p_name text, p_source text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t public.dining_tables;
  r public.restaurants;
  v_bill uuid;
  v_order uuid;
  v_kot int;
  v_count int := 0;
  it jsonb;
  m public.menu_items;
  v_qty int;
begin
  select * into t from public.dining_tables where id = p_table and is_active for update;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select * into r from public.restaurants where id = t.restaurant_id;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ORDER';
  end if;
  if jsonb_array_length(p_items) > 40 then raise exception 'TOO_MANY_ITEMS'; end if;

  select id into v_bill from public.bills where table_id = t.id and status = 'open';
  if v_bill is null then
    insert into public.bills (restaurant_id, table_id, customer_name)
    values (t.restaurant_id, t.id, nullif(trim(p_name), '')) returning id into v_bill;
  end if;

  v_kot := private.next_counter(t.restaurant_id, 'kot:' || to_char(now() at time zone 'Asia/Kolkata', 'YYYYMMDD'));

  insert into public.orders (restaurant_id, bill_id, table_id, kot_no, status, source, note, customer_name)
  values (t.restaurant_id, v_bill, t.id, v_kot,
          case when r.auto_accept_orders or p_source = 'staff' then 'accepted' else 'placed' end,
          p_source, left(nullif(trim(p_note), ''), 300), left(nullif(trim(p_name), ''), 60))
  returning id into v_order;

  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((it->>'qty')::int, 0);
    if v_qty < 1 or v_qty > 50 then raise exception 'INVALID_QTY'; end if;
    select * into m from public.menu_items
      where id = (it->>'id')::uuid and restaurant_id = t.restaurant_id;
    if not found then raise exception 'ITEM_NOT_FOUND'; end if;
    if not m.is_available then raise exception 'ITEM_UNAVAILABLE:%', m.name; end if;
    insert into public.order_items (restaurant_id, order_id, menu_item_id, name, price, gst_rate, qty, is_veg, note)
    values (t.restaurant_id, v_order, m.id, m.name, m.price, m.gst_rate, v_qty, m.is_veg, left(nullif(trim(it->>'note'), ''), 120));
    v_count := v_count + 1;
  end loop;

  -- inventory auto-deduction from recipes
  with used as (
    select rl.inventory_item_id, sum(rl.qty * oi.qty) as q
    from public.order_items oi join public.recipe_lines rl on rl.menu_item_id = oi.menu_item_id
    where oi.order_id = v_order group by rl.inventory_item_id
  ), upd as (
    update public.inventory_items ii set stock = ii.stock - used.q, updated_at = now()
    from used where ii.id = used.inventory_item_id returning ii.id, used.q
  )
  insert into public.inventory_txns (restaurant_id, inventory_item_id, change, reason, ref_id)
  select t.restaurant_id, upd.id, -upd.q, 'order', v_order from upd;

  perform private.auto_toggle_menu(t.restaurant_id);

  update public.dining_tables set status = case when status = 'free' then 'occupied' else status end where id = t.id;
  perform private.recalc_bill(v_bill);

  return jsonb_build_object('order_id', v_order, 'bill_id', v_bill, 'kot_no', v_kot);
end $$;
revoke execute on function private.place_order_core(uuid, jsonb, text, text, text) from public, anon, authenticated;

-- Automation: switch dishes off when an ingredient runs out, back on when restocked
create or replace function private.auto_toggle_menu(p_restaurant uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.menu_items mi set is_available = false, auto_disabled = true
  where mi.restaurant_id = p_restaurant and mi.is_available and exists (
    select 1 from public.recipe_lines rl join public.inventory_items ii on ii.id = rl.inventory_item_id
    where rl.menu_item_id = mi.id and ii.stock < rl.qty);

  update public.menu_items mi set is_available = true, auto_disabled = false
  where mi.restaurant_id = p_restaurant and mi.auto_disabled and not exists (
    select 1 from public.recipe_lines rl join public.inventory_items ii on ii.id = rl.inventory_item_id
    where rl.menu_item_id = mi.id and ii.stock < rl.qty);
end $$;
revoke execute on function private.auto_toggle_menu(uuid) from public, anon, authenticated;

create or replace function private.settle_bill_core(p_bill uuid, p_method text, p_ref text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  b public.bills;
  r public.restaurants;
  v_fy text;
  v_now timestamp := now() at time zone 'Asia/Kolkata';
  v_inv text;
begin
  select * into b from public.bills where id = p_bill for update;
  if not found then raise exception 'BILL_NOT_FOUND'; end if;
  if b.status = 'paid' then return jsonb_build_object('invoice_no', b.invoice_no, 'already', true); end if;
  if b.status <> 'open' then raise exception 'BILL_NOT_OPEN'; end if;
  perform private.recalc_bill(p_bill);
  select * into r from public.restaurants where id = b.restaurant_id;
  v_fy := case when extract(month from v_now) >= 4
    then to_char(v_now, 'YY') || '-' || to_char(v_now + interval '1 year', 'YY')
    else to_char(v_now - interval '1 year', 'YY') || '-' || to_char(v_now, 'YY') end;
  v_inv := r.invoice_prefix || '/' || v_fy || '/' || lpad(private.next_counter(r.id, 'inv:' || v_fy)::text, 5, '0');
  update public.bills set status = 'paid', invoice_no = v_inv, paid_at = now(),
    payment_method = p_method, payment_ref = p_ref where id = p_bill;
  update public.orders set status = 'served', updated_at = now()
    where bill_id = p_bill and status = 'ready';
  update public.dining_tables set status = 'free' where id = b.table_id;
  update public.service_requests set status = 'done', resolved_at = now()
    where table_id = b.table_id and status = 'open';
  return jsonb_build_object('invoice_no', v_inv, 'already', false);
end $$;
revoke execute on function private.settle_bill_core(uuid, text, text) from public, anon, authenticated;

-- ───────────────────── Guest RPCs (anon, gated by table QR token) ─────────────────────
create or replace function public.guest_menu(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.dining_tables; r public.restaurants;
begin
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select * into r from public.restaurants where id = t.restaurant_id;
  return jsonb_build_object(
    'restaurant', jsonb_build_object('name', r.name, 'address', r.address, 'phone', r.phone,
       'upi_vpa', r.upi_vpa, 'upi_payee', coalesce(r.upi_payee, r.name), 'service_charge_pct', r.service_charge_pct,
       'demo_mode', r.demo_mode, 'gstin', r.gstin),
    'table', jsonb_build_object('id', t.id, 'label', t.label, 'area', t.area),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort, c.name)
       from public.categories c where c.restaurant_id = r.id and c.is_active), '[]'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'category_id', m.category_id, 'name', m.name,
       'description', m.description, 'price', m.price, 'gst_rate', m.gst_rate, 'is_veg', m.is_veg, 'is_available', m.is_available,
       'is_bestseller', m.is_bestseller, 'image_url', m.image_url, 'prep_minutes', m.prep_minutes) order by m.sort, m.name)
       from public.menu_items m where m.restaurant_id = r.id), '[]')
  );
end $$;

create or replace function public.guest_bill(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.dining_tables; b public.bills;
begin
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select * into b from public.bills where table_id = t.id and status = 'open';
  if not found then
    -- show the most recent bill paid in the last 30 minutes so guests see their receipt
    select * into b from public.bills where table_id = t.id and status = 'paid'
      and paid_at > now() - interval '30 minutes' order by paid_at desc limit 1;
    if not found then return jsonb_build_object('bill', null, 'orders', '[]'::jsonb, 'table_status', t.status); end if;
  end if;
  return jsonb_build_object(
    'table_status', t.status,
    'bill', jsonb_build_object('id', b.id, 'status', b.status, 'invoice_no', b.invoice_no, 'subtotal', b.subtotal,
      'discount', b.discount, 'service_charge', b.service_charge, 'cgst', b.cgst, 'sgst', b.sgst,
      'round_off', b.round_off, 'total', b.total, 'payment_method', b.payment_method, 'paid_at', b.paid_at),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'kot_no', o.kot_no, 'status', o.status,
       'created_at', o.created_at, 'items', (select jsonb_agg(jsonb_build_object('name', oi.name, 'qty', oi.qty, 'price', oi.price, 'is_veg', oi.is_veg))
          from public.order_items oi where oi.order_id = o.id)) order by o.created_at)
       from public.orders o where o.bill_id = b.id), '[]'));
end $$;

create or replace function public.guest_place_order(p_token text, p_items jsonb, p_note text default null, p_name text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.dining_tables; v_recent int;
begin
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  -- basic abuse guard: max 6 orders per table per 10 minutes
  select count(*) into v_recent from public.orders where table_id = t.id and created_at > now() - interval '10 minutes';
  if v_recent >= 6 then raise exception 'TOO_MANY_ORDERS'; end if;
  return private.place_order_core(t.id, p_items, p_note, p_name, 'qr');
end $$;

create or replace function public.guest_request(p_token text, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.dining_tables;
begin
  select * into t from public.dining_tables where qr_token = p_token and is_active;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  if p_kind not in ('waiter','water','bill','cleaning') then raise exception 'BAD_KIND'; end if;
  if exists (select 1 from public.service_requests where table_id = t.id and kind = p_kind and status = 'open') then return; end if;
  insert into public.service_requests (restaurant_id, table_id, kind) values (t.restaurant_id, t.id, p_kind);
  if p_kind = 'bill' then
    update public.dining_tables set status = 'bill_requested' where id = t.id and status = 'occupied';
  end if;
end $$;

-- Demo-only instant payment (only works when restaurants.demo_mode = true)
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
  insert into public.payments (restaurant_id, bill_id, provider, amount, status) values (r.id, b.id, 'demo', b.total, 'paid');
  return private.settle_bill_core(b.id, 'UPI (demo)', 'DEMO-' || to_char(now(), 'HH24MISS'));
end $$;

-- Payment gateway server hooks (called by the Next.js server holding the shared secret)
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
  return jsonb_build_object('bill_id', b.id, 'restaurant_id', b.restaurant_id, 'total', b.total);
end $$;

create or replace function public.gateway_record_order(p_secret text, p_bill uuid, p_amount numeric, p_provider_order text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is distinct from (select value from private.app_config where key = 'gateway_secret') then raise exception 'FORBIDDEN'; end if;
  insert into public.payments (restaurant_id, bill_id, provider, amount, provider_order_id)
  select restaurant_id, id, 'razorpay', p_amount, p_provider_order from public.bills where id = p_bill;
end $$;

create or replace function public.gateway_mark_paid(p_secret text, p_provider_order text, p_payment_id text, p_method text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.payments; b public.bills;
begin
  if p_secret is distinct from (select value from private.app_config where key = 'gateway_secret') then raise exception 'FORBIDDEN'; end if;
  select * into p from public.payments where provider_order_id = p_provider_order for update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  update public.payments set status = 'paid', provider_payment_id = p_payment_id where id = p.id;
  select * into b from public.bills where id = p.bill_id;
  if b.status = 'paid' then return jsonb_build_object('invoice_no', b.invoice_no, 'already', true); end if;
  return private.settle_bill_core(p.bill_id, coalesce(p_method, 'Razorpay'), p_payment_id);
end $$;

-- ───────────────────── Staff RPCs ─────────────────────
create or replace function public.staff_place_order(p_table uuid, p_items jsonb, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.dining_tables where id = p_table and restaurant_id = private.my_restaurant()) then
    raise exception 'FORBIDDEN';
  end if;
  return private.place_order_core(p_table, p_items, p_note, null, 'staff');
end $$;

create or replace function public.staff_settle_bill(p_bill uuid, p_method text, p_ref text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_amount numeric; v_rid uuid;
begin
  select restaurant_id, total into v_rid, v_amount from public.bills where id = p_bill;
  if v_rid is null or v_rid <> private.my_restaurant() or private.my_role() not in ('owner','manager','cashier','waiter') then
    raise exception 'FORBIDDEN';
  end if;
  if p_method not in ('Cash','Card','UPI','Razorpay','Complimentary') then raise exception 'BAD_METHOD'; end if;
  perform private.recalc_bill(p_bill);
  insert into public.payments (restaurant_id, bill_id, provider, amount, status, provider_payment_id)
  select restaurant_id, id, case p_method when 'Cash' then 'cash' when 'Card' then 'card' when 'Razorpay' then 'razorpay' else 'upi' end,
    total, 'paid', p_ref from public.bills where id = p_bill and status = 'open';
  return private.settle_bill_core(p_bill, p_method, p_ref);
end $$;

create or replace function public.staff_set_discount(p_bill uuid, p_discount numeric, p_customer_name text default null,
  p_customer_phone text default null, p_customer_gstin text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.bills where id = p_bill and restaurant_id = private.my_restaurant() and status = 'open') then
    raise exception 'FORBIDDEN';
  end if;
  if p_discount > 0 and not private.is_admin() and private.my_role() <> 'cashier' then raise exception 'FORBIDDEN'; end if;
  update public.bills set discount = greatest(coalesce(p_discount, 0), 0),
    customer_name = coalesce(nullif(trim(p_customer_name), ''), customer_name),
    customer_phone = coalesce(nullif(trim(p_customer_phone), ''), customer_phone),
    customer_gstin = coalesce(nullif(upper(trim(p_customer_gstin)), ''), customer_gstin)
  where id = p_bill;
  perform private.recalc_bill(p_bill);
end $$;

create or replace function public.staff_adjust_stock(p_item uuid, p_change numeric, p_reason text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_rid uuid;
begin
  select restaurant_id into v_rid from public.inventory_items where id = p_item;
  if v_rid is null or v_rid <> private.my_restaurant() or not private.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_reason not in ('purchase','wastage','adjustment') then raise exception 'BAD_REASON'; end if;
  update public.inventory_items set stock = stock + p_change, updated_at = now() where id = p_item;
  insert into public.inventory_txns (restaurant_id, inventory_item_id, change, reason, note) values (v_rid, p_item, p_change, p_reason, p_note);
  perform private.auto_toggle_menu(v_rid);
end $$;

-- Reports (IST dates)
create or replace function public.sales_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_rid uuid := private.my_restaurant();
begin
  if v_rid is null or not private.is_admin() then raise exception 'FORBIDDEN'; end if;
  return (with pb as (
      select * from public.bills where restaurant_id = v_rid and status = 'paid'
        and (paid_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
    items as (
      select oi.name, sum(oi.qty) qty, sum(oi.qty * oi.price) amount
      from public.order_items oi join public.orders o on o.id = oi.order_id join pb on pb.id = o.bill_id
      where o.status <> 'cancelled' group by oi.name)
    select jsonb_build_object(
      'summary', (select jsonb_build_object('bills', count(*), 'gross', coalesce(sum(subtotal),0), 'discount', coalesce(sum(discount),0),
          'service_charge', coalesce(sum(service_charge),0), 'taxable', coalesce(sum(taxable),0), 'cgst', coalesce(sum(cgst),0),
          'sgst', coalesce(sum(sgst),0), 'round_off', coalesce(sum(round_off),0), 'net', coalesce(sum(total),0),
          'avg_bill', coalesce(round(avg(total),2),0)) from pb),
      'by_method', coalesce((select jsonb_agg(x) from (select payment_method as method, count(*) bills, sum(total) amount
          from pb group by payment_method order by 3 desc) x), '[]'),
      'by_day', coalesce((select jsonb_agg(x order by x.day) from (select (paid_at at time zone 'Asia/Kolkata')::date as day,
          count(*) bills, sum(total) amount from pb group by 1) x), '[]'),
      'by_hour', coalesce((select jsonb_agg(x order by x.hour) from (select extract(hour from paid_at at time zone 'Asia/Kolkata')::int as hour,
          count(*) bills, sum(total) amount from pb group by 1) x), '[]'),
      'top_items', coalesce((select jsonb_agg(x) from (select * from items order by amount desc limit 15) x), '[]'),
      'invoices', coalesce((select jsonb_agg(x order by x.paid_at) from (select id, invoice_no, paid_at, customer_name, customer_gstin,
          taxable, cgst, sgst, round_off, total, payment_method from pb) x), '[]')
    ));
end $$;

-- ───────────────────── Triggers ─────────────────────
create or replace function private.on_order_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status = 'ready' and old.status <> 'ready' then new.ready_at := now(); end if;
  if new.status = 'cancelled' and old.status <> 'cancelled' then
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
create trigger orders_before_update before update on public.orders for each row execute function private.on_order_update();

create or replace function private.on_order_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    perform private.recalc_bill(new.bill_id);
    perform private.auto_toggle_menu(new.restaurant_id);
  end if;
  return null;
end $$;
create trigger orders_after_update after update on public.orders for each row execute function private.on_order_after_update();

-- Paid bills are immutable for non-admin edits through the API
create or replace function private.guard_bills() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'paid' and auth.uid() is not null and not private.is_admin() then
    raise exception 'PAID_BILL_LOCKED';
  end if;
  return new;
end $$;
create trigger bills_guard before update on public.bills for each row execute function private.guard_bills();

-- ───────────────────── RLS ─────────────────────
alter table public.restaurants enable row level security;
alter table public.staff enable row level security;
alter table public.dining_tables enable row level security;
alter table public.categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.inventory_items enable row level security;
alter table public.recipe_lines enable row level security;
alter table public.inventory_txns enable row level security;
alter table public.bills enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.service_requests enable row level security;
alter table public.payments enable row level security;

-- read: any staff of the restaurant
create policy staff_read on public.restaurants for select to authenticated using (id = (select private.my_restaurant()));
create policy admin_update on public.restaurants for update to authenticated using (id = (select private.my_restaurant()) and (select private.is_admin()));

create policy staff_read on public.staff for select to authenticated using (restaurant_id = (select private.my_restaurant()));
create policy admin_write on public.staff for all to authenticated
  using (restaurant_id = (select private.my_restaurant()) and (select private.is_admin()))
  with check (restaurant_id = (select private.my_restaurant()) and (select private.is_admin()));

do $$
declare tbl text;
begin
  foreach tbl in array array['dining_tables','categories','menu_items','inventory_items','recipe_lines'] loop
    execute format('create policy staff_read on public.%I for select to authenticated using (restaurant_id = (select private.my_restaurant()))', tbl);
    execute format('create policy admin_write on public.%I for all to authenticated using (restaurant_id = (select private.my_restaurant()) and (select private.is_admin())) with check (restaurant_id = (select private.my_restaurant()) and (select private.is_admin()))', tbl);
  end loop;
  foreach tbl in array array['inventory_txns','bills','order_items','payments'] loop
    execute format('create policy staff_read on public.%I for select to authenticated using (restaurant_id = (select private.my_restaurant()))', tbl);
  end loop;
  foreach tbl in array array['orders','service_requests'] loop
    execute format('create policy staff_read on public.%I for select to authenticated using (restaurant_id = (select private.my_restaurant()))', tbl);
    execute format('create policy staff_update on public.%I for update to authenticated using (restaurant_id = (select private.my_restaurant())) with check (restaurant_id = (select private.my_restaurant()))', tbl);
  end loop;
end $$;
-- kitchen/waiters may toggle availability of dishes (86-ing) — covered by admin_write for owners; others use this policy
create policy staff_toggle on public.menu_items for update to authenticated
  using (restaurant_id = (select private.my_restaurant())) with check (restaurant_id = (select private.my_restaurant()));
create policy staff_table_status on public.dining_tables for update to authenticated
  using (restaurant_id = (select private.my_restaurant())) with check (restaurant_id = (select private.my_restaurant()));

-- Function grants
revoke execute on all functions in schema public from public;
grant execute on function public.guest_menu(text), public.guest_bill(text), public.guest_place_order(text, jsonb, text, text),
  public.guest_request(text, text), public.guest_demo_pay(text, text),
  public.gateway_bill_for_payment(text, text), public.gateway_record_order(text, uuid, numeric, text),
  public.gateway_mark_paid(text, text, text, text) to anon, authenticated;
grant execute on function public.staff_place_order(uuid, jsonb, text), public.staff_settle_bill(uuid, text, text),
  public.staff_set_discount(uuid, numeric, text, text, text), public.staff_adjust_stock(uuid, numeric, text, text),
  public.sales_report(date, date) to authenticated;

-- Realtime
alter publication supabase_realtime add table public.orders, public.order_items, public.service_requests, public.dining_tables, public.bills, public.menu_items;
