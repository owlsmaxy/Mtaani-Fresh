-- One-product CSV import transaction. Requires save_product_options.sql first.
-- Product upsert and option replacement both roll back if any step fails.

create or replace function public.save_product_with_options(
  p_product jsonb,
  p_groups jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_product_id uuid;
  v_name text := trim(coalesce(p_product ->> 'product_name', ''));
  v_category text := trim(coalesce(p_product ->> 'category', ''));
  v_price integer;
  v_icon text := coalesce(p_product ->> 'icon', '🛒');
  v_matches integer;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can import products.';
  end if;
  if v_name = '' or char_length(v_name) > 120 then
    raise exception 'Product name is required and must be at most 120 characters.';
  end if;
  if v_category = '' then
    raise exception 'Product category is required.';
  end if;
  begin
    v_price := (p_product ->> 'base_price')::integer;
  exception when others then
    raise exception 'Base price must be a whole number of 0 or more.';
  end;
  if v_price < 0 then
    raise exception 'Base price must be a whole number of 0 or more.';
  end if;

  -- Serialize name-based imports, so importing the same file twice cannot
  -- race into inserting duplicate product rows.
  perform pg_advisory_xact_lock(hashtextextended(lower(v_name), 0));
  v_id := nullif(p_product ->> 'id', '')::uuid;
  if v_id is not null then
    select id into v_product_id
      from public.products
     where id = v_id
     for update;
    if not found then
      raise exception 'Product id was not found.';
    end if;
  else
    select count(*) into v_matches
      from public.products
     where lower(trim(name)) = lower(v_name);
    if v_matches > 1 then
      raise exception 'More than one product has this name; export the catalog and include its id.';
    elsif v_matches = 1 then
      select id into v_product_id
        from public.products
       where lower(trim(name)) = lower(v_name)
       order by id
       limit 1
       for update;
    end if;
  end if;

  if v_product_id is null then
    insert into public.products (name, category, price, icon)
    values (v_name, v_category, v_price, v_icon)
    returning id into v_product_id;
  else
    update public.products
       set name = v_name,
           category = v_category,
           price = v_price,
           icon = v_icon
     where id = v_product_id;
  end if;

  -- This is the existing Phase 3 option saver. Called inside this RPC's
  -- transaction, so product and option changes commit or roll back together.
  perform public.save_product_option_groups(v_product_id, p_groups);
  return v_product_id;
end;
$$;

revoke all on function public.save_product_with_options(jsonb, jsonb) from public;
revoke all on function public.save_product_with_options(jsonb, jsonb) from anon;
grant execute on function public.save_product_with_options(jsonb, jsonb) to authenticated;
