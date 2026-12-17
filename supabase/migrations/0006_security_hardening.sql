-- 0006 security hardening (2026-12-12)
-- 1) Rate limits (per user, per IP, per table QR) on every public RPC that can be abused
-- 2) Server-side validation triggers with friendly messages on every table staff can write
-- 3) Stricter guest order input checks
-- 4) Only the owner (or platform admin) can switch guest "demo payments" on or off
-- 5) Least privilege: anon can no longer write tables at all (RLS already blocked it; now grants do too)
-- 6) Gateway rate-limit RPC for the website's payment API routes

-------------------------------------------------------------------------------
-- 1. Rate limiting
-------------------------------------------------------------------------------
create table if not exists private.rate_limits (
  key text not null,
  bucket timestamptz not null,
  hits int not null default 0,
  primary key (key, bucket)
);
revoke all on private.rate_limits from public, anon, authenticated;

-- Client IP as seen by Supabase's edge (Cloudflare). Returns null when unknown,
-- in which case only the per-user / per-table limits apply.
create or replace function private.client_ip() returns text
language plpgsql stable set search_path = '' as $$
declare h json; v text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then return null;
  end;
  if h is null then return null; end if;
  v := coalesce(h->>'cf-connecting-ip', h->>'x-real-ip', split_part(h->>'x-forwarded-for', ',', 1));
  v := nullif(trim(v), '');
  if v is null or length(v) > 64 then return null; end if;
  return v;
end $$;

-- Fixed-window counter. Raises HTTP 429 (SQLSTATE PT429) once p_max is exceeded.
create or replace function private.rate_limit(p_key text, p_max int, p_window_secs int) returns void
language plpgsql security definer set search_path = '' as $$
declare b timestamptz; n int;
begin
  if p_key is null then return; end if;
  b := to_timestamp(floor(extract(epoch from now()) / p_window_secs) * p_window_secs);
  insert into private.rate_limits as rl (key, bucket, hits) values (left(p_key, 200), b, 1)
  on conflict (key, bucket) do update set hits = rl.hits + 1
  returning hits into n;
  if n > p_max then
    raise exception 'Too many requests. Please wait a minute and try again.' using errcode = 'PT429', hint = 'RATE_LIMITED';
  end if;
end $$;

create or replace function private.rl_ip(p_scope text, p_max int, p_window_secs int) returns void
language plpgsql security definer set search_path = '' as $$
declare ip text := private.client_ip();
begin
  if ip is not null then perform private.rate_limit(p_scope || ':ip:' || ip, p_max, p_window_secs); end if;
end $$;

create or replace function private.rl_user(p_scope text, p_max int, p_window_secs int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then perform private.rate_limit(p_scope || ':u:' || auth.uid(), p_max, p_window_secs); end if;
  perform private.rl_ip(p_scope, p_max * 3, p_window_secs);
end $$;

revoke all on function private.client_ip(), private.rate_limit(text, int, int), private.rl_ip(text, int, int), private.rl_user(text, int, int) from public, anon, authenticated;

-- Old counters are useless after 2 hours.
select cron.schedule('rate-limit-cleanup', '*/20 * * * *', $c$delete from private.rate_limits where bucket < now() - interval '2 hours'$c$);

-- For the website's API routes (they know GATEWAY_SECRET and pass the real client IP).
create or replace function public.gateway_rate_limit(p_secret text, p_key text, p_max int, p_window_secs int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is distinct from (select value from private.app_config where key = 'gateway_secret') then raise exception 'FORBIDDEN'; end if;
  if p_max < 1 or p_max > 10000 or p_window_secs < 1 or p_window_secs > 86400 then raise exception 'BAD_LIMIT'; end if;
  perform private.rate_limit('api:' || left(coalesce(p_key, ''), 150), p_max, p_window_secs);
end $$;
revoke all on function public.gateway_rate_limit(text, text, int, int) from public;
grant execute on function public.gateway_rate_limit(text, text, int, int) to anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Validation triggers (friendly messages, shown as-is in the app)
-------------------------------------------------------------------------------
create or replace function private.v(p_ok boolean, p_msg text) returns void
language plpgsql set search_path = '' as $$
begin
  if not coalesce(p_ok, false) then raise exception 'Invalid input: %', p_msg using errcode = '22023'; end if;
end $$;

create or replace function private.is_https_url(p text) returns boolean
language sql immutable set search_path = '' as $$ select p is null or (p ~ '^https://[^\s<>"'']+$' and length(p) <= 1000) $$;
create or replace function private.is_phone(p text) returns boolean
language sql immutable set search_path = '' as $$ select p is null or p ~ '^[0-9+() -]{6,20}$' $$;
create or replace function private.is_gstin(p text) returns boolean
language sql immutable set search_path = '' as $$ select p is null or p ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' $$;

create or replace function private.validate_menu_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.name := trim(new.name);
  perform private.v(length(new.name) between 1 and 120, 'Dish name must be 1 to 120 characters.');
  perform private.v(length(coalesce(new.description, '')) <= 600, 'Description can be at most 600 characters.');
  perform private.v(new.price between 0 and 1000000, 'Price must be between ₹0 and ₹10,00,000.');
  perform private.v(new.gst_rate in (0, 0.25, 3, 5, 12, 18, 28, 40), 'GST rate must be 0, 5, 12, 18, 28 or 40%.');
  perform private.v(new.prep_minutes is null or new.prep_minutes between 0 and 240, 'Prep time must be 0 to 240 minutes.');
  perform private.v(private.is_https_url(new.image_url), 'Photo link must start with https://');
  perform private.v(length(coalesce(new.station, '')) <= 40, 'Station name is too long.');
  return new;
end $$;
drop trigger if exists menu_items_validate on public.menu_items;
create trigger menu_items_validate before insert or update on public.menu_items for each row execute function private.validate_menu_item();

create or replace function private.validate_category() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.name := trim(new.name);
  perform private.v(length(new.name) between 1 and 60, 'Category name must be 1 to 60 characters.');
  return new;
end $$;
drop trigger if exists categories_validate on public.categories;
create trigger categories_validate before insert or update on public.categories for each row execute function private.validate_category();

create or replace function private.validate_table() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.label := trim(new.label);
  perform private.v(length(new.label) between 1 and 30, 'Table name must be 1 to 30 characters.');
  perform private.v(length(coalesce(new.area, '')) <= 60, 'Area name is too long.');
  perform private.v(new.seats is null or new.seats between 1 and 50, 'Seats must be 1 to 50.');
  return new;
end $$;
drop trigger if exists dining_tables_validate on public.dining_tables;
create trigger dining_tables_validate before insert or update on public.dining_tables for each row execute function private.validate_table();

create or replace function private.validate_inventory_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.name := trim(new.name);
  perform private.v(length(new.name) between 1 and 80, 'Item name must be 1 to 80 characters.');
  perform private.v(length(coalesce(new.unit, '')) <= 20, 'Unit is too long.');
  perform private.v(abs(coalesce(new.stock, 0)) <= 10000000, 'Stock value is out of range.');
  perform private.v(coalesce(new.reorder_level, 0) between 0 and 10000000, 'Reorder level must be 0 or more.');
  perform private.v(coalesce(new.cost_per_unit, 0) between 0 and 10000000, 'Cost must be 0 or more.');
  return new;
end $$;
drop trigger if exists inventory_items_validate on public.inventory_items;
create trigger inventory_items_validate before insert or update on public.inventory_items for each row execute function private.validate_inventory_item();

create or replace function private.validate_recipe_line() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.v(new.qty > 0 and new.qty <= 100000, 'Recipe quantity must be more than 0 and at most 1,00,000.');
  return new;
end $$;
drop trigger if exists recipe_lines_validate on public.recipe_lines;
create trigger recipe_lines_validate before insert or update on public.recipe_lines for each row execute function private.validate_recipe_line();

create or replace function private.validate_restaurant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.name := trim(new.name);
  new.gstin := nullif(upper(trim(new.gstin)), '');
  new.upi_vpa := nullif(trim(new.upi_vpa), '');
  perform private.v(length(new.name) between 2 and 120, 'Restaurant name must be 2 to 120 characters.');
  perform private.v(length(coalesce(new.legal_name, '')) <= 160, 'Legal name is too long.');
  perform private.v(length(coalesce(new.address, '')) <= 400, 'Address can be at most 400 characters.');
  perform private.v(private.is_phone(new.phone) and private.is_phone(new.owner_phone), 'Phone number can only have digits, spaces, + and - (6 to 20 characters).');
  perform private.v(new.email is null or (length(new.email) <= 120 and new.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'), 'Please enter a valid email address.');
  perform private.v(private.is_gstin(new.gstin), 'GSTIN must be 15 characters like 09ABCDE1234F1Z5.');
  perform private.v(new.fssai is null or new.fssai ~ '^[0-9A-Za-z]{1,20}$', 'FSSAI number can only have letters and digits.');
  perform private.v(new.upi_vpa is null or new.upi_vpa ~ '^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$', 'UPI ID must look like name@bank.');
  perform private.v(length(coalesce(new.upi_payee, '')) <= 80, 'UPI payee name is too long.');
  perform private.v(coalesce(new.service_charge_pct, 0) between 0 and 25, 'Service charge must be between 0 and 25%.');
  perform private.v(coalesce(new.default_gst_rate, 5) in (0, 0.25, 3, 5, 12, 18, 28, 40), 'GST rate must be 0, 5, 12, 18, 28 or 40%.');
  perform private.v(length(coalesce(new.bill_footer, '')) <= 400, 'Bill footer can be at most 400 characters.');
  perform private.v(private.is_https_url(new.logo_url), 'Logo link must start with https://');
  perform private.v(new.brand_color is null or new.brand_color ~ '^#[0-9A-Fa-f]{6}$', 'Brand colour must look like #ea580c.');
  perform private.v(length(coalesce(new.city, '')) <= 60 and length(coalesce(new.state, '')) <= 60, 'City or state is too long.');
  perform private.v(length(coalesce(new.owner_name, '')) <= 80, 'Owner name is too long.');
  perform private.v(new.invoice_prefix is null or new.invoice_prefix ~ '^[A-Za-z0-9/-]{0,12}$', 'Invoice prefix can have up to 12 letters, digits, / or -.');
  perform private.v(length(coalesce(new.suspended_reason, '')) <= 300, 'Reason is too long.');
  return new;
end $$;
drop trigger if exists restaurants_validate on public.restaurants;
create trigger restaurants_validate before insert or update on public.restaurants for each row execute function private.validate_restaurant();

create or replace function private.validate_bill() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.v(length(coalesce(new.customer_name, '')) <= 80, 'Customer name can be at most 80 characters.');
  perform private.v(private.is_phone(new.customer_phone), 'Customer phone can only have digits, spaces, + and -.');
  perform private.v(private.is_gstin(new.customer_gstin), 'Customer GSTIN must be 15 characters like 09ABCDE1234F1Z5.');
  perform private.v(coalesce(new.discount, 0) >= 0, 'Discount cannot be negative.');
  perform private.v(length(coalesce(new.payment_ref, '')) <= 120, 'Payment reference is too long.');
  return new;
end $$;
drop trigger if exists bills_validate on public.bills;
create trigger bills_validate before insert or update on public.bills for each row execute function private.validate_bill();

create or replace function private.validate_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.name := trim(new.name);
  perform private.v(length(new.name) between 1 and 80, 'Name must be 1 to 80 characters.');
  return new;
end $$;
drop trigger if exists staff_validate on public.staff;
create trigger staff_validate before insert or update on public.staff for each row execute function private.validate_staff();

create or replace function private.validate_inventory_txn() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.v(length(coalesce(new.note, '')) <= 300, 'Note can be at most 300 characters.');
  perform private.v(abs(new.change) <= 1000000, 'Stock change is out of range.');
  return new;
end $$;
drop trigger if exists inventory_txns_validate on public.inventory_txns;
create trigger inventory_txns_validate before insert on public.inventory_txns for each row execute function private.validate_inventory_txn();

revoke all on function private.v(boolean, text), private.is_https_url(text), private.is_phone(text), private.is_gstin(text),
  private.validate_menu_item(), private.validate_category(), private.validate_table(), private.validate_inventory_item(),
  private.validate_recipe_line(), private.validate_restaurant(), private.validate_bill(), private.validate_staff(),
  private.validate_inventory_txn() from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Stricter guest order core (whole-number qty, uuid ids, bounded name)
-------------------------------------------------------------------------------
create or replace function private.place_order_core(p_table uuid, p_items jsonb, p_note text, p_name text, p_source text)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  t public.dining_tables; r public.restaurants; v_bill uuid; v_order uuid; v_kot int; it jsonb; m public.menu_items; v_qty int;
begin
  select * into t from public.dining_tables where id = p_table and is_active for update;
  if not found then raise exception 'TABLE_NOT_FOUND'; end if;
  select * into r from public.restaurants where id = t.restaurant_id;

  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then raise exception 'EMPTY_ORDER'; end if;
  if jsonb_array_length(p_items) > 40 then raise exception 'TOO_MANY_ITEMS'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) <> 'object' or jsonb_typeof(it->'qty') is distinct from 'number'
       or (it->>'qty')::numeric <> trunc((it->>'qty')::numeric) or (it->>'qty')::numeric not between 1 and 50 then
      raise exception 'INVALID_QTY';
    end if;
    if coalesce(it->>'id', '') !~ '^[0-9a-fA-F-]{36}$' then raise exception 'ITEM_NOT_FOUND'; end if;
    if length(coalesce(it->>'note', '')) > 120 then raise exception 'Invalid input: Dish note can be at most 120 characters.' using errcode = '22023'; end if;
  end loop;

  select id into v_bill from public.bills where table_id = t.id and status = 'open';
  if v_bill is null then
    insert into public.bills (restaurant_id, table_id, customer_name)
    values (t.restaurant_id, t.id, left(nullif(trim(p_name), ''), 60)) returning id into v_bill;
  end if;

  v_kot := private.next_counter(t.restaurant_id, 'kot:' || to_char(now() at time zone 'Asia/Kolkata', 'YYYYMMDD'));

  insert into public.orders (restaurant_id, bill_id, table_id, kot_no, status, source, note, customer_name)
  values (t.restaurant_id, v_bill, t.id, v_kot,
          case when r.auto_accept_orders or p_source = 'staff' then 'accepted' else 'placed' end,
          p_source, left(nullif(trim(p_note), ''), 300), left(nullif(trim(p_name), ''), 60))
  returning id into v_order;

  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := (it->>'qty')::int;
    select * into m from public.menu_items where id = (it->>'id')::uuid and restaurant_id = t.restaurant_id;
    if not found then raise exception 'ITEM_NOT_FOUND'; end if;
    if not m.is_available then raise exception 'ITEM_UNAVAILABLE:%', m.name; end if;
    insert into public.order_items (restaurant_id, order_id, menu_item_id, name, price, gst_rate, qty, is_veg, note)
    values (t.restaurant_id, v_order, m.id, m.name, m.price, m.gst_rate, v_qty, m.is_veg, left(nullif(trim(it->>'note'), ''), 120));
  end loop;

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
end $function$;

-------------------------------------------------------------------------------
-- 4. Rate-limited wrappers. The original function moves to private.<name>_core
--    unchanged; the public name keeps the same arguments, so the app needs no change.
-------------------------------------------------------------------------------
do $mv$
declare f text;
begin
  foreach f in array array[
    'guest_menu(text)', 'guest_bill(text)', 'guest_place_order(text, jsonb, text, text)', 'guest_request(text, text)',
    'guest_demo_pay(text, text)', 'staff_place_order(uuid, jsonb, text)', 'staff_settle_bill(uuid, text, text)',
    'staff_set_discount(uuid, numeric, text, text, text)', 'staff_adjust_stock(uuid, numeric, text, text)',
    'sales_report(date, date)', 'owner_add_staff(text, text, text, text)', 'owner_set_staff_password(uuid, text)',
    'owner_remove_staff(uuid)', 'signup_restaurant(jsonb)', 'platform_add_admin(text, text, text)',
    'platform_reset_owner_password(uuid, text)']
  loop
    execute format('alter function public.%s set schema private', f);
    execute format('alter function private.%s rename to %s', f, split_part(f, '(', 1) || '_core');
    execute format('revoke all on function private.%s from public, anon, authenticated', split_part(f, '(', 1) || '_core(' || split_part(f, '(', 2));
  end loop;
end $mv$;

-- Guests (no login). Limits are per table QR and per IP; restaurant Wi-Fi shares one IP, so IP limits are generous.
create function public.guest_menu(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rate_limit('menu:t:' || left(coalesce(p_token, ''), 64), 120, 60);
  perform private.rl_ip('menu', 300, 60);
  return private.guest_menu_core(p_token);
end $$;

create function public.guest_bill(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rate_limit('bill:t:' || left(coalesce(p_token, ''), 64), 240, 60);
  perform private.rl_ip('bill', 2400, 60);
  return private.guest_bill_core(p_token);
end $$;

create function public.guest_place_order(p_token text, p_items jsonb, p_note text default null, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_name, '')) > 60 then raise exception 'Invalid input: Name can be at most 60 characters.' using errcode = '22023'; end if;
  if length(coalesce(p_note, '')) > 300 then raise exception 'Invalid input: Note can be at most 300 characters.' using errcode = '22023'; end if;
  perform private.rl_ip('order', 30, 600);
  return private.guest_place_order_core(p_token, p_items, p_note, p_name);
end $$;

create function public.guest_request(p_token text, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rate_limit('req:t:' || left(coalesce(p_token, ''), 64), 10, 600);
  perform private.rl_ip('req', 60, 600);
  perform private.guest_request_core(p_token, p_kind);
end $$;

create function public.guest_demo_pay(p_token text, p_method text default 'demo') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rate_limit('demopay:t:' || left(coalesce(p_token, ''), 64), 10, 600);
  return private.guest_demo_pay_core(p_token, p_method);
end $$;

-- Staff (logged in). Limits are per user, with a looser per-IP cap.
create function public.staff_place_order(p_table uuid, p_items jsonb, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_note, '')) > 300 then raise exception 'Invalid input: Note can be at most 300 characters.' using errcode = '22023'; end if;
  perform private.rl_user('staff_order', 60, 60);
  return private.staff_place_order_core(p_table, p_items, p_note);
end $$;

create function public.staff_settle_bill(p_bill uuid, p_method text, p_ref text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_ref, '')) > 120 then raise exception 'Invalid input: Payment reference is too long.' using errcode = '22023'; end if;
  perform private.rl_user('settle', 60, 60);
  return private.staff_settle_bill_core(p_bill, p_method, p_ref);
end $$;

create function public.staff_set_discount(p_bill uuid, p_discount numeric, p_customer_name text default null, p_customer_phone text default null, p_customer_gstin text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_discount is not null and (p_discount < 0 or p_discount > 10000000) then raise exception 'Invalid input: Discount must be between ₹0 and the bill amount.' using errcode = '22023'; end if;
  perform private.rl_user('discount', 60, 60);
  perform private.staff_set_discount_core(p_bill, p_discount, p_customer_name, p_customer_phone, p_customer_gstin);
end $$;

create function public.staff_adjust_stock(p_item uuid, p_change numeric, p_reason text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_change is null or abs(p_change) > 1000000 then raise exception 'Invalid input: Stock change must be at most 10,00,000.' using errcode = '22023'; end if;
  perform private.rl_user('stock', 120, 60);
  perform private.staff_adjust_stock_core(p_item, p_change, p_reason, p_note);
end $$;

create function public.sales_report(p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'Invalid input: Pick a date range of up to 400 days.' using errcode = '22023'; end if;
  perform private.rl_user('report', 30, 60);
  return private.sales_report_core(p_from, p_to);
end $$;

create function public.owner_add_staff(p_email text, p_password text, p_name text, p_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_email, '')) > 120 or length(coalesce(p_password, '')) > 72 or length(coalesce(p_name, '')) > 80 then
    raise exception 'Invalid input: Email, name or password is too long.' using errcode = '22023';
  end if;
  perform private.rl_user('add_staff', 15, 3600);
  return private.owner_add_staff_core(p_email, p_password, p_name, p_role);
end $$;

create function public.owner_set_staff_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_password, '')) > 72 then raise exception 'Invalid input: Password can be at most 72 characters.' using errcode = '22023'; end if;
  perform private.rl_user('set_pw', 15, 3600);
  perform private.owner_set_staff_password_core(p_user, p_password);
end $$;

create function public.owner_remove_staff(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rl_user('rm_staff', 20, 3600);
  perform private.owner_remove_staff_core(p_user);
end $$;

create function public.signup_restaurant(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' or length(p::text) > 5000 then raise exception 'Invalid input: Sign-up details are too long.' using errcode = '22023'; end if;
  perform private.rl_ip('signup', 5, 3600);
  perform private.rate_limit('signup:global', 200, 3600);
  return private.signup_restaurant_core(p);
end $$;

create function public.platform_add_admin(p_email text, p_password text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rl_user('add_admin', 10, 3600);
  return private.platform_add_admin_core(p_email, p_password, p_name);
end $$;

create function public.platform_reset_owner_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_password, '')) > 72 then raise exception 'Invalid input: Password can be at most 72 characters.' using errcode = '22023'; end if;
  perform private.rl_user('reset_pw', 20, 3600);
  perform private.platform_reset_owner_password_core(p_user, p_password);
end $$;

-- Same exposure as before: guests' functions open to everyone, staff functions to signed-in users only.
revoke all on function public.guest_menu(text), public.guest_bill(text), public.guest_place_order(text, jsonb, text, text),
  public.guest_request(text, text), public.guest_demo_pay(text, text) from public;
grant execute on function public.guest_menu(text), public.guest_bill(text), public.guest_place_order(text, jsonb, text, text),
  public.guest_request(text, text), public.guest_demo_pay(text, text) to anon, authenticated;
revoke all on function public.staff_place_order(uuid, jsonb, text), public.staff_settle_bill(uuid, text, text),
  public.staff_set_discount(uuid, numeric, text, text, text), public.staff_adjust_stock(uuid, numeric, text, text),
  public.sales_report(date, date), public.owner_add_staff(text, text, text, text), public.owner_set_staff_password(uuid, text),
  public.owner_remove_staff(uuid), public.signup_restaurant(jsonb), public.platform_add_admin(text, text, text),
  public.platform_reset_owner_password(uuid, text) from public, anon;
grant execute on function public.staff_place_order(uuid, jsonb, text), public.staff_settle_bill(uuid, text, text),
  public.staff_set_discount(uuid, numeric, text, text, text), public.staff_adjust_stock(uuid, numeric, text, text),
  public.sales_report(date, date), public.owner_add_staff(text, text, text, text), public.owner_set_staff_password(uuid, text),
  public.owner_remove_staff(uuid), public.signup_restaurant(jsonb), public.platform_add_admin(text, text, text),
  public.platform_reset_owner_password(uuid, text) to authenticated;

-------------------------------------------------------------------------------
-- 5. Only the owner (or platform admin) may switch guest demo payments on/off.
--    A manager turning it on would let guests "pay" bills without real money.
-------------------------------------------------------------------------------
create or replace function private.guard_restaurant_billing() returns trigger
language plpgsql set search_path = '' as $function$
begin
  if current_user = 'authenticated' and not private.is_platform_admin() and (
     new.status is distinct from old.status or new.plan_id is distinct from old.plan_id or
     new.billing_cycle is distinct from old.billing_cycle or new.trial_ends_at is distinct from old.trial_ends_at or
     new.paid_until is distinct from old.paid_until or new.suspended_reason is distinct from old.suspended_reason or
     new.slug is distinct from old.slug or new.signup_source is distinct from old.signup_source) then
    raise exception 'BILLING_FIELDS_LOCKED';
  end if;
  if current_user = 'authenticated' and not private.is_platform_admin()
     and new.demo_mode is distinct from old.demo_mode and private.my_role() is distinct from 'owner' then
    raise exception 'Only the owner can switch demo payments on or off.';
  end if;
  return new;
end $function$;

-------------------------------------------------------------------------------
-- 6. Least privilege on tables: anon only ever reads plans / platform settings
--    (RLS already returned nothing else). Nobody gets TRUNCATE/TRIGGER/REFERENCES.
-------------------------------------------------------------------------------
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;
