-- Demo data: Spice Route Kitchen (fictional)
do $$
declare
  rid uuid;
  c_start uuid; c_main uuid; c_bread uuid; c_rice uuid; c_south uuid; c_bev uuid; c_dess uuid;
  d int; n int; i int; t uuid; res jsonb; items jsonb; k int;
  menu_ids uuid[];
  owner_id uuid := gen_random_uuid(); kitchen_id uuid := gen_random_uuid(); waiter_id uuid := gen_random_uuid(); cashier_id uuid := gen_random_uuid();
  u record;
begin
  insert into public.restaurants (name, legal_name, address, phone, email, gstin, fssai, service_charge_pct, default_gst_rate, demo_mode, invoice_prefix, bill_footer)
  values ('Spice Route Kitchen', 'Spice Route Hospitality (Demo)', '12, MG Road, Hazratganj, Lucknow, UP 226001', '+91 98765 00000',
    'hello@example.com', '09ABCDE1234F1Z5', '12722999000000', 0, 5, true, 'SRK',
    'Thank you for dining with us! This is a demo bill.')
  returning id into rid;

  insert into public.dining_tables (restaurant_id, label, area, seats, sort)
  select rid, 'T' || g, 'Main Hall', case when g % 3 = 0 then 6 else 4 end, g from generate_series(1, 8) g;
  insert into public.dining_tables (restaurant_id, label, area, seats, sort)
  select rid, 'R' || g, 'Rooftop', 2 + (g % 2) * 2, 10 + g from generate_series(1, 4) g;

  insert into public.categories (restaurant_id, name, sort) values (rid, 'Starters', 1) returning id into c_start;
  insert into public.categories (restaurant_id, name, sort) values (rid, 'Main Course', 2) returning id into c_main;
  insert into public.categories (restaurant_id, name, sort) values (rid, 'Breads', 3) returning id into c_bread;
  insert into public.categories (restaurant_id, name, sort) values (rid, 'Rice & Biryani', 4) returning id into c_rice;
  insert into public.categories (restaurant_id, name, sort) values (rid, 'South Indian', 5) returning id into c_south;
  insert into public.categories (restaurant_id, name, sort) values (rid, 'Beverages', 6) returning id into c_bev;
  insert into public.categories (restaurant_id, name, sort) values (rid, 'Desserts', 7) returning id into c_dess;

  insert into public.menu_items (restaurant_id, category_id, name, description, price, is_veg, is_bestseller, station, prep_minutes, sort) values
   (rid, c_start, 'Paneer Tikka', 'Cottage cheese cubes marinated in spiced yoghurt, char-grilled in tandoor', 280, true, true, 'Tandoor', 15, 1),
   (rid, c_start, 'Hara Bhara Kebab', 'Spinach, peas and potato patties, shallow fried', 220, true, false, 'Kitchen', 12, 2),
   (rid, c_start, 'Chicken Tikka', 'Boneless chicken, smoky tandoori marinade', 320, false, true, 'Tandoor', 18, 3),
   (rid, c_start, 'Veg Manchurian', 'Indo-Chinese vegetable dumplings in tangy sauce', 210, true, false, 'Kitchen', 12, 4),
   (rid, c_start, 'Amritsari Fish Fry', 'Gram flour battered fish with ajwain', 360, false, false, 'Kitchen', 15, 5),
   (rid, c_main, 'Paneer Butter Masala', 'Paneer in rich tomato and butter gravy', 290, true, true, 'Kitchen', 15, 1),
   (rid, c_main, 'Dal Makhani', 'Black lentils slow-cooked overnight with butter and cream', 240, true, true, 'Kitchen', 10, 2),
   (rid, c_main, 'Kadai Paneer', 'Paneer with capsicum and freshly ground kadai masala', 280, true, false, 'Kitchen', 15, 3),
   (rid, c_main, 'Butter Chicken', 'Tandoori chicken simmered in makhani gravy', 360, false, true, 'Kitchen', 18, 4),
   (rid, c_main, 'Mutton Rogan Josh', 'Kashmiri style slow-cooked mutton curry', 420, false, false, 'Kitchen', 20, 5),
   (rid, c_main, 'Mix Veg', 'Seasonal vegetables in onion-tomato masala', 220, true, false, 'Kitchen', 12, 6),
   (rid, c_bread, 'Tandoori Roti', 'Whole wheat bread from the clay oven', 30, true, false, 'Tandoor', 5, 1),
   (rid, c_bread, 'Butter Naan', 'Leavened flour bread brushed with butter', 60, true, true, 'Tandoor', 6, 2),
   (rid, c_bread, 'Garlic Naan', 'Naan topped with garlic and coriander', 80, true, false, 'Tandoor', 6, 3),
   (rid, c_bread, 'Lachha Paratha', 'Layered whole wheat paratha', 70, true, false, 'Tandoor', 6, 4),
   (rid, c_rice, 'Jeera Rice', 'Basmati rice tempered with cumin', 160, true, false, 'Kitchen', 10, 1),
   (rid, c_rice, 'Veg Biryani', 'Dum-cooked basmati with vegetables and saffron', 260, true, false, 'Kitchen', 20, 2),
   (rid, c_rice, 'Lucknowi Chicken Biryani', 'Awadhi dum biryani with tender chicken', 340, false, true, 'Kitchen', 20, 3),
   (rid, c_south, 'Masala Dosa', 'Crisp rice crepe with spiced potato, sambar and chutney', 160, true, true, 'Kitchen', 10, 1),
   (rid, c_south, 'Idli Sambar (2 pcs)', 'Steamed rice cakes with sambar and chutney', 110, true, false, 'Kitchen', 8, 2),
   (rid, c_bev, 'Masala Chai', 'Kadak tea brewed with ginger and cardamom', 40, true, true, 'Beverages', 5, 1),
   (rid, c_bev, 'Cold Coffee', 'Blended coffee with milk and ice cream', 140, true, false, 'Beverages', 5, 2),
   (rid, c_bev, 'Sweet Lassi', 'Thick Punjabi yoghurt drink', 90, true, false, 'Beverages', 4, 3),
   (rid, c_bev, 'Fresh Lime Soda', 'Sweet or salted', 80, true, false, 'Beverages', 3, 4),
   (rid, c_bev, 'Mineral Water (1L)', 'Packaged drinking water', 30, true, false, 'Beverages', 1, 5),
   (rid, c_dess, 'Gulab Jamun (2 pcs)', 'Warm milk dumplings in sugar syrup', 90, true, true, 'Kitchen', 3, 1),
   (rid, c_dess, 'Rasmalai (2 pcs)', 'Soft chhena discs in saffron milk', 120, true, false, 'Kitchen', 3, 2),
   (rid, c_dess, 'Kulfi Falooda', 'Malai kulfi with falooda and rose syrup', 150, true, false, 'Kitchen', 4, 3);

  -- Demo staff accounts (password: Demo@1234)
  for u in select * from (values (owner_id, 'owner@example.com', 'Aarav Mehta', 'owner'),
                                 (kitchen_id, 'kitchen@example.com', 'Chef Ramesh', 'kitchen'),
                                 (waiter_id, 'waiter@example.com', 'Sunil (Captain)', 'waiter'),
                                 (cashier_id, 'cashier@example.com', 'Priya (Cashier)', 'cashier')) v(id, email, name, role) loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('Demo@1234', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('name', u.name), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now());
    insert into public.staff (user_id, restaurant_id, name, role) values (u.id, rid, u.name, u.role);
  end loop;

  -- 14 days of sales history
  select array_agg(id) into menu_ids from public.menu_items where restaurant_id = rid;
  for d in reverse 14..1 loop
    n := 8 + floor(random() * 10)::int;
    for i in 1..n loop
      select id into t from public.dining_tables where restaurant_id = rid order by random() limit 1;
      select jsonb_agg(jsonb_build_object('id', menu_ids[1 + floor(random() * array_length(menu_ids, 1))::int], 'qty', 1 + floor(random() * 3)::int))
        into items from generate_series(1, 2 + floor(random() * 4)::int);
      res := private.place_order_core(t, items, null, null, 'qr');
      update public.orders set status = 'served' where id = (res->>'order_id')::uuid;
      perform private.settle_bill_core((res->>'bill_id')::uuid,
        (array['UPI','UPI','UPI','Cash','Card','Razorpay'])[1 + floor(random() * 6)::int], null);
      k := 12 + floor(random() * 11)::int;
      update public.bills set opened_at = (date_trunc('day', now() at time zone 'Asia/Kolkata') - make_interval(days => d) + make_interval(hours => k, mins => i * 3)) at time zone 'Asia/Kolkata',
        paid_at = (date_trunc('day', now() at time zone 'Asia/Kolkata') - make_interval(days => d) + make_interval(hours => k, mins => i * 3 + 45)) at time zone 'Asia/Kolkata'
        where id = (res->>'bill_id')::uuid;
      update public.orders set created_at = (select opened_at from public.bills where id = (res->>'bill_id')::uuid)
        where bill_id = (res->>'bill_id')::uuid;
    end loop;
  end loop;
  update private.counters set value = 0 where restaurant_id = rid and key like 'kot:%';
  update public.dining_tables set status = 'free' where restaurant_id = rid;

  -- Inventory and recipes (added after history so stock starts fresh)
  insert into public.inventory_items (restaurant_id, name, unit, stock, reorder_level, cost_per_unit) values
    (rid, 'Paneer', 'kg', 12, 3, 340), (rid, 'Chicken (boneless)', 'kg', 15, 4, 280), (rid, 'Mutton', 'kg', 6, 2, 720),
    (rid, 'Fish (Basa)', 'kg', 4, 1.5, 300), (rid, 'Basmati Rice', 'kg', 25, 8, 110), (rid, 'Wheat Atta', 'kg', 20, 5, 42),
    (rid, 'Maida', 'kg', 15, 5, 40), (rid, 'Butter', 'kg', 5, 1.5, 520), (rid, 'Milk', 'L', 20, 6, 60),
    (rid, 'Fresh Cream', 'L', 4, 1, 220), (rid, 'Black Urad Dal', 'kg', 8, 2, 140), (rid, 'Dosa Batter', 'kg', 10, 3, 60),
    (rid, 'Potato', 'kg', 20, 5, 30), (rid, 'Tea Leaves', 'kg', 2, 0.5, 450), (rid, 'Coffee Powder', 'kg', 1, 0.3, 900),
    (rid, 'Curd', 'kg', 8, 2, 80), (rid, 'Mineral Water 1L', 'pcs', 48, 12, 14), (rid, 'Gulab Jamun', 'pcs', 60, 20, 12),
    (rid, 'Rasmalai', 'pcs', 30, 10, 20), (rid, 'Kulfi', 'pcs', 3, 5, 35), (rid, 'Cooking Oil', 'L', 15, 5, 150);

  insert into public.recipe_lines (restaurant_id, menu_item_id, inventory_item_id, qty)
  select rid, m.id, ii.id, r.qty from (values
    ('Paneer Tikka', 'Paneer', 0.200), ('Paneer Tikka', 'Curd', 0.050),
    ('Paneer Butter Masala', 'Paneer', 0.180), ('Paneer Butter Masala', 'Butter', 0.030), ('Paneer Butter Masala', 'Fresh Cream', 0.030),
    ('Kadai Paneer', 'Paneer', 0.180), ('Chicken Tikka', 'Chicken (boneless)', 0.250), ('Chicken Tikka', 'Curd', 0.050),
    ('Butter Chicken', 'Chicken (boneless)', 0.250), ('Butter Chicken', 'Butter', 0.040), ('Butter Chicken', 'Fresh Cream', 0.040),
    ('Mutton Rogan Josh', 'Mutton', 0.250), ('Amritsari Fish Fry', 'Fish (Basa)', 0.220), ('Amritsari Fish Fry', 'Cooking Oil', 0.050),
    ('Dal Makhani', 'Black Urad Dal', 0.080), ('Dal Makhani', 'Butter', 0.030), ('Dal Makhani', 'Fresh Cream', 0.020),
    ('Tandoori Roti', 'Wheat Atta', 0.060), ('Butter Naan', 'Maida', 0.080), ('Butter Naan', 'Butter', 0.010),
    ('Garlic Naan', 'Maida', 0.080), ('Lachha Paratha', 'Wheat Atta', 0.080), ('Lachha Paratha', 'Butter', 0.015),
    ('Jeera Rice', 'Basmati Rice', 0.120), ('Veg Biryani', 'Basmati Rice', 0.150), ('Lucknowi Chicken Biryani', 'Basmati Rice', 0.150),
    ('Lucknowi Chicken Biryani', 'Chicken (boneless)', 0.180), ('Masala Dosa', 'Dosa Batter', 0.200), ('Masala Dosa', 'Potato', 0.100),
    ('Idli Sambar (2 pcs)', 'Dosa Batter', 0.150), ('Hara Bhara Kebab', 'Potato', 0.100), ('Hara Bhara Kebab', 'Cooking Oil', 0.030),
    ('Masala Chai', 'Tea Leaves', 0.005), ('Masala Chai', 'Milk', 0.100), ('Cold Coffee', 'Coffee Powder', 0.010), ('Cold Coffee', 'Milk', 0.250),
    ('Sweet Lassi', 'Curd', 0.250), ('Mineral Water (1L)', 'Mineral Water 1L', 1), ('Gulab Jamun (2 pcs)', 'Gulab Jamun', 2),
    ('Rasmalai (2 pcs)', 'Rasmalai', 2), ('Kulfi Falooda', 'Kulfi', 1)
  ) r(item, ing, qty)
  join public.menu_items m on m.name = r.item and m.restaurant_id = rid
  join public.inventory_items ii on ii.name = r.ing and ii.restaurant_id = rid;
end $$;
