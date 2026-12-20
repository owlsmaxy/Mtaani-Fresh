-- OPTIONAL TEST DATA ONLY. Creates products named “SAMPLE — …”.
-- Do not run in production; it does not alter existing products or orders.
-- Safe to run more than once. All prices and quantities are invented.

begin;

insert into public.products (name, description, price, category, available, stock_quantity, icon)
select sample.name, 'SAMPLE DATA — for product options testing only.', sample.price,
       sample.category, true, 0, '🛒'
from (values
  ('SAMPLE — Delmonte Juice', 100.00::numeric, 'Drinks'),
  ('SAMPLE — Maize Flour (Unga)', 100.00::numeric, 'Groceries'),
  ('SAMPLE — Eggs', 15.00::numeric, 'Breakfast')
) as sample(name, price, category)
where not exists (select 1 from public.products p where p.name = sample.name);

do $$
declare
  v_product_id uuid;
  v_group_id uuid;
begin
  select id into v_product_id from public.products where name = 'SAMPLE — Delmonte Juice' limit 1;
  if not exists (select 1 from public.product_option_groups where product_id = v_product_id) then
    insert into public.product_option_groups (product_id, name, required, sort_order)
    values (v_product_id, 'Size', true, 1), (v_product_id, 'Flavour', true, 2);
  end if;
  select id into v_group_id from public.product_option_groups where product_id = v_product_id and name = 'Size';
  if not exists (select 1 from public.product_options where group_id = v_group_id) then
    insert into public.product_options (group_id, name, extra_price, is_default, sort_order)
    values (v_group_id, '500ml', 0, true, 1), (v_group_id, '1L', 90, false, 2);
  end if;
  select id into v_group_id from public.product_option_groups where product_id = v_product_id and name = 'Flavour';
  if not exists (select 1 from public.product_options where group_id = v_group_id) then
    insert into public.product_options (group_id, name, extra_price, is_default, sort_order)
    values (v_group_id, 'Mango', 0, true, 1), (v_group_id, 'Apple', 0, false, 2), (v_group_id, 'Tropical', 10, false, 3);
  end if;

  select id into v_product_id from public.products where name = 'SAMPLE — Maize Flour (Unga)' limit 1;
  if not exists (select 1 from public.product_option_groups where product_id = v_product_id) then
    insert into public.product_option_groups (product_id, name, required, sort_order)
    values (v_product_id, 'Brand', true, 1), (v_product_id, 'Size', true, 2);
  end if;
  select id into v_group_id from public.product_option_groups where product_id = v_product_id and name = 'Brand';
  if not exists (select 1 from public.product_options where group_id = v_group_id) then
    insert into public.product_options (group_id, name, extra_price, is_default, sort_order)
    values (v_group_id, 'Jogoo', 0, true, 1), (v_group_id, 'Soko', 5, false, 2);
  end if;
  select id into v_group_id from public.product_option_groups where product_id = v_product_id and name = 'Size';
  if not exists (select 1 from public.product_options where group_id = v_group_id) then
    insert into public.product_options (group_id, name, extra_price, is_default, sort_order)
    values (v_group_id, '1kg', 0, true, 1), (v_group_id, '2kg', 75, false, 2);
  end if;

  select id into v_product_id from public.products where name = 'SAMPLE — Eggs' limit 1;
  if not exists (select 1 from public.product_option_groups where product_id = v_product_id) then
    insert into public.product_option_groups (product_id, name, required, sort_order)
    values (v_product_id, 'Pack', true, 1);
  end if;
  select id into v_group_id from public.product_option_groups where product_id = v_product_id and name = 'Pack';
  if not exists (select 1 from public.product_options where group_id = v_group_id) then
    insert into public.product_options (group_id, name, extra_price, is_default, sort_order)
    values (v_group_id, 'Single', 0, true, 1), (v_group_id, 'Half dozen', 65, false, 2), (v_group_id, 'Tray of 30', 405, false, 3);
  end if;
end;
$$;

-- Mandazi intentionally is not seeded here: existing no-options products
-- continue to exercise the legacy one-tap path.
commit;
