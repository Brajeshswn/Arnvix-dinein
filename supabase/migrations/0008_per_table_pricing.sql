-- Per-table pricing: ₹99 per table per month, billed for at least 10 tables.
-- Replaces the Starter, Growth and Pro plans. The old plan rows stay (switched off) because old invoices refer to them.
-- Safe to run twice.

alter table public.plans add column if not exists per_table boolean not null default false;
alter table public.plans add column if not exists min_tables integer not null default 1 check (min_tables between 1 and 1000);
alter table public.subscription_invoices add column if not exists tables integer;

insert into public.plans (id, name, tagline, price_monthly, price_yearly, max_tables, max_staff, features, is_active, is_popular, sort, per_table, min_tables)
values ('per-table', 'Per table', 'One price, every feature included', 99, 0, null, null,
  '["QR menu, ordering and payments","Kitchen display and KOT printing","GST billing and invoices","Recipe-based inventory and auto sold-out","Reports, GST summary and CSV exports","Your logo on bills and QR","Unlimited staff logins","WhatsApp and phone support"]',
  true, true, 1, true, 10)
on conflict (id) do nothing;
update public.plans set is_active = false, is_popular = false where id in ('starter', 'growth', 'pro');

-- Price of one billing period. A per-table plan charges for the tables in use, never fewer than its minimum.
create or replace function private.plan_amount(p public.plans, p_cycle text, p_tables integer) returns numeric
language sql immutable set search_path to '' as $$
  select (case when p_cycle = 'yearly' then p.price_yearly else p.price_monthly end)
       * (case when p.per_table then greatest(coalesce(p_tables, 0), p.min_tables) else 1 end);
$$;
revoke all on function private.plan_amount(public.plans, text, integer) from public, anon, authenticated;

create or replace function private.active_tables(p_rid uuid) returns integer
language sql stable security definer set search_path to '' as $$
  select count(*)::int from public.dining_tables where restaurant_id = p_rid and is_active;
$$;
revoke all on function private.active_tables(uuid) from public, anon, authenticated;

create or replace function public.owner_start_subscription(p_plan text, p_cycle text)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare rid uuid := private.my_restaurant(); p public.plans; inv public.subscription_invoices; cnt int; n int;
begin
  if rid is null or private.my_role() not in ('owner','manager') then raise exception 'FORBIDDEN'; end if;
  if p_cycle not in ('monthly','yearly') then raise exception 'BAD_CYCLE'; end if;
  select * into p from public.plans where id = p_plan and is_active;
  if not found then raise exception 'BAD_PLAN'; end if;
  if p_cycle = 'yearly' and p.price_yearly <= 0 then raise exception 'BAD_CYCLE'; end if;
  n := private.active_tables(rid);
  if p.max_tables is not null and n > p.max_tables then raise exception 'PLAN_TOO_SMALL_TABLES'; end if;
  if p.max_staff is not null and (select count(*) from public.staff where restaurant_id = rid) > p.max_staff then
    raise exception 'PLAN_TOO_SMALL_STAFF'; end if;
  select count(*) into cnt from public.subscription_invoices where restaurant_id = rid and created_at > now() - interval '1 hour';
  if cnt > 10 then raise exception 'TOO_MANY_ATTEMPTS'; end if;
  inv := private.new_subscription_invoice(rid, p.id, p_cycle, case when p_cycle = 'yearly' then 12 else 1 end,
    private.plan_amount(p, p_cycle, n), 'razorpay', null);
  if p.per_table then
    update public.subscription_invoices set tables = greatest(n, p.min_tables) where id = inv.id returning * into inv;
  end if;
  return jsonb_build_object('invoice_id', inv.id, 'total', inv.total, 'taxable', inv.taxable, 'plan', p.name, 'cycle', p_cycle, 'tables', inv.tables);
end $function$;

create or replace function public.platform_record_payment(p_id uuid, p_plan text, p_months integer, p_amount numeric, p_ref text, p_note text)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare inv public.subscription_invoices; p public.plans;
begin
  perform private.require_platform_admin();
  if p_months < 1 or p_months > 36 then raise exception 'BAD_MONTHS'; end if;
  if p_amount < 0 then raise exception 'BAD_AMOUNT'; end if;
  inv := private.new_subscription_invoice(p_id, p_plan, case when p_months = 12 then 'yearly' when p_months = 1 then 'monthly' else 'custom' end,
    p_months, p_amount, 'manual', p_note);
  select * into p from public.plans where id = p_plan;
  if p.per_table then
    update public.subscription_invoices set tables = greatest(private.active_tables(p_id), p.min_tables) where id = inv.id;
  end if;
  return private.mark_subscription_paid(inv.id, nullif(p_ref, ''));
end $function$;

-- Sign-up: an old link or an old open tab can still ask for a plan that is switched off. Use the first available plan then.
create or replace function private.create_restaurant_core(p jsonb, p_owner uuid, p_source text)
 returns uuid language plpgsql security definer set search_path to '' as $function$
declare rid uuid; n int; s public.platform_settings; v_plan text; v_trial int;
begin
  select * into s from public.platform_settings where id = 1;
  select id into v_plan from public.plans where is_active order by (id = coalesce(p->>'plan_id', '')) desc, sort limit 1;
  if v_plan is null then raise exception 'BAD_PLAN'; end if;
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
end $function$;

-- Monthly recurring revenue on the platform dashboard, now per table. Only the 'mrr' line changes.
do $do$
declare src text := pg_get_functiondef('public.platform_stats()'::regprocedure); out text;
begin
  if position('private.plan_amount' in src) > 0 then return; end if;
  out := replace(src, 'case when r.billing_cycle = ''yearly'' then p.price_yearly / 12 else p.price_monthly end',
    'case when r.billing_cycle = ''yearly'' then private.plan_amount(p, ''yearly'', private.active_tables(r.id)) / 12 else private.plan_amount(p, ''monthly'', private.active_tables(r.id)) end');
  if out = src then raise exception 'platform_stats has changed, update this migration'; end if;
  execute out;
end $do$;

-- Restaurants that have never paid move to the new plan, and so does the public demo (with its nightly reset copy).
update public.restaurants r set plan_id = 'per-table', billing_cycle = 'monthly'
where plan_id in ('starter', 'growth', 'pro')
  and (demo_mode or not exists (select 1 from public.subscription_invoices i where i.restaurant_id = r.id and i.status = 'paid'));
update private.demo_snapshot set data = jsonb_set(data, '{plan_id}', '"per-table"') where name = 'restaurant';

-- The terms page shows this date as "Last updated".
update public.platform_settings set updated_at = now() where id = 1;
