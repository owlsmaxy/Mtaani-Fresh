-- Compatibility proof for the old storefront payload and public catalog reads.
-- Run after schema.sql and schema_options.sql in Supabase SQL Editor.
-- All fixtures and orders are rolled back at the end.
begin;

select set_config('qa.old_cart_product_id', '', true);
select set_config('qa.options_product_id', '', true);

do $$
declare
  v_legacy_product uuid;
  v_options_product uuid;
  v_group uuid;
  v_default uuid;
  v_result jsonb;
begin
  insert into public.products (name, description, price, category, available, stock_quantity, icon)
  values ('QA old cart no-options ' || txid_current(), 'Rollback-only compatibility fixture', 123, 'Groceries', true, 0, 'QA')
  returning id into v_legacy_product;

  -- This is the exact old deployed script.js item shape: only product_id and
  -- qty. There is deliberately no option_ids and no client price field.
  v_result := public.create_order(
    'QA Legacy Buyer', '0712345678', '',
    jsonb_build_array(jsonb_build_object('product_id', v_legacy_product, 'qty', 2)),
    'Pay on Delivery'
  );
  if (v_result ->> 'subtotal')::numeric <> 246
     or (v_result ->> 'delivery_fee')::numeric <> 0
     or (v_result ->> 'total')::numeric <> 246 then
    raise exception 'Old cart compatibility failed: unexpected server result %', v_result;
  end if;

  -- Prices are also ignored if a stale/modified client adds them.
  v_result := public.create_order(
    'QA Legacy Buyer', '0712345678', '',
    jsonb_build_array(jsonb_build_object(
      'product_id', v_legacy_product, 'qty', 1,
      'price', 0, 'unit_price', 0, 'line_total', 0, 'extra_price', 0
    )),
    'Pay on Delivery'
  );
  if (v_result ->> 'subtotal')::numeric <> 123 or (v_result ->> 'total')::numeric <> 123 then
    raise exception 'Client price fields were not ignored: unexpected server result %', v_result;
  end if;
  raise notice 'Old cart payload passed: subtotal and total 246 for 2 x KSh 123; supplied zero-price fields ignored (KSh 123 for quantity 1).';

  -- Separate available product with options, for checking the new public RLS
  -- policies used by the current product + option loader.
  insert into public.products (name, description, price, category, available, stock_quantity, icon)
  values ('QA public option read ' || txid_current(), 'Rollback-only compatibility fixture', 50, 'Groceries', true, 0, 'QA')
  returning id into v_options_product;

  insert into public.product_option_groups (product_id, name, required, sort_order)
  values (v_options_product, 'Size', true, 0)
  returning id into v_group;
  insert into public.product_options (group_id, name, extra_price, is_default, active, sort_order)
  values (v_group, 'Regular', 0, true, true, 0)
  returning id into v_default;

  perform set_config('qa.old_cart_product_id', v_legacy_product::text, true);
  perform set_config('qa.options_product_id', v_options_product::text, true);
end;
$$;

-- Public role check: first query mirrors the old loader's products columns.
-- A row count of 1 proves an available product remains readable. The second
-- query checks that the new RLS policies expose the active option rows too.
set local role anon;
do $$
begin
  if not exists (
    select 1 from public.products
     where id = current_setting('qa.old_cart_product_id')::uuid
       and available = true
  ) then
    raise exception 'Old product loader cannot read an available product as anon.';
  end if;
  if not exists (
    select 1
      from public.product_option_groups g
      join public.product_options o on o.group_id = g.id
     where g.product_id = current_setting('qa.options_product_id')::uuid
       and o.active = true
  ) then
    raise exception 'Public RLS cannot read active options for an available product.';
  end if;
end;
$$;

select id, name, description, price, category, image_url, image_path,
       package_size, available, stock_quantity, icon
  from public.products
 where id = current_setting('qa.old_cart_product_id')::uuid;

select g.product_id, g.name as group_name, o.id as option_id,
       o.name as option_name, o.extra_price, o.is_default, o.sort_order
  from public.product_option_groups g
  join public.product_options o on o.group_id = g.id
 where g.product_id = current_setting('qa.options_product_id')::uuid
   and o.active;

reset role;
rollback;
