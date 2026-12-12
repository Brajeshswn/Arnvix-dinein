-- 0004: North Indian demo menu with photos, demo lock + nightly reset, super-admin edit/delete

-- 1) Demo restaurant marker
insert into private.app_config(key, value) values ('demo_restaurant_id', '5bdd1866-baa5-4f87-814f-b5fa6458e988')
on conflict (key) do update set value = excluded.value;

create or replace function private.demo_restaurant() returns uuid
language sql stable security definer set search_path = '' as $$
  select nullif(value, '')::uuid from private.app_config where key = 'demo_restaurant_id' $$;

-- 2) North Indian menu with photos (same row ids, so QR links and reports keep working)
update public.categories set name = 'Punjabi Specials' where id = '136c61dc-3a7d-4d22-a19c-2ae09cc96c8e';

with m(id, name, price, veg, img, descr) as (values
 ('ff9344fa-da69-4090-97e4-fcbd2bd98ca8'::uuid, 'Paneer Tikka', 280, true, 'photo-1793093399980-78c115de8377', 'Paneer cubes marinated in hung curd and spices, charred in the tandoor with onion and capsicum'),
 ('8f9b87d9-3b73-485a-bb19-7c81fb9168ed', 'Mix Veg Pakora', 180, true, 'photo-1765360024331-25b63e85272e', 'Crispy gram-flour fritters of onion, potato and spinach, with mint chutney'),
 ('9790aab7-f533-48e3-bffe-ca08b93c1e31', 'Chicken Tikka', 320, false, 'photo-1781332151269-adfdc2a1c3c2', 'Boneless chicken in tandoori masala, cooked on skewers in the clay oven'),
 ('21dc607c-bea7-4ede-83db-3736ed087c06', 'Tandoori Chicken (Half)', 380, false, 'photo-1617692855027-33b14f061079', 'Classic bone-in chicken, yoghurt and Kashmiri chilli marinade, lemon and onion rings'),
 ('082fab9e-2b08-4d1c-a1bf-b501bfb6be08', 'Samosa (2 pcs)', 70, true, 'photo-1601050690597-df0568f70950', 'Flaky pastry stuffed with spiced potato and peas, served with tamarind chutney'),
 ('98e310c5-a955-42e9-81e3-66032475ee49', 'Paneer Butter Masala', 290, true, 'photo-1631452180519-c014fe946bc7', 'Soft paneer in a rich tomato, butter and cashew gravy'),
 ('d0e35bd8-a7f8-4205-a4e8-5a85f6bd3654', 'Kadai Paneer', 280, true, 'photo-1603894584373-5ac82b2ae398', 'Paneer tossed with capsicum and onion in freshly ground kadai masala'),
 ('a71aa6ad-8d91-45f9-a9de-956b579b7c8a', 'Dal Makhani', 240, true, 'photo-1789983665266-f1a6ea13b311', 'Black urad dal slow-cooked overnight with butter and cream'),
 ('a0802c2f-10d8-468f-b46b-fd0400ea2d8c', 'Butter Chicken', 360, false, 'photo-1772730064951-89b427965dbc', 'Tandoori chicken simmered in a velvety tomato-butter makhani gravy'),
 ('89ee5ebb-8839-41e2-8567-cd0d297206bd', 'Mutton Rogan Josh', 420, false, 'photo-1596797038530-2c107229654b', 'Kashmiri-style tender mutton in a fragrant red chilli gravy'),
 ('34f651c3-6bce-424b-a4aa-73415833bcf1', 'Palak Paneer', 270, true, 'photo-1767114915936-745dd372f1d8', 'Paneer in a smooth spinach gravy tempered with garlic'),
 ('b5ea6722-3633-4b5a-b2ef-ae15f65bb182', 'Tandoori Roti', 30, true, 'photo-1565557623262-b51c2513a641', 'Whole-wheat bread from the tandoor'),
 ('c71817fe-0556-45ff-a375-99342b08cc05', 'Butter Naan', 60, true, 'photo-1794336515860-c3584f85ded7', 'Soft leavened bread brushed with butter'),
 ('42448881-ef10-42fd-af0c-54c9386c2bff', 'Garlic Naan', 80, true, 'photo-1756821752957-00bfcadc3748', 'Naan topped with garlic and fresh coriander'),
 ('02442ace-974b-45ea-b0cb-ce5d6e3584ba', 'Aloo Paratha', 90, true, 'photo-1788538397295-41114c76044d', 'Stuffed with spiced potato, served with white butter'),
 ('a7382b52-8283-4b2c-a9dc-1b629131c3a9', 'Jeera Rice', 160, true, 'photo-1789991184293-224a84e41900', 'Basmati rice tempered with cumin and ghee'),
 ('3f8a7220-92ff-425a-81c4-f2693a373a24', 'Veg Dum Biryani', 260, true, 'photo-1589302168068-964664d93dc0', 'Basmati and vegetables layered with saffron and slow-cooked on dum, with raita'),
 ('99747cc9-5329-4b24-8eb1-e644778c48c6', 'Lucknowi Chicken Biryani', 340, false, 'photo-1782541370275-6761522e39d1', 'Awadhi dum biryani with tender chicken and kewra, with raita'),
 ('a839b5da-29cc-45f7-8c73-dd1c6e1e442e', 'Chole Bhature', 190, true, 'photo-1788602564560-9bcbf0f9acb6', 'Spicy Pindi chole with two fluffy bhature, onion and pickle'),
 ('e088e67b-b046-46a4-b631-ab30b9f33107', 'Punjabi Thali', 349, true, 'photo-1788601988466-9f361c34c6cb', 'Dal makhani, paneer of the day, jeera rice, 2 roti, salad and raita'),
 ('346e6b19-a8af-4ed8-a24d-32db5f01cf7e', 'Masala Chai', 40, true, 'photo-1761483281417-778013dc0177', 'Kulhad chai with ginger and cardamom'),
 ('b8588d5f-e348-4fe0-85f5-cab62a9a6e4f', 'Mango Lassi', 110, true, 'photo-1764403713624-44a80917851b', 'Thick Punjabi lassi blended with Alphonso mango'),
 ('91ad8a13-395c-4da3-b235-e240180d9fbe', 'Fresh Lime Soda', 80, true, 'photo-1523677011781-c91d1bbe2f9e', 'Sweet or salted, with a pinch of chaat masala'),
 ('0277e47a-8f04-404b-a78d-0d9cd30e7ac6', 'Gulab Jamun (2 pcs)', 90, true, 'photo-1666190092159-3171cf0fbb12', 'Warm khoya dumplings in rose-cardamom syrup'),
 ('c0504567-dd91-43f7-a831-46209ad669f2', 'Rasmalai (2 pcs)', 120, true, 'photo-1769576918185-f4f57316d78a', 'Chhena discs in chilled saffron milk with pistachio'),
 ('d15152a0-f3b7-4852-8811-bcd7c35fe774', 'Gajar ka Halwa', 130, true, 'photo-1794125342522-c49409ed54c9', 'Slow-cooked carrot, milk and ghee with cashews and raisins')
)
update public.menu_items mi set name = m.name, price = m.price, is_veg = m.veg, description = m.descr, is_available = true,
  image_url = 'https://images.unsplash.com/' || m.img || '?auto=format&fit=crop&w=480&h=480&q=70'
from m where mi.id = m.id;

-- recipes of dishes that changed into a different dish no longer apply
delete from public.recipe_lines where menu_item_id in ('8f9b87d9-3b73-485a-bb19-7c81fb9168ed','21dc607c-bea7-4ede-83db-3736ed087c06',
  '082fab9e-2b08-4d1c-a1bf-b501bfb6be08','34f651c3-6bce-424b-a4aa-73415833bcf1','02442ace-974b-45ea-b0cb-ce5d6e3584ba',
  'a839b5da-29cc-45f7-8c73-dd1c6e1e442e','e088e67b-b046-46a4-b631-ab30b9f33107','b8588d5f-e348-4fe0-85f5-cab62a9a6e4f','d15152a0-f3b7-4852-8811-bcd7c35fe774');

update public.menu_items set is_bestseller = (id in ('a0802c2f-10d8-468f-b46b-fd0400ea2d8c','a71aa6ad-8d91-45f9-a9de-956b579b7c8a',
  'ff9344fa-da69-4090-97e4-fcbd2bd98ca8','a839b5da-29cc-45f7-8c73-dd1c6e1e442e','c71817fe-0556-45ff-a375-99342b08cc05'))
where restaurant_id = '5bdd1866-baa5-4f87-814f-b5fa6458e988';

-- 3) Snapshot of the clean demo, restored by the reset
create table if not exists private.demo_snapshot (name text primary key, data jsonb not null, taken_at timestamptz not null default now());

create or replace function private.take_demo_snapshot() returns void
language plpgsql security definer set search_path = '' as $$
declare rid uuid := private.demo_restaurant();
begin
  insert into private.demo_snapshot(name, data) values
    ('restaurant', (select to_jsonb(r) from public.restaurants r where id = rid)),
    ('categories', coalesce((select jsonb_agg(to_jsonb(x)) from public.categories x where restaurant_id = rid), '[]')),
    ('menu_items', coalesce((select jsonb_agg(to_jsonb(x)) from public.menu_items x where restaurant_id = rid), '[]')),
    ('inventory_items', coalesce((select jsonb_agg(to_jsonb(x)) from public.inventory_items x where restaurant_id = rid), '[]')),
    ('recipe_lines', coalesce((select jsonb_agg(to_jsonb(x)) from public.recipe_lines x where restaurant_id = rid), '[]')),
    ('dining_tables', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('status', 'free')) from public.dining_tables x where restaurant_id = rid), '[]')),
    ('staff', coalesce((select jsonb_agg(to_jsonb(x)) from public.staff x where restaurant_id = rid), '[]'))
  on conflict (name) do update set data = excluded.data, taken_at = now();
end $$;

-- Wipes demo orders/bills and puts menu, tables, settings, staff and passwords back
create or replace function private.reset_demo() returns void
language plpgsql security definer set search_path = '' as $$
declare rid uuid := private.demo_restaurant(); s jsonb;
begin
  if rid is null then return; end if;
  perform set_config('app.demo_reset', 'on', true);
  delete from public.payments where restaurant_id = rid;
  delete from public.order_items where restaurant_id = rid;
  delete from public.orders where restaurant_id = rid;
  delete from public.bills where restaurant_id = rid;
  delete from public.service_requests where restaurant_id = rid;
  delete from public.inventory_txns where restaurant_id = rid;
  delete from public.recipe_lines where restaurant_id = rid;
  delete from public.menu_items where restaurant_id = rid;
  delete from public.categories where restaurant_id = rid;
  delete from public.inventory_items where restaurant_id = rid;
  delete from public.dining_tables where restaurant_id = rid;
  insert into public.categories select * from jsonb_populate_recordset(null::public.categories, (select data from private.demo_snapshot where name = 'categories'));
  insert into public.inventory_items select * from jsonb_populate_recordset(null::public.inventory_items, (select data from private.demo_snapshot where name = 'inventory_items'));
  insert into public.menu_items select * from jsonb_populate_recordset(null::public.menu_items, (select data from private.demo_snapshot where name = 'menu_items'));
  insert into public.recipe_lines select * from jsonb_populate_recordset(null::public.recipe_lines, (select data from private.demo_snapshot where name = 'recipe_lines'));
  insert into public.dining_tables select * from jsonb_populate_recordset(null::public.dining_tables, (select data from private.demo_snapshot where name = 'dining_tables'));
  -- staff rows and roles
  delete from public.staff where restaurant_id = rid and user_id not in (select (x->>'user_id')::uuid from jsonb_array_elements((select data from private.demo_snapshot where name = 'staff')) x);
  insert into public.staff select x.* from jsonb_populate_recordset(null::public.staff, (select data from private.demo_snapshot where name = 'staff')) x
    where exists (select 1 from auth.users u where u.id = x.user_id)
      and not exists (select 1 from public.staff st where st.user_id = x.user_id and st.restaurant_id = x.restaurant_id);
  update public.staff st set role = x.role, name = x.name from jsonb_populate_recordset(null::public.staff, (select data from private.demo_snapshot where name = 'staff')) x
    where st.user_id = x.user_id and st.restaurant_id = rid and (st.role is distinct from x.role or st.name is distinct from x.name);
  -- restaurant settings (name, GST, UPI, toggles)
  s := (select data from private.demo_snapshot where name = 'restaurant');
  update public.restaurants r set (name, legal_name, address, phone, email, gstin, fssai, upi_vpa, upi_payee, service_charge_pct, default_gst_rate,
      auto_accept_orders, auto_print_kot, demo_mode, invoice_prefix, bill_footer, logo_url, brand_color, status, plan_id, trial_ends_at, paid_until, suspended_reason) =
    (select x.name, x.legal_name, x.address, x.phone, x.email, x.gstin, x.fssai, x.upi_vpa, x.upi_payee, x.service_charge_pct, x.default_gst_rate,
      x.auto_accept_orders, x.auto_print_kot, true, x.invoice_prefix, x.bill_footer, x.logo_url, x.brand_color, 'active', x.plan_id,
      now() + interval '3650 days', now() + interval '3650 days', null from jsonb_populate_record(null::public.restaurants, s) x)
  where r.id = rid;
  -- demo passwords back to Demo@1234
  update auth.users set encrypted_password = extensions.crypt('Demo@1234', extensions.gen_salt('bf')), updated_at = now()
  where id in (select user_id from public.staff where restaurant_id = rid)
    and not (encrypted_password = extensions.crypt('Demo@1234', encrypted_password));
end $$;

-- 4) Lock demo logins: nobody can change their email or password from the demo
create or replace function private.guard_demo_users() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('app.demo_reset', true) = 'on' then return new; end if;
  if exists (select 1 from public.staff where user_id = old.id and restaurant_id = private.demo_restaurant()) then
    new.encrypted_password := old.encrypted_password;
    new.email := old.email;
  end if;
  return new;
end $$;
drop trigger if exists demo_users_guard on auth.users;
create trigger demo_users_guard before update of encrypted_password, email on auth.users for each row execute function private.guard_demo_users();

-- demo staff list cannot be changed by visitors (role changes are restored at reset; add/remove blocked now)
create or replace function private.guard_demo_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('app.demo_reset', true) = 'on' or auth.uid() is null then
    if tg_op = 'DELETE' then return old; end if; return new;
  end if;
  if coalesce(new.restaurant_id, old.restaurant_id) = private.demo_restaurant() then raise exception 'DEMO_LOCKED'; end if;
  if tg_op = 'DELETE' then return old; end if; return new;
end $$;
drop trigger if exists staff_demo_guard on public.staff;
create trigger staff_demo_guard before insert or update or delete on public.staff for each row execute function private.guard_demo_staff();

-- 5) Super admin: edit details, delete restaurant
create or replace function public.platform_update_restaurant(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  if p ? 'status' and p->>'status' not in ('trial','active','suspended','cancelled') then raise exception 'BAD_STATUS'; end if;
  if p ? 'plan_id' and not exists (select 1 from public.plans where id = p->>'plan_id') then raise exception 'BAD_PLAN'; end if;
  if p ? 'name' and length(trim(coalesce(p->>'name', ''))) < 2 then raise exception 'NAME_REQUIRED'; end if;
  update public.restaurants set
    status = coalesce(p->>'status', status),
    suspended_reason = case when p ? 'status' then case when p->>'status' in ('suspended','cancelled') then nullif(p->>'reason', '') else null end else suspended_reason end,
    plan_id = coalesce(p->>'plan_id', plan_id),
    billing_cycle = coalesce(p->>'billing_cycle', billing_cycle),
    trial_ends_at = case when p ? 'extend_trial_days' then greatest(coalesce(trial_ends_at, now()), now()) + make_interval(days => (p->>'extend_trial_days')::int) else trial_ends_at end,
    paid_until = case when p ? 'paid_until' then (p->>'paid_until')::timestamptz else paid_until end,
    demo_mode = coalesce((p->>'demo_mode')::boolean, demo_mode),
    name = case when p ? 'name' then trim(p->>'name') else name end,
    legal_name = case when p ? 'legal_name' then nullif(trim(p->>'legal_name'), '') else legal_name end,
    address = case when p ? 'address' then nullif(trim(p->>'address'), '') else address end,
    phone = case when p ? 'phone' then nullif(trim(p->>'phone'), '') else phone end,
    email = case when p ? 'email' then nullif(trim(p->>'email'), '') else email end,
    gstin = case when p ? 'gstin' then nullif(upper(trim(p->>'gstin')), '') else gstin end,
    fssai = case when p ? 'fssai' then nullif(trim(p->>'fssai'), '') else fssai end,
    owner_name = case when p ? 'owner_name' then nullif(trim(p->>'owner_name'), '') else owner_name end,
    owner_phone = case when p ? 'owner_phone' then nullif(trim(p->>'owner_phone'), '') else owner_phone end,
    city = case when p ? 'city' then nullif(trim(p->>'city'), '') else city end,
    state = case when p ? 'state' then nullif(trim(p->>'state'), '') else state end
  where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

create or replace function public.platform_delete_restaurant(p_id uuid, p_confirm text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.restaurants; users uuid[]; n_orders int;
begin
  perform private.require_platform_admin();
  select * into r from public.restaurants where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_id = private.demo_restaurant() then raise exception 'CANNOT_DELETE_DEMO'; end if;
  if coalesce(trim(p_confirm), '') <> r.name then raise exception 'CONFIRM_NAME_MISMATCH'; end if;
  if exists (select 1 from public.subscription_invoices where restaurant_id = p_id and status = 'paid') then
    raise exception 'HAS_PAID_INVOICES';
  end if;
  select count(*) into n_orders from public.orders where restaurant_id = p_id;
  -- logins that belong only to this restaurant
  select array_agg(s.user_id) into users from public.staff s where s.restaurant_id = p_id
    and not exists (select 1 from public.staff o where o.user_id = s.user_id and o.restaurant_id <> p_id)
    and not exists (select 1 from public.platform_admins a where a.user_id = s.user_id);
  perform set_config('app.demo_reset', 'on', true);
  delete from public.restaurants where id = p_id;
  if users is not null then delete from auth.users where id = any(users); end if;
  return jsonb_build_object('deleted', r.name, 'logins_removed', coalesce(array_length(users, 1), 0), 'orders_removed', n_orders);
end $$;

revoke all on function public.platform_delete_restaurant(uuid, text) from public, anon;
grant execute on function public.platform_delete_restaurant(uuid, text) to authenticated;
revoke all on function private.demo_restaurant(), private.take_demo_snapshot(), private.reset_demo(), private.guard_demo_users(), private.guard_demo_staff() from public, anon, authenticated;

-- 6) Take the clean snapshot now (menu above, tables free) and reset once
update public.dining_tables set status = 'free' where restaurant_id = '5bdd1866-baa5-4f87-814f-b5fa6458e988';
select private.take_demo_snapshot();
