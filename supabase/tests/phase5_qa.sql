-- Phase 5 security/abuse QA. Run in Supabase SQL Editor after schema.sql,
-- schema_options.sql, save_product_options.sql and save_product_csv_import.sql.
-- Requires at least one row in public.admins. ALL writes roll back at the end.
begin;

-- Impersonate an existing admin for the RLS-protected saver calls.
select set_config('request.jwt.claim.sub', (select user_id::text from public.admins order by created_at limit 1), true);
select set_config('request.jwt.claims', jsonb_build_object('sub',(select user_id from public.admins order by created_at limit 1),'role','authenticated')::text, true);
set local role authenticated;

do $$
declare
  v_admin uuid;
  v_product uuid;
  v_other uuid;
  v_optional uuid;
  v_default uuid;
  v_large uuid;
  v_other_option uuid;
  v_optional_a uuid;
  v_optional_b uuid;
  v_result jsonb;
  v_repeated uuid;
  v_count integer;
  v_sqlstate text;
  v_message text;
  v_payload jsonb;
begin
  select user_id into v_admin from public.admins order by created_at limit 1;
  if v_admin is null then
    raise exception 'Phase 5 QA needs at least one admin row in public.admins.';
  end if;
  if auth.uid() is distinct from v_admin then raise exception 'Could not set authenticated admin claims for Phase 5 QA.'; end if;

  -- Two required option groups + finite stock, another product for foreign IDs,
  -- and an optional group for zero/one/multiple-selection boundary checks.
  v_product := public.save_product_with_options(
    jsonb_build_object('product_name','QA phase5 ' || txid_current(),'category','Groceries','base_price',100),
    '[{"name":"Size","required":true,"options":[{"name":"Standard","extra_price":10,"stock_qty":10,"is_default":true},{"name":"Large","extra_price":50,"stock_qty":10,"is_default":false}]}]'::jsonb);
  perform public.save_product_option_groups(v_product,
    '[{"name":"Size","required":true,"options":[{"name":"Standard","extra_price":10,"stock_qty":10,"is_default":true},{"name":"Large","extra_price":50,"stock_qty":10,"is_default":false}]}]'::jsonb);
  v_other := public.save_product_with_options(
    jsonb_build_object('product_name','QA other ' || txid_current(),'category','Groceries','base_price',20),
    '[{"name":"Pack","required":true,"options":[{"name":"Single","extra_price":0,"is_default":true}]}]'::jsonb);
  v_optional := public.save_product_with_options(
    jsonb_build_object('product_name','QA optional ' || txid_current(),'category','Groceries','base_price',5),
    '[{"name":"Gift wrap","required":false,"options":[{"name":"No wrap","extra_price":0,"is_default":true},{"name":"Wrap","extra_price":2,"is_default":false}]}]'::jsonb);
  select o.id into v_default from public.product_options o join public.product_option_groups g on g.id=o.group_id where g.product_id=v_product and o.name='Standard';
  select o.id into v_large from public.product_options o join public.product_option_groups g on g.id=o.group_id where g.product_id=v_product and o.name='Large';
  select o.id into v_other_option from public.product_options o join public.product_option_groups g on g.id=o.group_id where g.product_id=v_other;
  select o.id into v_optional_a from public.product_options o join public.product_option_groups g on g.id=o.group_id where g.product_id=v_optional and o.name='No wrap';
  select o.id into v_optional_b from public.product_options o join public.product_option_groups g on g.id=o.group_id where g.product_id=v_optional and o.name='Wrap';

  -- Same case-insensitive trimmed name updates one row, not a duplicate.
  v_repeated := public.save_product_with_options(
    jsonb_build_object('product_name','  ' || upper((select name from public.products where id=v_product)) || '  ','category','Groceries','base_price',100),
    '[{"name":"Size","required":true,"options":[{"name":"Standard","extra_price":10,"stock_qty":10,"is_default":true},{"name":"Large","extra_price":50,"stock_qty":10,"is_default":false}]}]'::jsonb);
  if v_repeated <> v_product then raise exception 'Name matching failed to update the existing product.'; end if;
  select count(*) into v_count from public.products where lower(trim(name))=lower(trim((select name from public.products where id=v_product)));
  if v_count <> 1 then raise exception 'Repeated import created a duplicate product.'; end if;

  -- Invalid save must preserve the complete old product/options. Deferred
  -- default constraint is forced inside a subtransaction for this assertion.
  begin
    perform public.save_product_with_options(jsonb_build_object('id',v_product,'product_name',(select name from public.products where id=v_product),'category','Groceries','base_price',999),
      '[{"name":"Broken","required":true,"options":[{"name":"No default","extra_price":0,"is_default":false}]}]'::jsonb);
    set constraints all immediate;
    raise exception 'QA_EXPECTED_SAVE_FAILURE_NOT_RAISED';
  exception when others then
    get stacked diagnostics v_message = message_text;
    if v_message = 'QA_EXPECTED_SAVE_FAILURE_NOT_RAISED' then raise; end if;
  end;
  select price into v_count from public.products where id=v_product;
  if v_count <> 100 or not exists(select 1 from public.product_option_groups g join public.product_options o on o.group_id=g.id where g.product_id=v_product and g.name='Size' and o.name='Standard' and o.is_default) then
    raise exception 'Invalid option save was not atomic; product price/options changed.';
  end if;
  begin
    perform public.save_product_option_groups(v_product,'[{"name":"Bad","required":true,"options":[{"name":"Same","extra_price":0,"is_default":true},{"name":" same ","extra_price":0,"is_default":false}]}]'::jsonb);
    raise exception 'QA_EXPECTED_DUPLICATE_FAILURE_NOT_RAISED';
  exception when others then if sqlerrm='QA_EXPECTED_DUPLICATE_FAILURE_NOT_RAISED' then raise; end if; end;
  if not exists(select 1 from public.product_option_groups g where g.product_id=v_product and g.name='Size') then raise exception 'Duplicate option save was not rolled back.'; end if;
  begin
    perform public.save_product_option_groups(v_product,'[{"name":"Bad","required":true,"options":[{"name":"Negative","extra_price":-1,"is_default":true}]}]'::jsonb);
    raise exception 'QA_EXPECTED_NEGATIVE_PRICE_FAILURE_NOT_RAISED';
  exception when others then if sqlerrm='QA_EXPECTED_NEGATIVE_PRICE_FAILURE_NOT_RAISED' then raise; end if; end;
  begin
    perform public.save_product_option_groups(v_product,'[{"name":"Bad","required":true,"options":[{"name":"Negative stock","extra_price":0,"stock_qty":-1,"is_default":true}]}]'::jsonb);
    raise exception 'QA_EXPECTED_NEGATIVE_STOCK_FAILURE_NOT_RAISED';
  exception when others then if sqlerrm='QA_EXPECTED_NEGATIVE_STOCK_FAILURE_NOT_RAISED' then raise; end if; end;
  begin
    perform public.save_product_option_groups(v_product,'[{"name":"Bad","required":true,"options":[{"name":"Default one","extra_price":0,"is_default":true},{"name":"Default two","extra_price":0,"is_default":true}]}]'::jsonb);
    set constraints all immediate;
    raise exception 'QA_EXPECTED_MULTIPLE_DEFAULT_FAILURE_NOT_RAISED';
  exception when others then if sqlerrm='QA_EXPECTED_MULTIPLE_DEFAULT_FAILURE_NOT_RAISED' then raise; end if; end;
  begin
    perform public.save_product_with_options(jsonb_build_object('product_name','Invalid base QA','category','Groceries','base_price',-1),'[]'::jsonb);
    raise exception 'QA_EXPECTED_NEGATIVE_BASE_FAILURE_NOT_RAISED';
  exception when others then if sqlerrm='QA_EXPECTED_NEGATIVE_BASE_FAILURE_NOT_RAISED' then raise; end if; end;

  -- Spoofed prices are ignored: 2 x (100 base + 10 extra) = 220.
  v_payload := jsonb_build_array(jsonb_build_object('product_id',v_product,'option_ids',jsonb_build_array(v_default),'qty',2,'price',0,'unit_price',0,'line_total',0,'extra_price',0));
  v_result := public.create_order('QA Customer','0712345678','',v_payload,'Pay on Delivery');
  if (v_result->>'subtotal')::numeric <> 220 or (v_result->>'total')::numeric <> 220 then raise exception 'Client price tampering changed the server-calculated order price: %',v_result; end if;
  if (select stock_qty from public.product_options where id=v_default) <> 8 then raise exception 'Selected option stock was not decremented correctly.'; end if;

  -- Empty cart, unknown product, malformed quantity, out-of-range quantity,
  -- missing required selection, duplicate IDs, foreign option, multiple in a
  -- required group, and insufficient stock must all be rejected.
  begin perform public.create_order('QA Customer','0712345678','', '[]'::jsonb); raise exception 'QA_EXPECTED_EMPTY_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_EMPTY_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',gen_random_uuid(),'option_ids','[]'::jsonb,'qty',1))); raise exception 'QA_EXPECTED_UNKNOWN_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_UNKNOWN_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id','not-a-uuid','option_ids','[]'::jsonb,'qty',1))); raise exception 'QA_EXPECTED_BAD_ID_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_BAD_ID_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_product,'option_ids',jsonb_build_array(v_default),'qty','1.5'))); raise exception 'QA_EXPECTED_QTY_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_QTY_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_product,'option_ids',jsonb_build_array(v_default),'qty',100))); raise exception 'QA_EXPECTED_QTY_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_QTY_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_product,'option_ids','[]'::jsonb,'qty',1))); raise exception 'QA_EXPECTED_REQUIRED_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_REQUIRED_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_product,'option_ids',jsonb_build_array(v_default,v_default),'qty',1))); raise exception 'QA_EXPECTED_DUP_ID_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_DUP_ID_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_product,'option_ids',jsonb_build_array(v_other_option),'qty',1))); raise exception 'QA_EXPECTED_FOREIGN_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_FOREIGN_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_product,'option_ids',jsonb_build_array(v_default,v_large),'qty',1))); raise exception 'QA_EXPECTED_MULTIPLE_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_MULTIPLE_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_product,'option_ids',jsonb_build_array(v_default),'qty',99))); raise exception 'QA_EXPECTED_STOCK_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_STOCK_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_product,'option_ids',jsonb_build_array(gen_random_uuid()),'qty',1))); raise exception 'QA_EXPECTED_UNKNOWN_OPTION_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_UNKNOWN_OPTION_FAILURE_NOT_RAISED' then raise; end if; end;

  -- Optional groups permit no choice or one choice, but never two.
  perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_optional,'option_ids','[]'::jsonb,'qty',1)));
  perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_optional,'option_ids',jsonb_build_array(v_optional_b),'qty',1)));
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_optional,'option_ids',jsonb_build_array(v_optional_a,v_optional_b),'qty',1))); raise exception 'QA_EXPECTED_OPTIONAL_MULTI_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_OPTIONAL_MULTI_FAILURE_NOT_RAISED' then raise; end if; end;

  -- Inactive options and unavailable products cannot be ordered.
  update public.product_options set active=false where id=v_large;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_product,'option_ids',jsonb_build_array(v_large),'qty',1))); raise exception 'QA_EXPECTED_INACTIVE_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_INACTIVE_FAILURE_NOT_RAISED' then raise; end if; end;
  update public.products set available=false where id=v_other;
  begin perform public.create_order('QA Customer','0712345678','',jsonb_build_array(jsonb_build_object('product_id',v_other,'option_ids',jsonb_build_array(v_other_option),'qty',1))); raise exception 'QA_EXPECTED_UNAVAILABLE_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_UNAVAILABLE_FAILURE_NOT_RAISED' then raise; end if; end;

  -- Save RPCs reject a non-admin JWT.
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  v_other := current_setting('request.jwt.claim.sub')::uuid;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v_other,'role','authenticated')::text,true);
  begin perform public.save_product_option_groups(v_product,'[]'::jsonb); raise exception 'QA_EXPECTED_AUTH_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_AUTH_FAILURE_NOT_RAISED' then raise; end if; end;
  begin perform public.save_product_with_options(jsonb_build_object('product_name','Unauthorized QA','category','Groceries','base_price',1),'[]'::jsonb); raise exception 'QA_EXPECTED_AUTH_FAILURE_NOT_RAISED'; exception when others then if sqlerrm='QA_EXPECTED_AUTH_FAILURE_NOT_RAISED' then raise; end if; end;
  raise notice 'Phase 5 abuse checks passed. Transaction will roll back all fixtures, stock changes and orders.';
end;
$$;

rollback;
