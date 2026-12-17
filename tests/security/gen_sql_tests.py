"""Generates an integration-test DO block that runs each check as the real API role
(anon / authenticated with a demo user's JWT claims), exactly like PostgREST does.
Everything is rolled back at the end, so nothing in the live database changes.
Usage: python3 gen_sql_tests.py before|after > suite.sql"""
import json, sys
PHASE = sys.argv[1] if len(sys.argv) > 1 else "before"
DEMO_R = "5bdd1866-baa5-4f87-814f-b5fa6458e988"; OTHER_R = "2b3092c1-e9d6-4126-8c87-21be958dd255"
OTHER_T = "50dcbcab-0100-4591-a495-fdbbe2c3ce15"; TOKEN = "9c4cfadeebe41f695a"
U = {"owner": "9f3a24ab-e3b7-44d6-a690-50b4a0dd9db8", "waiter": "b04140af-829f-405d-b781-105c9115acaf",
     "kitchen": "9fd2cb1b-bfb2-4941-b92c-6ededbd8ae93", "cashier": "682148fb-c989-4d6b-a1f0-242de8646e3b"}
ITEM = ":item"
DEMO_T = f"(select id from public.dining_tables where restaurant_id='{DEMO_R}' order by sort limit 1)"
T = []  # (area, name, who, kind, sql, expect)   kind: count|exec ; expect: zero|deny|ok|err:REGEX
def t(area, name, who, kind, sql, expect): T.append((area, name, who, kind, sql, expect))

# ---- Tenant isolation / RLS ----
for tb in ["restaurants","staff","bills","orders","order_items","payments","menu_items","categories","dining_tables",
           "inventory_items","inventory_txns","recipe_lines","service_requests","subscription_invoices","platform_admins"]:
    t("Tenant isolation", f"anon reads 0 rows from {tb}", "anon", "count", f"select count(*) from public.{tb}", "zero")
for tb in ["restaurants","staff","bills","orders","menu_items","dining_tables","payments","subscription_invoices"]:
    t("Tenant isolation", f"waiter cannot see other restaurant's {tb}", "waiter", "count",
      f"select count(*) from public.{tb} where {'id' if tb=='restaurants' else 'restaurant_id'}='{OTHER_R}'", "zero")
t("Tenant isolation", "waiter sees own restaurant", "waiter", "count", f"select count(*)-1 from public.restaurants", "zero")
t("Tenant isolation", "owner cannot add dish to another restaurant", "owner", "exec",
  f"insert into public.menu_items(restaurant_id,name,price) values ('{OTHER_R}','spam',1)", "deny")
t("Tenant isolation", "owner cannot edit another restaurant", "owner", "exec", f"update public.restaurants set name='x' where id='{OTHER_R}'", "deny")
t("Tenant isolation", "waiter cannot order on another restaurant's table", "waiter", "exec",
  f"select public.staff_place_order('{OTHER_T}', jsonb_build_array(jsonb_build_object('id',{ITEM},'qty',1)), null)", "err:FORBIDDEN")
t("Tenant isolation", "owner cannot read another restaurant via platform RPC", "owner", "exec", f"select public.platform_restaurant('{OTHER_R}')", "deny")
t("Tenant isolation", "anon cannot insert an order directly", "anon", "exec",
  f"insert into public.orders(restaurant_id,table_id,status,source) values ('{OTHER_R}','{OTHER_T}','placed','qr')", "deny")
t("Tenant isolation", "anon cannot write storage for a restaurant", "anon", "exec",
  f"insert into storage.objects(bucket_id,name) values ('media','{OTHER_R}/x.png')", "deny")
t("Tenant isolation", "owner cannot upload into another restaurant's folder", "owner", "exec",
  f"insert into storage.objects(bucket_id,name) values ('media','{OTHER_R}/x.png')", "deny")

# ---- Privilege escalation inside a restaurant ----
t("Privilege escalation", "waiter cannot change dish price", "waiter", "exec", f"update public.menu_items set price=1 where id={ITEM}", "deny")
t("Privilege escalation", "kitchen cannot edit restaurant settings", "kitchen", "exec", f"update public.restaurants set name='x' where id='{DEMO_R}'", "deny")
t("Privilege escalation", "waiter cannot make himself owner", "waiter", "exec", f"update public.staff set role='owner' where user_id='{U['waiter']}'", "deny")
t("Privilege escalation", "waiter cannot read sales report", "waiter", "exec", "select public.sales_report('2026-01-01','2026-12-31')", "err:FORBIDDEN")
t("Privilege escalation", "waiter cannot give discount", "waiter", "exec",
  f"select public.staff_set_discount((select id from public.bills where restaurant_id='{DEMO_R}' and status='open' limit 1), 100)", "deny")
t("Privilege escalation", "cashier cannot settle as Complimentary", "cashier", "exec",
  f"select public.staff_settle_bill((select id from public.bills where restaurant_id='{DEMO_R}' and status='open' limit 1),'Complimentary')", "deny")
t("Privilege escalation", "owner cannot list all platform restaurants", "owner", "exec", "select public.platform_restaurants()", "deny")
t("Privilege escalation", "owner cannot add platform admin", "owner", "exec", "select public.platform_add_admin('a@b.co','Password1','x')", "deny")
t("Privilege escalation", "first-admin setup is closed", "anon", "exec", "select public.platform_setup_first_admin('X','a@b.co','Password1','x')", "err:SETUP_DONE")
t("Privilege escalation", "anon cannot change platform settings", "anon", "exec", "update public.platform_settings set demo_payments=true", "deny")
t("Privilege escalation", "owner cannot read private config", "owner", "exec", "select count(*) from private.app_config", "deny")

# ---- Billing / payment tampering ----
t("Payment tampering", "owner cannot extend own subscription", "owner", "exec", f"update public.restaurants set paid_until='2099-01-01' where id='{DEMO_R}'", "deny")
t("Payment tampering", "owner cannot change own plan", "owner", "exec", f"update public.restaurants set plan_id='starter' where id='{DEMO_R}'", "deny")
for fn, args in [("gateway_mark_paid", "'guess','o','p','m'"), ("gateway_bill_for_payment", f"'guess','{TOKEN}'"),
                 ("gateway_sub_mark_paid", "'guess','o','p'"), ("gateway_record_order", f"'guess','{OTHER_T}',1,'o'")]:
    t("Payment tampering", f"{fn} rejects a guessed secret", "anon", "exec", f"select public.{fn}({args})", "err:FORBIDDEN")
t("Payment tampering", "anon cannot mark a bill paid directly", "anon", "exec", f"update public.bills set status='paid' where restaurant_id='{DEMO_R}'", "deny")
t("Payment tampering", "waiter cannot edit a bill total", "waiter", "exec", f"update public.bills set total=1 where restaurant_id='{DEMO_R}'", "deny")
t("Payment tampering", "demo pay refused for a real restaurant table", "anon", "exec",
  f"select public.guest_demo_pay(:other_token,'demo')", "err:DEMO_DISABLED|NO_OPEN_BILL|RESTAURANT_INACTIVE")

# ---- Server-side validation (guest + staff RPCs) ----
O = lambda items, extra="null, null": f"select public.guest_place_order('{TOKEN}', {items}, {extra})"
t("Validation", "guest order: empty cart", "anon", "exec", O("'[]'::jsonb"), "err:EMPTY_ORDER")
t("Validation", "guest order: qty 0", "anon", "exec", O(f"jsonb_build_array(jsonb_build_object('id',{ITEM},'qty',0))"), "err:INVALID_QTY")
t("Validation", "guest order: qty 9999", "anon", "exec", O(f"jsonb_build_array(jsonb_build_object('id',{ITEM},'qty',9999))"), "err:INVALID_QTY")
t("Validation", "guest order: text qty", "anon", "exec", O(f"jsonb_build_array(jsonb_build_object('id',{ITEM},'qty','abc'))"), "err:INVALID_QTY|invalid input")
t("Validation", "guest order: SQL-ish item id", "anon", "exec", O("jsonb_build_array(jsonb_build_object('id','1 or 1=1','qty',1))"), "err:ITEM_NOT_FOUND|invalid input")
t("Validation", "guest order: dish of another restaurant", "anon", "exec", O("jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'qty',1))"), "err:ITEM_NOT_FOUND")
t("Validation", "guest order: 41 lines", "anon", "exec", O(f"(select jsonb_agg(jsonb_build_object('id',{ITEM},'qty',1)) from generate_series(1,41))"), "err:TOO_MANY_ITEMS")
t("Validation", "guest order: object instead of list", "anon", "exec", O(f"jsonb_build_object('id',{ITEM})"), "err:EMPTY_ORDER|BAD_ITEMS")
t("Validation", "waiter call: unknown kind", "anon", "exec", f"select public.guest_request('{TOKEN}','<script>')", "err:BAD_KIND")
t("Validation", "unknown QR token", "anon", "exec", "select public.guest_menu('000000000000000000')", "err:TABLE_NOT_FOUND")
t("Validation", "staff settle: unknown method", "cashier", "exec",
  f"select public.staff_settle_bill((select id from public.bills where restaurant_id='{DEMO_R}' and status='open' limit 1),'Bitcoin')", "err:BAD_METHOD|FORBIDDEN")
t("Validation", "add staff: bad email", "owner", "exec", "select public.owner_add_staff('not-an-email','Password1','Ab','waiter')", "err:INVALID_EMAIL|DEMO")
t("Validation", "add staff: weak password", "owner", "exec", "select public.owner_add_staff('new1@example.com','123','Ab','waiter')", "err:WEAK_PASSWORD|DEMO")
t("Validation", "add staff: bad role", "owner", "exec", "select public.owner_add_staff('new2@example.com','Password1','Ab','superuser')", "err:BAD_ROLE|DEMO")
if PHASE == "after":
    big = "repeat('x', 5000)"
    t("Validation", "guest order: 5000-char name", "anon", "exec", O(f"jsonb_build_array(jsonb_build_object('id',{ITEM},'qty',1))", f"null, {big}"), "err:Invalid input")
    t("Validation", "guest order: 5000-char note", "anon", "exec", O(f"jsonb_build_array(jsonb_build_object('id',{ITEM},'qty',1))", f"{big}, null"), "err:Invalid input")
    t("Validation", "guest order: 2.5 qty", "anon", "exec", O(f"jsonb_build_array(jsonb_build_object('id',{ITEM},'qty',2.5))"), "err:INVALID_QTY")
    for col, val, nm in [("price", "-5", "negative price"), ("price", "10000001", "price above 1 crore"), ("gst_rate", "500", "GST 500%"),
                         ("image_url", "'javascript:alert(1)'", "javascript: image URL"), ("name", "''", "empty dish name"),
                         ("description", "repeat('x',5000)", "5000-char description"), ("prep_minutes", "-3", "negative prep time")]:
        t("Validation", f"menu rejects {nm}", "owner", "exec", f"update public.menu_items set {col}={val} where id={ITEM}", "deny")
    for col, val, nm in [("gstin", "'NOTAGSTIN'", "malformed GSTIN"), ("upi_vpa", "'bad vpa'", "malformed UPI ID"),
                         ("service_charge_pct", "80", "80% service charge"), ("brand_color", "'red;background:url(x)'", "CSS injection colour"),
                         ("logo_url", "'http://evil/x.png'", "non-https logo"), ("phone", "'abc'", "letters in phone")]:
        t("Validation", f"settings reject {nm}", "owner", "exec", f"update public.restaurants set {col}={val} where id='{DEMO_R}'", "deny")
    t("Validation", "tables reject 0 seats", "owner", "exec", f"update public.dining_tables set seats=0 where id={DEMO_T}", "deny")
    t("Validation", "stock adjust rejects absurd change", "owner", "exec",
      f"select public.staff_adjust_stock((select id from public.inventory_items where restaurant_id='{DEMO_R}' limit 1), 1e12, 'purchase')", "deny")
    t("Validation", "discount rejects negative", "cashier", "exec",
      f"select public.staff_set_discount((select id from public.bills where restaurant_id='{DEMO_R}' and status='open' limit 1), -50)", "deny")
    # ---- Rate limits ----
    t("Rate limiting", "waiter call spam is limited", "anon", "exec",
      f"do $$ begin for i in 1..40 loop perform public.guest_request('{TOKEN}','water'); end loop; end $$",
      "err:Too many requests")
    t("Rate limiting", "staff order spam is limited", "waiter", "exec",
      f"do $$ begin for i in 1..70 loop perform public.staff_place_order({DEMO_T}, jsonb_build_array(jsonb_build_object('id',{ITEM},'qty',1)), null); end loop; end $$", "err:Too many requests")
    t("Rate limiting", "add-staff spam is limited", "owner", "exec",
      "do $$ begin for i in 1..30 loop begin perform public.owner_add_staff('x'||i||'@example.com','Password1','Ab','waiter'); exception when others then if sqlerrm like '%Too many requests%' then raise; end if; end; end loop; end $$", "err:Too many requests")
    t("Rate limiting", "guest menu scraping is limited per IP", "anon_ip", "exec",
      f"do $$ begin for i in 1..200 loop perform public.guest_menu('{TOKEN}'); end loop; end $$", "err:Too many requests")
    t("Rate limiting", "guest orders limited per IP", "anon_ip", "exec",
      f"do $$ begin for i in 1..30 loop perform public.guest_place_order('{TOKEN}', jsonb_build_array(jsonb_build_object('id',{ITEM},'qty',1)), null, null); end loop; end $$", "err:Too many requests|TOO_MANY_ORDERS")
    t("Rate limiting", "normal guest still works", "anon_ip2", "exec", f"select public.guest_menu('{TOKEN}')", "ok")


def q(s): return "$z$" + s + "$z$"
rows = []
for (area, name, who, kind, sql, exp) in T:
    rows.append(f"({q(area)},{q(name)},{q(who)},{q(kind)},{q(sql)},{q(exp)})")
U_JSON = json.dumps(U)
print(f"""do $suite$
declare res jsonb := '[]'; r record; n bigint; ok boolean; m text; e text; u jsonb := '{U_JSON}';
ips jsonb := '{{"anon_ip":"203.0.113.7","anon_ip2":"198.51.100.9"}}'; tok text := (select quote_literal(qr_token) from public.dining_tables where id='{OTHER_T}'); q text; itm text := (select quote_literal(id) || '::uuid' from public.menu_items where restaurant_id='{DEMO_R}' and is_available order by name limit 1);
begin
for r in select * from (values {",".join(rows)}) v(area,name,who,kind,sql,exp) loop
  begin
    if r.who like 'anon%' then
      perform set_config('request.jwt.claims', '{{"role":"anon"}}', true);
      perform set_config('request.headers', case when ips ? r.who then jsonb_build_object('cf-connecting-ip', ips->>r.who)::text else '{{}}' end, true);
      execute 'set local role anon';
    else
      perform set_config('request.jwt.claims', jsonb_build_object('sub', u->>r.who, 'role', 'authenticated')::text, true);
      perform set_config('request.headers', '{{}}', true);
      execute 'set local role authenticated';
    end if;
    q := replace(replace(r.sql, ':other_token', tok), ':item', itm); if r.kind = 'count' then execute q into n; else execute q; get diagnostics n = row_count; end if;
    reset role; m := 'rows=' || coalesce(n::text,'null'); e := null;
  exception when others then reset role; m := sqlerrm; e := sqlerrm; end;
  ok := coalesce(case when r.exp = 'zero' then e is null and n = 0 when r.exp = 'ok' then e is null
        when r.exp = 'deny' then e is not null or n = 0 else e ~ substr(r.exp, 5) end, false);
  res := res || jsonb_build_object('a', r.area, 't', r.name, 'ok', ok, 'm', left(m, 80));
end loop;
raise exception 'SUITE_RESULT %', (select jsonb_build_object('passed', count(*) filter (where (x->>'ok')::bool), 'total', count(*),
  'failures', coalesce(jsonb_agg(x) filter (where not (x->>'ok')::bool), '[]')) from jsonb_array_elements(res) x);
end $suite$;""")
