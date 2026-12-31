-- Tests for 0007_table_lock_and_bill_rules.sql. Runs as the real API roles and rolls everything back.
-- Usage (local database with the migrations and seed applied): psql -v ON_ERROR_STOP=1 -f tests/security/bill_rules.sql
begin;
create temp table r(n serial, name text, ok boolean, got text);
grant all on r to public; grant all on sequence r_n_seq to public;
create function pg_temp.chk(p_name text, p_ok boolean, p_got text default null) returns void language sql as
  $$ insert into r(name, ok, got) values (p_name, coalesce(p_ok, false), p_got) $$;
create function pg_temp.act(p_role text) returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', case when p_role = 'anon' then '' else
    json_build_object('sub', (select id from auth.users where email = p_role || '@example.com'))::text end, true);
  perform set_config('role', case when p_role = 'anon' then 'anon' else 'authenticated' end, true);
end $$;
create function pg_temp.ip(p text) returns void language sql as $$ select set_config('request.headers', json_build_object('x-real-ip', p)::text, true) $$;
create function pg_temp.err(q text) returns text language plpgsql as $$ begin execute q; return 'OK'; exception when others then return sqlstate || ' ' || sqlerrm; end $$;

do $$
declare tok text; tid uuid; rid uuid; item uuid; items jsonb; j jsonb; e text; oid uuid; oid2 uuid; bid uuid; s0 numeric; s1 numeric; inv uuid; tok2 text; tid2 uuid;
begin
  perform pg_temp.ip('10.0.0.1');
  select id into rid from public.restaurants where name = 'Spice Route Kitchen';
  update public.bills set status = 'paid', paid_at = now() - interval '2 hours' where status = 'open';
  update public.dining_tables set status = 'free' where status <> 'free';
  delete from public.orders where created_at > now() - interval '10 minutes';
  select qr_token, id into tok, tid from public.dining_tables where restaurant_id = rid order by sort limit 1;
  select qr_token, id into tok2, tid2 from public.dining_tables where restaurant_id = rid order by sort offset 1 limit 1;
  select rl.menu_item_id, rl.inventory_item_id into item, inv from public.recipe_lines rl join public.menu_items m on m.id = rl.menu_item_id where m.is_available and m.restaurant_id = rid limit 1;
  items := jsonb_build_array(jsonb_build_object('id', item, 'qty', 1));

  -- cancelling the only order
  s0 := (select stock from public.inventory_items where id = inv);
  perform pg_temp.act('anon');
  j := public.guest_place_order(tok, items, null, 'Asha');
  perform pg_temp.chk('guest order works as before, no phone ID (previous website)', j ? 'kot_no', j::text);
  oid := (j->>'order_id')::uuid; bid := (j->>'bill_id')::uuid;
  perform pg_temp.act('waiter');
  update public.orders set status = 'cancelled' where id = oid;
  reset role; s1 := (select stock from public.inventory_items where id = inv);
  perform pg_temp.chk('uncooked food returns to stock', s0 = s1, s0 || ' ' || s1);
  perform pg_temp.chk('only order cancelled: bill closed, no invoice number', (select status = 'cancelled' and invoice_no is null from public.bills where id = bid));
  perform pg_temp.chk('only order cancelled: table free', (select status = 'free' from public.dining_tables where id = tid));
  perform pg_temp.act('anon');
  j := public.guest_bill(tok);
  perform pg_temp.chk('guest still sees the cancelled order', j->'bill' = 'null'::jsonb and j->'orders'->0->>'status' = 'cancelled', j::text);

  -- one of two orders cancelled, then a ready one
  j := public.guest_place_order(tok, items); oid := (j->>'order_id')::uuid; bid := (j->>'bill_id')::uuid;
  j := public.guest_place_order(tok, items); oid2 := (j->>'order_id')::uuid;
  perform pg_temp.act('waiter');
  update public.orders set status = 'cancelled' where id = oid;
  reset role;
  perform pg_temp.chk('one of two orders cancelled: bill stays open', (select status = 'open' and total > 0 from public.bills where id = bid));
  perform pg_temp.act('kitchen'); update public.orders set status = 'ready' where id = oid2;
  perform pg_temp.act('waiter');
  e := pg_temp.err(format('update public.orders set status = ''cancelled'' where id = %L', oid2));
  perform pg_temp.chk('waiter cannot cancel a ready order', e like '%ONLY_MANAGER_CAN_CANCEL%', e);
  reset role; s0 := (select stock from public.inventory_items where id = inv);
  perform pg_temp.act('owner'); update public.orders set status = 'cancelled' where id = oid2;
  reset role; s1 := (select stock from public.inventory_items where id = inv);
  perform pg_temp.chk('owner can cancel a ready order', (select status = 'cancelled' from public.orders where id = oid2));
  perform pg_temp.chk('cooked food does not return to stock', s0 = s1, s0 || ' ' || s1);
  perform pg_temp.chk('that was the last live order: table free', (select status = 'free' from public.dining_tables where id = tid));

  -- no bill until everything is served
  perform pg_temp.act('waiter');
  j := public.staff_place_order(tid2, items, null);
  bid := (j->>'bill_id')::uuid; oid := (j->>'order_id')::uuid;
  e := pg_temp.err(format('select public.staff_settle_bill(%L, ''Cash'')', bid));
  perform pg_temp.chk('bill refused while food is not ready', e like 'TC002%', e);
  update public.orders set status = 'ready' where id = oid;
  e := pg_temp.err(format('select public.staff_settle_bill(%L, ''Cash'')', bid));
  perform pg_temp.chk('bill refused while food is ready but not served', e like 'TC002%', e);
  reset role;
  e := pg_temp.err(format('select public.gateway_bill_for_payment((select value from private.app_config where key = ''gateway_secret''), %L)', tok2));
  perform pg_temp.chk('online payment refused before serving', e like 'TC002%', e);
  perform pg_temp.act('anon');
  e := pg_temp.err(format('select public.guest_demo_pay(%L)', tok2));
  perform pg_temp.chk('demo payment refused before serving', e like 'TC002%', e);
  reset role; perform pg_temp.chk('refused bill took no money or invoice number', not exists (select 1 from public.payments where bill_id = bid) and (select invoice_no is null from public.bills where id = bid));
  perform pg_temp.act('owner');
  e := pg_temp.err(format('select public.staff_settle_bill(%L, ''Complimentary'')', bid));
  perform pg_temp.chk('complimentary refused before serving', e like 'TC002%', e);
  perform pg_temp.act('waiter');
  update public.orders set status = 'served' where id = oid;
  j := public.staff_settle_bill(bid, 'Cash');
  perform pg_temp.chk('bill made once everything is served', j ? 'invoice_no', j::text);

  -- payment already started: keep the bill
  perform pg_temp.act('anon');
  j := public.guest_place_order(tok2, items); oid := (j->>'order_id')::uuid; bid := (j->>'bill_id')::uuid;
  reset role; insert into public.payments(restaurant_id, bill_id, provider, amount, status) values (rid, bid, 'razorpay', 10, 'created');
  perform pg_temp.act('owner'); update public.orders set status = 'cancelled' where id = oid;
  reset role; perform pg_temp.chk('bill kept when an online payment was started', (select status = 'open' from public.bills where id = bid));
end $$;

-- Table lock
do $$
declare tok text; tid uuid; tok2 text; rid uuid; item uuid; items jsonb; j jsonb; e text; bid uuid; oid uuid; x text; n int;
  a text := repeat('a', 32); b text := repeat('b', 32); c text := repeat('c', 32); d text := repeat('d', 32); rb uuid; rc uuid;
begin
  reset role; perform pg_temp.ip('10.0.0.2');
  select id into rid from public.restaurants where name = 'Spice Route Kitchen';
  select qr_token, id into tok, tid from public.dining_tables where restaurant_id = rid order by sort offset 2 limit 1;
  select id into item from public.menu_items where restaurant_id = rid and is_available limit 1;
  items := jsonb_build_array(jsonb_build_object('id', item, 'qty', 1));
  perform pg_temp.act('anon');
  j := public.guest_bill(tok, b); perform pg_temp.chk('empty table: anyone may order', j->>'access' = 'open', j::text);
  perform pg_temp.chk('join on an empty table is not needed', public.guest_join(tok, b, 'Ravi') = 'open');
  j := public.guest_place_order(tok, items, null, 'Asha', a); bid := (j->>'bill_id')::uuid;
  j := public.guest_bill(tok, a);
  perform pg_temp.chk('first phone is on the table and sees the bill', j->>'access' = 'allowed' and j->'bill'->>'id' = bid::text, j::text);
  perform pg_temp.chk('phone IDs are never returned', j::text not like '%' || a || '%');
  foreach x in array array[b, null] loop
    j := public.guest_bill(tok, x);
    perform pg_temp.chk('other phone sees no bill, orders or names: ' || coalesce('known id', 'no id'), j->>'access' = 'none' and j->'bill' = 'null'::jsonb and j->'orders' = '[]'::jsonb and j->'phones' = '[]'::jsonb, j::text);
    e := pg_temp.err(format('select public.guest_place_order(%L, %L, null, null, %L)', tok, items, x));
    perform pg_temp.chk('other phone cannot order', e like 'TC003%', e);
    e := pg_temp.err(format('select public.guest_request(%L, ''bill'', %L)', tok, x));
    perform pg_temp.chk('other phone cannot call staff to the table', e like 'TC003%', e);
    e := pg_temp.err(format('select public.guest_demo_pay(%L, ''demo'', %L)', tok, x));
    perform pg_temp.chk('other phone cannot pay', e like 'TC003%', e);
    e := pg_temp.err(format('select public.gateway_bill_for_payment((select ''s''), %L, %L)', tok, x));
    perform pg_temp.chk('other phone cannot start online payment', e like 'TC003%', e);
  end loop;
  e := pg_temp.err(format('select public.gateway_bill_for_payment(''s'', %L, %L)', tok, a));
  perform pg_temp.chk('first phone passes the payment lock check', e like 'TC002%', e);
  e := pg_temp.err(format('select public.guest_bill(%L, ''abc'')', tok)); perform pg_temp.chk('bad phone ID refused', e like '22023%', e);

  -- join
  e := pg_temp.err(format('select public.guest_join(%L, %L, ''  '')', tok, b)); perform pg_temp.chk('join needs a name', e like '22023%', e);
  perform pg_temp.chk('friend asks to join', public.guest_join(tok, b, 'Ravi') = 'pending');
  perform pg_temp.chk('asking twice makes one request', public.guest_join(tok, b, 'Ravi') = 'pending');
  perform public.guest_join(tok, c, 'Prankster');
  j := public.guest_bill(tok, b); perform pg_temp.chk('pending phone still sees nothing', j->>'access' = 'pending' and j->'bill' = 'null'::jsonb and j->'phones' = '[]'::jsonb, j::text);
  j := public.guest_bill(tok, a);
  perform pg_temp.chk('first phone sees both requests', (select count(*) = 2 from jsonb_array_elements(j->'phones') p where p->>'status' = 'pending'), j::text);
  select (p->>'id')::uuid into rb from jsonb_array_elements(j->'phones') p where p->>'name' = 'Ravi';
  select (p->>'id')::uuid into rc from jsonb_array_elements(j->'phones') p where p->>'name' = 'Prankster';
  e := pg_temp.err(format('select public.guest_answer_join(%L, %L, %L, true)', tok, c, rc)); perform pg_temp.chk('a phone cannot allow itself', e like 'TC003%', e);
  e := pg_temp.err(format('select public.guest_answer_join(%L, null, %L, true)', tok, rc)); perform pg_temp.chk('no-ID caller cannot allow', e like 'TC003%', e);
  perform public.guest_answer_join(tok, a, rb, true); perform public.guest_answer_join(tok, a, rc, false);
  j := public.guest_place_order(tok, items, null, 'Ravi', b); perform pg_temp.chk('allowed friend orders on the same bill', j->>'bill_id' = bid::text, j::text);
  e := pg_temp.err(format('select public.guest_place_order(%L, %L, null, null, %L)', tok, items, c)); perform pg_temp.chk('denied phone cannot order', e like 'TC003%', e);
  perform pg_temp.chk('denied phone cannot ask again', public.guest_join(tok, c, 'Again') = 'denied');
  perform public.guest_answer_join(tok, b, rb, false); perform public.guest_answer_join(tok, b, (select (p->>'id')::uuid from jsonb_array_elements(public.guest_bill(tok, b)->'phones') p where p->>'name' = 'Asha'), false);
  perform pg_temp.chk('an allowed phone cannot be removed by a guest', public.guest_bill(tok, a)->>'access' = 'allowed');
  -- first guest lost the ID: friend lets the new phone in
  perform public.guest_join(tok, d, 'Asha new');
  perform public.guest_answer_join(tok, b, (select (p->>'id')::uuid from jsonb_array_elements(public.guest_bill(tok, b)->'phones') p where p->>'name' = 'Asha new'), true);
  perform pg_temp.chk('friend can let the first guest back in', public.guest_bill(tok, d)->>'access' = 'allowed');
  e := pg_temp.err('select * from private.bill_guests'); perform pg_temp.chk('guests cannot read the list table', e like '42501%', e);
  e := pg_temp.err(format('select public.staff_release_table(%L)', tid)); perform pg_temp.chk('guests cannot release a table', e like '42501%', e);

  -- staff
  perform pg_temp.act('waiter');
  j := public.staff_table_guests(); perform pg_temp.chk('staff see the names on the table', j->(tid::text) @> '[{"name":"Asha","status":"allowed"}]' and j::text not like '%' || a || '%', j::text);
  update public.orders set status = 'served' where bill_id = bid;
  perform pg_temp.act('kitchen'); e := pg_temp.err(format('select public.staff_release_table(%L)', tid)); perform pg_temp.chk('kitchen cannot release a table', e like '%FORBIDDEN%', e);
  perform pg_temp.act('waiter'); j := public.staff_settle_bill(bid, 'Cash');
  perform pg_temp.act('anon');
  perform pg_temp.chk('paid: own phone sees the receipt', public.guest_bill(tok, a)->'bill'->>'status' = 'paid');
  j := public.guest_bill(tok, c); perform pg_temp.chk('paid: other phone sees no receipt, table open again', j->'bill' = 'null'::jsonb and j->>'access' = 'open', j::text);
  reset role; delete from public.orders where bill_id = bid; perform pg_temp.act('anon');
  j := public.guest_place_order(tok, items, null, 'Next', c); perform pg_temp.chk('next guest takes the table', public.guest_bill(tok, c)->>'access' = 'allowed');
  j := public.guest_bill(tok, a); perform pg_temp.chk('previous guest keeps only the receipt', j->>'access' = 'none' and j->'bill'->>'id' = bid::text, j::text);

  -- release
  perform pg_temp.act('waiter'); perform public.staff_release_table(tid);
  perform pg_temp.act('anon'); perform pg_temp.chk('released table is open', public.guest_bill(tok, d)->>'access' = 'open');
  perform public.guest_place_order(tok, items, null, 'Dev', d);
  perform pg_temp.chk('next phone to order takes the released table', public.guest_bill(tok, d)->>'access' = 'allowed' and public.guest_bill(tok, c)->>'access' = 'none');
  perform public.guest_demo_release(tok); perform pg_temp.chk('demo release works on the demo', public.guest_bill(tok, c)->>'access' = 'open');
  reset role; update public.restaurants set demo_mode = false where id = rid; perform pg_temp.act('anon');
  e := pg_temp.err(format('select public.guest_demo_release(%L)', tok)); perform pg_temp.chk('demo release refused at real restaurants', e like '%FORBIDDEN%', e);
  -- cancelling a prank order clears the lock
  reset role; delete from public.orders where table_id = tid; delete from public.bills where table_id = tid; update public.dining_tables set status = 'free' where id = tid;
  perform pg_temp.act('anon'); j := public.guest_place_order(tok, items, null, 'Prank', c); oid := (j->>'order_id')::uuid;
  perform pg_temp.act('waiter'); update public.orders set status = 'cancelled' where id = oid;
  perform pg_temp.act('anon'); perform pg_temp.chk('cancelling the only order unlocks the table', public.guest_bill(tok, a)->>'access' = 'open');
  j := public.guest_bill(tok, a); perform pg_temp.chk('other phones do not see the cancelled order', j->'orders' = '[]'::jsonb, j::text);
  -- staff-opened table: first phone to order takes it
  perform pg_temp.act('waiter'); perform public.staff_place_order(tid, items, null);
  perform pg_temp.act('anon'); perform public.guest_place_order(tok, items, null, 'Asha', a);
  perform pg_temp.chk('table opened by staff: first phone to order takes it', public.guest_bill(tok, a)->>'access' = 'allowed' and public.guest_bill(tok, b)->>'access' = 'none');
end $$;

select n, case when ok then 'pass' else 'FAIL' end result, name, case when not ok then got end got from r order by n;
select count(*) filter (where ok) passed, count(*) filter (where not ok) failed from r;
rollback;
