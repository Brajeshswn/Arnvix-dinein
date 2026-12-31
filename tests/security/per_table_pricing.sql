-- Tests for 0008_per_table_pricing.sql. Runs as real API roles and rolls everything back.
-- Usage (local database with migrations and seed applied): psql -v ON_ERROR_STOP=1 -f tests/security/per_table_pricing.sql
begin;
create temp table r(n serial, name text, ok boolean, got text);
grant all on r to public; grant all on sequence r_n_seq to public;
create function pg_temp.chk(p_name text, p_ok boolean, p_got text default null) returns void language sql as
  $$ insert into r(name, ok, got) values (p_name, coalesce(p_ok, false), p_got) $$;
create function pg_temp.act(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', case when p_user is null then '' else json_build_object('sub', p_user)::text end, true);
  perform set_config('role', case when p_user is null then 'anon' else 'authenticated' end, true);
end $$;
create function pg_temp.err(q text) returns text language plpgsql as $$ begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;

do $$
declare u uuid := gen_random_uuid(); a uuid := gen_random_uuid(); rid uuid; j jsonb; e text; n int; before numeric; ends timestamptz;
begin
  perform set_config('request.headers', '{"x-real-ip":"10.0.0.9"}', true);
  insert into auth.users(id, email) values (u, 'pt-owner@test.local'), (a, 'pt-admin@test.local');
  insert into public.platform_admins(user_id, name) values (a, 'T');
  update public.platform_settings set gstin = null where id = 1;

  perform pg_temp.act(null);
  select count(*) into n from public.plans where is_active;
  perform pg_temp.chk('public site sees exactly one plan', n = 1, n::text);
  perform pg_temp.act(u);
  -- 'growth' is what an old open tab still sends
  rid := public.signup_restaurant('{"name":"Test Dhaba","tables":8,"plan_id":"growth","state":"Bihar"}');
  perform set_config('role', 'none', true);
  perform pg_temp.chk('sign-up with an old plan lands on per-table', (select plan_id = 'per-table' and status = 'trial' from public.restaurants where id = rid));
  perform pg_temp.act(u);
  j := public.owner_start_subscription('per-table', 'monthly');
  perform pg_temp.chk('8 tables pay the 10-table minimum, 990', (j->>'total')::numeric = 990 and (j->>'tables')::int = 10, j::text);
  insert into public.dining_tables(restaurant_id, label, sort) select rid, 'X' || g, 50 + g from generate_series(1, 2) g;
  j := public.owner_start_subscription('per-table', 'monthly');
  perform pg_temp.chk('10 tables = 990', (j->>'total')::numeric = 990, j::text);
  insert into public.dining_tables(restaurant_id, label, sort) values (rid, 'X3', 60);
  j := public.owner_start_subscription('per-table', 'monthly');
  perform pg_temp.chk('11 tables = 1089', (j->>'total')::numeric = 1089 and (j->>'tables')::int = 11, j::text);
  update public.dining_tables set is_active = false where restaurant_id = rid and label = 'X3';
  j := public.owner_start_subscription('per-table', 'monthly');
  perform pg_temp.chk('switched-off table is not billed', (j->>'total')::numeric = 990, j::text);
  insert into public.dining_tables(restaurant_id, label, sort) select rid, 'Y' || g, 70 + g from generate_series(1, 40) g;
  j := public.owner_start_subscription('per-table', 'monthly');
  perform pg_temp.chk('50 tables = 4950, no table limit', (j->>'total')::numeric = 4950, j::text);
  e := pg_temp.err($q$select public.owner_start_subscription('per-table','yearly')$q$);
  perform pg_temp.chk('yearly refused while it has no price', e like '%BAD_CYCLE%', e);
  e := pg_temp.err($q$select public.owner_start_subscription('starter','monthly')$q$);
  perform pg_temp.chk('old plan cannot be bought', e like '%BAD_PLAN%', e);
  e := pg_temp.err($q$update public.plans set price_monthly = 1$q$);
  perform pg_temp.chk('owner cannot change prices', (select price_monthly = 99 from public.plans where id = 'per-table'), e);
  e := pg_temp.err(format($q$select private.active_tables(%L)$q$, rid));
  perform pg_temp.chk('helper is not callable by owners', e like '%permission denied%', e);

  perform set_config('role', 'none', true);
  update public.platform_settings set gstin = '10ABCDE1234F1Z5' where id = 1;
  delete from public.subscription_invoices where restaurant_id = rid;
  perform pg_temp.act(u);
  j := public.owner_start_subscription('per-table', 'monthly');
  perform pg_temp.chk('with a GSTIN, 18% is added on top', (j->>'taxable')::numeric = 4950 and (j->>'total')::numeric = 5841, j::text);

  perform pg_temp.act(a);
  before := (public.platform_stats()->>'mrr')::numeric;
  j := public.platform_record_payment(rid, 'per-table', 1, 4950, 'UTR1', null);
  perform pg_temp.chk('offline payment activates the restaurant', j->>'invoice_no' is not null, j::text);
  perform pg_temp.chk('MRR counts tables', (public.platform_stats()->>'mrr')::numeric - before = 4950, public.platform_stats()->>'mrr');
  perform set_config('role', 'none', true);
  perform pg_temp.chk('invoice records billed tables', (select tables = 50 from public.subscription_invoices where restaurant_id = rid and status = 'paid'));
end $$;
select n, case when ok then 'PASS' else 'FAIL' end as result, name, got from r order by n;
rollback;
