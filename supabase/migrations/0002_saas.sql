-- Arnvix Dinein SaaS layer: platform admins, plans, trials, subscriptions, limits, onboarding.

-- ───────────────────────── Tables ─────────────────────────
create table public.plans (
  id text primary key,
  name text not null,
  tagline text,
  price_monthly numeric(10,2) not null,
  price_yearly numeric(10,2) not null,
  max_tables int,             -- null = unlimited
  max_staff int,              -- null = unlimited
  features jsonb not null default '[]',
  is_active boolean not null default true,
  is_popular boolean not null default false,
  sort int not null default 0
);

insert into public.plans (id, name, tagline, price_monthly, price_yearly, max_tables, max_staff, features, is_popular, sort) values
 ('starter', 'Starter', 'For cafés and small restaurants', 999, 9990, 10, 5,
  '["QR menu, ordering and payments","Kitchen display and KOT printing","GST billing and invoices","Up to 10 tables and 5 staff","Email support"]', false, 1),
 ('growth', 'Growth', 'For busy dine-in restaurants', 1999, 19990, 30, 15,
  '["Everything in Starter","Recipe-based inventory and auto 86","Reports, GST summary and CSV exports","Up to 30 tables and 15 staff","WhatsApp and phone support"]', true, 2),
 ('pro', 'Pro', 'For large and multi-floor venues', 3999, 39990, null, null,
  '["Everything in Growth","Unlimited tables and staff","Priority onboarding and menu setup","Custom branding on bills and QR","Dedicated account manager"]', false, 3);

create table public.platform_settings (
  id int primary key default 1 check (id = 1),
  company_name text not null default 'Arnvix Technology',
  legal_name text default 'Arnvix Technology',
  gstin text,
  address text default 'Address to be updated',
  state text default 'Uttar Pradesh',
  email text default 'support@example.com',
  phone text,
  website text,
  invoice_prefix text not null default 'ARN',
  sac text not null default '997331',
  gst_rate numeric(5,2) not null default 18,
  trial_days int not null default 14,
  grace_days int not null default 3,
  demo_payments boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (id) values (1);

create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

alter table public.restaurants
  add column slug text unique,
  add column status text not null default 'trial' check (status in ('trial','active','suspended','cancelled')),
  add column plan_id text not null default 'starter' references public.plans(id),
  add column billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly','yearly')),
  add column trial_ends_at timestamptz default now() + interval '14 days',
  add column paid_until timestamptz,
  add column suspended_reason text,
  add column owner_name text,
  add column owner_phone text,
  add column city text,
  add column state text,
  add column logo_url text,
  add column brand_color text,
  add column signup_source text not null default 'admin';

create table public.subscription_invoices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  invoice_no text unique,
  plan_id text not null references public.plans(id),
  cycle text not null check (cycle in ('monthly','yearly','custom')),
  months int not null default 1,
  period_start timestamptz,
  period_end timestamptz,
  taxable numeric(12,2) not null,
  cgst numeric(12,2) not null default 0,
  sgst numeric(12,2) not null default 0,
  igst numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  status text not null default 'pending' check (status in ('pending','paid','failed','void')),
  provider text not null default 'razorpay' check (provider in ('razorpay','demo','manual')),
  provider_order_id text unique,
  provider_payment_id text,
  note text,
  bill_to jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.subscription_invoices (restaurant_id, created_at desc);

create table private.platform_counters (key text primary key, value int not null default 0);

-- ───────────────────────── Helpers ─────────────────────────
create or replace function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;
grant execute on function private.is_platform_admin() to authenticated, anon;

create or replace function public.am_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select private.is_platform_admin() $$;

-- 'ok' | 'trial_expired' | 'expired' | 'suspended' | 'cancelled'
create or replace function private.restaurant_access(p_rid uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare r public.restaurants; g int;
begin
  select * into r from public.restaurants where id = p_rid;
  if not found then return 'missing'; end if;
  if r.status in ('suspended','cancelled') then return r.status; end if;
  select grace_days into g from public.platform_settings where id = 1;
  if r.status = 'trial' then
    if r.trial_ends_at is not null and r.trial_ends_at < now() then return 'trial_expired'; end if;
    return 'ok';
  end if;
  if r.paid_until is not null and r.paid_until + make_interval(days => coalesce(g, 3)) < now() then return 'expired'; end if;
  return 'ok';
end $$;

create or replace function public.my_access() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare rid uuid := private.my_restaurant(); r public.restaurants; p public.plans;
begin
  if rid is null then return null; end if;
  select * into r from public.restaurants where id = rid;
  select * into p from public.plans where id = r.plan_id;
  return jsonb_build_object('access', private.restaurant_access(rid), 'status', r.status, 'plan', to_jsonb(p),
    'billing_cycle', r.billing_cycle, 'trial_ends_at', r.trial_ends_at, 'paid_until', r.paid_until,
    'suspended_reason', r.suspended_reason,
    'tables', (select count(*) from public.dining_tables where restaurant_id = rid and is_active),
    'staff', (select count(*) from public.staff where restaurant_id = rid));
end $$;

create or replace function private.slugify(p text) returns text
language sql immutable set search_path = '' as $$
  select trim(both '-' from regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '-', 'g'))
$$;

create or replace function private.unique_slug(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare base text := left(nullif(private.slugify(p_name), ''), 40); s text; i int := 1;
begin
  base := coalesce(base, 'restaurant'); s := base;
  while exists (select 1 from public.restaurants where slug = s) loop i := i + 1; s := base || '-' || i; end loop;
  return s;
end $$;

create or replace function private.invoice_prefix_for(p_name text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(upper(left(regexp_replace(coalesce(p_name, ''), '[^A-Za-z]', '', 'g'), 3)), ''), 'INV')
$$;

-- Create a confirmed email/password auth user (used by platform admins and owners adding staff)
create or replace function private.create_auth_user(p_email text, p_password text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := gen_random_uuid(); e text := lower(trim(p_email));
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'WEAK_PASSWORD'; end if;
  if exists (select 1 from auth.users where email = e) then raise exception 'EMAIL_EXISTS'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', e,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('name', p_name), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', e, 'email_verified', true), 'email', now(), now(), now());
  return uid;
end $$;
revoke execute on function private.create_auth_user(text, text, text) from public, anon, authenticated;

-- Core: create a restaurant with default tables and starter categories
create or replace function private.create_restaurant_core(p jsonb, p_owner uuid, p_source text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid; n int; s public.platform_settings; v_plan text; v_trial int;
begin
  select * into s from public.platform_settings where id = 1;
  v_plan := coalesce(nullif(p->>'plan_id', ''), 'starter');
  if not exists (select 1 from public.plans where id = v_plan and is_active) then raise exception 'BAD_PLAN'; end if;
  if length(trim(coalesce(p->>'name', ''))) < 2 then raise exception 'NAME_REQUIRED'; end if;
  v_trial := coalesce((p->>'trial_days')::int, s.trial_days);
  insert into public.restaurants (name, legal_name, address, phone, email, gstin, city, state, owner_name, owner_phone,
    plan_id, status, trial_ends_at, slug, invoice_prefix, demo_mode, signup_source, default_gst_rate)
  values (trim(p->>'name'), nullif(trim(p->>'legal_name'), ''), nullif(trim(p->>'address'), ''), nullif(trim(p->>'phone'), ''),
    nullif(lower(trim(p->>'email')), ''), nullif(upper(trim(p->>'gstin')), ''), nullif(trim(p->>'city'), ''), nullif(trim(p->>'state'), ''),
    nullif(trim(p->>'owner_name'), ''), nullif(trim(p->>'owner_phone'), ''),
    v_plan, 'trial', now() + make_interval(days => greatest(v_trial, 0)), private.unique_slug(p->>'name'),
    private.invoice_prefix_for(p->>'name'), false, p_source, 5)
  returning id into rid;

  insert into public.staff (user_id, restaurant_id, name, role)
  values (p_owner, rid, coalesce(nullif(trim(p->>'owner_name'), ''), 'Owner'), 'owner');

  n := least(greatest(coalesce((p->>'tables')::int, 6), 1), coalesce((select max_tables from public.plans where id = v_plan), 200));
  insert into public.dining_tables (restaurant_id, label, area, seats, sort)
  select rid, 'T' || g, 'Main Hall', 4, g from generate_series(1, n) g;

  insert into public.categories (restaurant_id, name, sort)
  select rid, c, o from unnest(array['Starters','Main Course','Breads','Rice','Beverages','Desserts']) with ordinality as x(c, o);
  return rid;
end $$;
revoke execute on function private.create_restaurant_core(jsonb, uuid, text) from public, anon, authenticated;

-- ───────────────────── Guards & plan limits ─────────────────────
create or replace function private.guard_restaurant_billing() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and not private.is_platform_admin() and (
     new.status is distinct from old.status or new.plan_id is distinct from old.plan_id or
     new.billing_cycle is distinct from old.billing_cycle or new.trial_ends_at is distinct from old.trial_ends_at or
     new.paid_until is distinct from old.paid_until or new.suspended_reason is distinct from old.suspended_reason or
     new.slug is distinct from old.slug or new.signup_source is distinct from old.signup_source) then
    raise exception 'BILLING_FIELDS_LOCKED';
  end if;
  return new;
end $$;
create trigger restaurants_billing_guard before update on public.restaurants for each row execute function private.guard_restaurant_billing();

create or replace function private.enforce_table_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim int; cnt int;
begin
  if not new.is_active then return new; end if;
  if tg_op = 'UPDATE' and old.is_active then return new; end if;
  select p.max_tables into lim from public.restaurants r join public.plans p on p.id = r.plan_id where r.id = new.restaurant_id;
  if lim is null then return new; end if;
  select count(*) into cnt from public.dining_tables where restaurant_id = new.restaurant_id and is_active and id <> new.id;
  if cnt >= lim then raise exception 'PLAN_LIMIT_TABLES: your plan allows % tables. Upgrade to add more.', lim; end if;
  return new;
end $$;
create trigger dining_tables_limit before insert or update of is_active on public.dining_tables for each row execute function private.enforce_table_limit();

create or replace function private.enforce_staff_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim int; cnt int;
begin
  select p.max_staff into lim from public.restaurants r join public.plans p on p.id = r.plan_id where r.id = new.restaurant_id;
  if lim is null then return new; end if;
  select count(*) into cnt from public.staff where restaurant_id = new.restaurant_id;
  if cnt >= lim then raise exception 'PLAN_LIMIT_STAFF: your plan allows % staff logins. Upgrade to add more.', lim; end if;
  return new;
end $$;
create trigger staff_limit before insert on public.staff for each row execute function private.enforce_staff_limit();

-- No new orders when the subscription is inactive
create or replace function private.enforce_active_subscription() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.restaurant_access(new.restaurant_id) <> 'ok' then raise exception 'RESTAURANT_INACTIVE'; end if;
  return new;
end $$;
create trigger orders_require_active before insert on public.orders for each row execute function private.enforce_active_subscription();

-- Guest menu now reports whether the restaurant is accepting orders, plus branding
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
       'demo_mode', r.demo_mode, 'gstin', r.gstin, 'logo_url', r.logo_url, 'brand_color', r.brand_color,
       'accepting', private.restaurant_access(r.id) = 'ok'),
    'table', jsonb_build_object('id', t.id, 'label', t.label, 'area', t.area),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort, c.name)
       from public.categories c where c.restaurant_id = r.id and c.is_active), '[]'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'category_id', m.category_id, 'name', m.name,
       'description', m.description, 'price', m.price, 'gst_rate', m.gst_rate, 'is_veg', m.is_veg, 'is_available', m.is_available,
       'is_bestseller', m.is_bestseller, 'image_url', m.image_url, 'prep_minutes', m.prep_minutes) order by m.sort, m.name)
       from public.menu_items m where m.restaurant_id = r.id), '[]')
  );
end $$;

-- ───────────────────── Self-serve signup (authenticated user without a restaurant) ─────────────────────
create or replace function public.signup_restaurant(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v_plan text;
begin
  if uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  if exists (select 1 from public.staff where user_id = uid) then raise exception 'ALREADY_ONBOARDED'; end if;
  if exists (select 1 from public.platform_admins where user_id = uid) then raise exception 'PLATFORM_ADMIN'; end if;
  v_plan := coalesce(nullif(p->>'plan_id', ''), 'starter');
  return private.create_restaurant_core(
    (p - 'trial_days') || jsonb_build_object('plan_id', v_plan, 'email', coalesce(p->>'email', (select email from auth.users where id = uid))),
    uid, 'self');
end $$;

-- ───────────────────── Owner: staff management ─────────────────────
create or replace function public.owner_add_staff(p_email text, p_password text, p_name text, p_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare rid uuid := private.my_restaurant(); uid uuid;
begin
  if rid is null or not private.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_role not in ('manager','cashier','kitchen','waiter','owner') then raise exception 'BAD_ROLE'; end if;
  if p_role in ('owner','manager') and private.my_role() <> 'owner' then raise exception 'ONLY_OWNER_CAN_ADD_MANAGERS'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'NAME_REQUIRED'; end if;
  uid := private.create_auth_user(p_email, p_password, p_name);
  insert into public.staff (user_id, restaurant_id, name, role) values (uid, rid, trim(p_name), p_role);
  return uid;
end $$;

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

create or replace function public.owner_set_staff_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.staff;
begin
  select * into s from public.staff where user_id = p_user;
  if not found or s.restaurant_id <> private.my_restaurant() or not private.is_admin() then raise exception 'FORBIDDEN'; end if;
  if s.role in ('owner','manager') and private.my_role() <> 'owner' and p_user <> auth.uid() then raise exception 'FORBIDDEN'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'WEAK_PASSWORD'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
end $$;

-- ───────────────────── Subscription billing ─────────────────────
create or replace function private.next_platform_counter(p_key text) returns int
language sql security definer set search_path = '' as $$
  insert into private.platform_counters as c (key, value) values (p_key, 1)
  on conflict (key) do update set value = c.value + 1 returning value
$$;
revoke execute on function private.next_platform_counter(text) from public, anon, authenticated;

create or replace function private.new_subscription_invoice(p_rid uuid, p_plan text, p_cycle text, p_months int, p_amount numeric, p_provider text, p_note text)
returns public.subscription_invoices
language plpgsql security definer set search_path = '' as $$
declare s public.platform_settings; r public.restaurants; inv public.subscription_invoices; tax numeric; same_state boolean;
begin
  select * into s from public.platform_settings where id = 1;
  select * into r from public.restaurants where id = p_rid;
  tax := round(p_amount * s.gst_rate / 100, 2);
  same_state := lower(coalesce(r.state, s.state)) = lower(coalesce(s.state, ''));
  insert into public.subscription_invoices (restaurant_id, plan_id, cycle, months, taxable, cgst, sgst, igst, total, provider, note, bill_to)
  values (p_rid, p_plan, p_cycle, p_months, p_amount,
    case when same_state then round(tax / 2, 2) else 0 end, case when same_state then tax - round(tax / 2, 2) else 0 end,
    case when same_state then 0 else tax end, p_amount + tax, p_provider, p_note,
    jsonb_build_object('name', coalesce(r.legal_name, r.name), 'address', r.address, 'gstin', r.gstin, 'state', r.state, 'email', r.email, 'phone', r.phone))
  returning * into inv;
  return inv;
end $$;
revoke execute on function private.new_subscription_invoice(uuid, text, text, int, numeric, text, text) from public, anon, authenticated;

create or replace function private.mark_subscription_paid(p_inv uuid, p_payment_ref text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv public.subscription_invoices; r public.restaurants; s public.platform_settings; v_start timestamptz; v_end timestamptz; fy text; n int;
begin
  select * into inv from public.subscription_invoices where id = p_inv for update;
  if not found then raise exception 'INVOICE_NOT_FOUND'; end if;
  if inv.status = 'paid' then return jsonb_build_object('invoice_no', inv.invoice_no, 'already', true); end if;
  select * into r from public.restaurants where id = inv.restaurant_id for update;
  select * into s from public.platform_settings where id = 1;
  v_start := greatest(now(), coalesce(r.paid_until, now()), case when r.status = 'trial' then coalesce(r.trial_ends_at, now()) else now() end);
  v_end := v_start + make_interval(months => inv.months);
  fy := case when extract(month from now() at time zone 'Asia/Kolkata') >= 4
    then to_char(now() at time zone 'Asia/Kolkata', 'YY') || '-' || to_char((now() at time zone 'Asia/Kolkata') + interval '1 year', 'YY')
    else to_char((now() at time zone 'Asia/Kolkata') - interval '1 year', 'YY') || '-' || to_char(now() at time zone 'Asia/Kolkata', 'YY') end;
  n := private.next_platform_counter('invoice:' || fy);
  update public.subscription_invoices set status = 'paid', paid_at = now(), provider_payment_id = coalesce(p_payment_ref, provider_payment_id),
    period_start = v_start, period_end = v_end, invoice_no = s.invoice_prefix || '/' || fy || '/' || lpad(n::text, 5, '0')
  where id = inv.id returning * into inv;
  update public.restaurants set status = 'active', plan_id = inv.plan_id,
    billing_cycle = case when inv.cycle = 'yearly' then 'yearly' else 'monthly' end,
    paid_until = v_end, suspended_reason = null where id = r.id;
  return jsonb_build_object('invoice_no', inv.invoice_no, 'paid_until', v_end);
end $$;
revoke execute on function private.mark_subscription_paid(uuid, text) from public, anon, authenticated;

-- Owner starts a plan purchase: creates a pending invoice
create or replace function public.owner_start_subscription(p_plan text, p_cycle text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rid uuid := private.my_restaurant(); p public.plans; inv public.subscription_invoices; cnt int;
begin
  if rid is null or private.my_role() not in ('owner','manager') then raise exception 'FORBIDDEN'; end if;
  if p_cycle not in ('monthly','yearly') then raise exception 'BAD_CYCLE'; end if;
  select * into p from public.plans where id = p_plan and is_active;
  if not found then raise exception 'BAD_PLAN'; end if;
  if p.max_tables is not null and (select count(*) from public.dining_tables where restaurant_id = rid and is_active) > p.max_tables then
    raise exception 'PLAN_TOO_SMALL_TABLES'; end if;
  if p.max_staff is not null and (select count(*) from public.staff where restaurant_id = rid) > p.max_staff then
    raise exception 'PLAN_TOO_SMALL_STAFF'; end if;
  select count(*) into cnt from public.subscription_invoices where restaurant_id = rid and created_at > now() - interval '1 hour';
  if cnt > 10 then raise exception 'TOO_MANY_ATTEMPTS'; end if;
  inv := private.new_subscription_invoice(rid, p.id, p_cycle, case when p_cycle = 'yearly' then 12 else 1 end,
    case when p_cycle = 'yearly' then p.price_yearly else p.price_monthly end, 'razorpay', null);
  return jsonb_build_object('invoice_id', inv.id, 'total', inv.total, 'taxable', inv.taxable, 'plan', p.name, 'cycle', p_cycle);
end $$;

-- Demo payment for subscriptions (only while platform_settings.demo_payments = true)
create or replace function public.owner_demo_pay_subscription(p_invoice uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv public.subscription_invoices;
begin
  if not (select demo_payments from public.platform_settings where id = 1) then raise exception 'DEMO_DISABLED'; end if;
  select * into inv from public.subscription_invoices where id = p_invoice;
  if not found or inv.restaurant_id <> private.my_restaurant() or private.my_role() not in ('owner','manager') then raise exception 'FORBIDDEN'; end if;
  update public.subscription_invoices set provider = 'demo' where id = inv.id and status = 'pending';
  return private.mark_subscription_paid(inv.id, 'DEMO-' || to_char(now(), 'YYMMDDHH24MISS'));
end $$;

-- Server (gateway secret) hooks for Razorpay subscription payments
create or replace function public.gateway_sub_invoice(p_secret text, p_invoice uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv public.subscription_invoices; r public.restaurants;
begin
  if p_secret is distinct from (select value from private.app_config where key = 'gateway_secret') then raise exception 'FORBIDDEN'; end if;
  select * into inv from public.subscription_invoices where id = p_invoice and status = 'pending';
  if not found then raise exception 'INVOICE_NOT_FOUND'; end if;
  if not exists (select 1 from public.staff where user_id = p_user and restaurant_id = inv.restaurant_id and role in ('owner','manager')) then
    raise exception 'FORBIDDEN'; end if;
  select * into r from public.restaurants where id = inv.restaurant_id;
  return jsonb_build_object('invoice_id', inv.id, 'total', inv.total, 'restaurant', r.name, 'email', r.email, 'phone', coalesce(r.owner_phone, r.phone));
end $$;

create or replace function public.gateway_sub_record_order(p_secret text, p_invoice uuid, p_order text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is distinct from (select value from private.app_config where key = 'gateway_secret') then raise exception 'FORBIDDEN'; end if;
  update public.subscription_invoices set provider_order_id = p_order, provider = 'razorpay' where id = p_invoice and status = 'pending';
end $$;

create or replace function public.gateway_sub_mark_paid(p_secret text, p_order text, p_payment text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_secret is distinct from (select value from private.app_config where key = 'gateway_secret') then raise exception 'FORBIDDEN'; end if;
  select id into v_id from public.subscription_invoices where provider_order_id = p_order;
  if v_id is null then return null; end if;
  return private.mark_subscription_paid(v_id, p_payment);
end $$;

-- ───────────────────── Platform admin RPCs ─────────────────────
create or replace function private.require_platform_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin if not private.is_platform_admin() then raise exception 'FORBIDDEN'; end if; end $$;

create or replace function public.platform_create_restaurant(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid; rid uuid;
begin
  perform private.require_platform_admin();
  uid := private.create_auth_user(p->>'owner_email', p->>'owner_password', coalesce(nullif(p->>'owner_name', ''), 'Owner'));
  rid := private.create_restaurant_core(p || jsonb_build_object('email', coalesce(nullif(p->>'email', ''), p->>'owner_email')), uid, 'admin');
  return jsonb_build_object('restaurant_id', rid, 'owner_id', uid);
end $$;

create or replace function public.platform_restaurants() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
    select jsonb_build_object('id', r.id, 'name', r.name, 'slug', r.slug, 'city', r.city, 'state', r.state, 'status', r.status,
      'access', private.restaurant_access(r.id), 'plan_id', r.plan_id, 'billing_cycle', r.billing_cycle,
      'trial_ends_at', r.trial_ends_at, 'paid_until', r.paid_until, 'owner_name', r.owner_name, 'owner_phone', r.owner_phone,
      'email', r.email, 'created_at', r.created_at, 'signup_source', r.signup_source, 'demo_mode', r.demo_mode,
      'owner_email', (select u.email from public.staff s join auth.users u on u.id = s.user_id where s.restaurant_id = r.id and s.role = 'owner' order by s.created_at limit 1),
      'tables', (select count(*) from public.dining_tables d where d.restaurant_id = r.id and d.is_active),
      'staff', (select count(*) from public.staff s where s.restaurant_id = r.id),
      'orders_30d', (select count(*) from public.orders o where o.restaurant_id = r.id and o.created_at > now() - interval '30 days' and o.status <> 'cancelled'),
      'gmv_30d', (select coalesce(sum(b.total), 0) from public.bills b where b.restaurant_id = r.id and b.status = 'paid' and b.paid_at > now() - interval '30 days'),
      'last_order_at', (select max(o.created_at) from public.orders o where o.restaurant_id = r.id),
      'sub_revenue', (select coalesce(sum(i.total), 0) from public.subscription_invoices i where i.restaurant_id = r.id and i.status = 'paid')) as x
    from public.restaurants r) q), '[]');
end $$;

create or replace function public.platform_restaurant(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'restaurant', (select to_jsonb(r) || jsonb_build_object('access', private.restaurant_access(r.id)) from public.restaurants r where r.id = p_id),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'name', s.name, 'role', s.role, 'email', u.email,
        'last_sign_in_at', u.last_sign_in_at) order by s.role) from public.staff s join auth.users u on u.id = s.user_id where s.restaurant_id = p_id), '[]'),
    'invoices', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at desc) from public.subscription_invoices i where i.restaurant_id = p_id), '[]'),
    'stats', jsonb_build_object(
      'tables', (select count(*) from public.dining_tables where restaurant_id = p_id and is_active),
      'menu_items', (select count(*) from public.menu_items where restaurant_id = p_id),
      'orders_total', (select count(*) from public.orders where restaurant_id = p_id),
      'orders_30d', (select count(*) from public.orders where restaurant_id = p_id and created_at > now() - interval '30 days'),
      'gmv_30d', (select coalesce(sum(total), 0) from public.bills where restaurant_id = p_id and status = 'paid' and paid_at > now() - interval '30 days'),
      'last_order_at', (select max(created_at) from public.orders where restaurant_id = p_id)));
end $$;

create or replace function public.platform_update_restaurant(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  if p ? 'status' and p->>'status' not in ('trial','active','suspended','cancelled') then raise exception 'BAD_STATUS'; end if;
  if p ? 'plan_id' and not exists (select 1 from public.plans where id = p->>'plan_id') then raise exception 'BAD_PLAN'; end if;
  update public.restaurants set
    status = coalesce(p->>'status', status),
    suspended_reason = case when p ? 'status' then case when p->>'status' in ('suspended','cancelled') then nullif(p->>'reason', '') else null end else suspended_reason end,
    plan_id = coalesce(p->>'plan_id', plan_id),
    billing_cycle = coalesce(p->>'billing_cycle', billing_cycle),
    trial_ends_at = case when p ? 'extend_trial_days' then greatest(coalesce(trial_ends_at, now()), now()) + make_interval(days => (p->>'extend_trial_days')::int) else trial_ends_at end,
    paid_until = case when p ? 'paid_until' then (p->>'paid_until')::timestamptz else paid_until end,
    demo_mode = coalesce((p->>'demo_mode')::boolean, demo_mode),
    owner_name = coalesce(p->>'owner_name', owner_name), owner_phone = coalesce(p->>'owner_phone', owner_phone),
    city = coalesce(p->>'city', city), state = coalesce(p->>'state', state)
  where id = p_id;
end $$;

create or replace function public.platform_record_payment(p_id uuid, p_plan text, p_months int, p_amount numeric, p_ref text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare inv public.subscription_invoices;
begin
  perform private.require_platform_admin();
  if p_months < 1 or p_months > 36 then raise exception 'BAD_MONTHS'; end if;
  if p_amount < 0 then raise exception 'BAD_AMOUNT'; end if;
  inv := private.new_subscription_invoice(p_id, p_plan, case when p_months = 12 then 'yearly' when p_months = 1 then 'monthly' else 'custom' end,
    p_months, p_amount, 'manual', p_note);
  return private.mark_subscription_paid(inv.id, nullif(p_ref, ''));
end $$;

create or replace function public.platform_reset_owner_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  if not exists (select 1 from public.staff where user_id = p_user) then raise exception 'NOT_STAFF'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'WEAK_PASSWORD'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
end $$;

create or replace function public.platform_add_admin(p_email text, p_password text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  perform private.require_platform_admin();
  uid := private.create_auth_user(p_email, p_password, p_name);
  insert into public.platform_admins (user_id, name) values (uid, p_name);
  return uid;
end $$;

create or replace function public.platform_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'restaurants', (select count(*) from public.restaurants),
    'by_access', (select coalesce(jsonb_object_agg(a, n), '{}') from (select private.restaurant_access(id) a, count(*) n from public.restaurants group by 1) q),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.restaurants group by 1) q),
    'by_plan', (select coalesce(jsonb_object_agg(plan_id, n), '{}') from (select plan_id, count(*) n from public.restaurants where status = 'active' group by 1) q),
    'mrr', (select coalesce(sum(case when r.billing_cycle = 'yearly' then p.price_yearly / 12 else p.price_monthly end), 0)
            from public.restaurants r join public.plans p on p.id = r.plan_id
            where r.status = 'active' and private.restaurant_access(r.id) = 'ok'),
    'revenue_month', (select coalesce(sum(total), 0) from public.subscription_invoices where status = 'paid' and paid_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
    'revenue_total', (select coalesce(sum(total), 0) from public.subscription_invoices where status = 'paid'),
    'trials_ending_7d', (select count(*) from public.restaurants where status = 'trial' and trial_ends_at between now() and now() + interval '7 days'),
    'renewals_due_7d', (select count(*) from public.restaurants where status = 'active' and paid_until between now() and now() + interval '7 days'),
    'orders_30d', (select count(*) from public.orders where created_at > now() - interval '30 days' and status <> 'cancelled'),
    'gmv_30d', (select coalesce(sum(total), 0) from public.bills where status = 'paid' and paid_at > now() - interval '30 days'),
    'signups', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'n', n) order by d), '[]') from (
        select g::date d, (select count(*) from public.restaurants r where (r.created_at at time zone 'Asia/Kolkata')::date = g::date) n
        from generate_series((now() at time zone 'Asia/Kolkata')::date - 29, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') g) q),
    'revenue_by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', m, 'total', t) order by m), '[]') from (
        select to_char(paid_at at time zone 'Asia/Kolkata', 'YYYY-MM') m, sum(total) t from public.subscription_invoices
        where status = 'paid' and paid_at > now() - interval '12 months' group by 1) q));
end $$;

-- ───────────────────────── RLS ─────────────────────────
alter table public.plans enable row level security;
alter table public.platform_settings enable row level security;
alter table public.platform_admins enable row level security;
alter table public.subscription_invoices enable row level security;

create policy public_read on public.plans for select to anon, authenticated using (true);
create policy platform_write on public.plans for all to authenticated using ((select private.is_platform_admin())) with check ((select private.is_platform_admin()));
create policy public_read on public.platform_settings for select to anon, authenticated using (true);
create policy platform_write on public.platform_settings for update to authenticated using ((select private.is_platform_admin())) with check ((select private.is_platform_admin()));
create policy self_read on public.platform_admins for select to authenticated using (user_id = (select auth.uid()) or (select private.is_platform_admin()));
create policy owner_read on public.subscription_invoices for select to authenticated
  using (restaurant_id = (select private.my_restaurant()) and (select private.is_admin()));
create policy platform_read on public.subscription_invoices for select to authenticated using ((select private.is_platform_admin()));

-- platform admins can read all restaurants (for invoice printing etc.)
create policy platform_read on public.restaurants for select to authenticated using ((select private.is_platform_admin()));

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

alter publication supabase_realtime add table public.restaurants;

-- Existing demo restaurant: Pro plan, active for a year
update public.restaurants set plan_id = 'pro', status = 'active', paid_until = now() + interval '1 year', trial_ends_at = null,
  slug = private.unique_slug(name), owner_name = 'Aarav Mehta', city = 'Lucknow', state = 'Uttar Pradesh', signup_source = 'admin'
where slug is null;

-- Lock down private helpers; only the ones used by RLS policies stay callable
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_restaurant(), private.my_role(), private.is_admin(), private.is_platform_admin(),
  private.restaurant_access(uuid) to anon, authenticated;
