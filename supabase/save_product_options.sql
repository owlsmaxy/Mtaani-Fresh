-- Atomic admin save for product option groups and options.
-- Run once in Supabase SQL Editor after schema_options.sql.

create or replace function public.save_product_option_groups(
  p_product_id uuid,
  p_groups jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_group jsonb;
  v_option jsonb;
  v_group_id uuid;
  v_sort integer;
  v_option_sort integer;
  v_result jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can update product options.';
  end if;
  if p_groups is null or jsonb_typeof(p_groups) <> 'array' then
    raise exception 'Option groups must be provided as a JSON array.';
  end if;
  if not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'Product not found.';
  end if;

  -- Replace all groups in this single RPC transaction. Deferred constraints
  -- validate each newly inserted group once its default option also exists.
  delete from public.product_option_groups where product_id = p_product_id;
  v_sort := 0;
  for v_group in select value from jsonb_array_elements(p_groups)
  loop
    if nullif(trim(v_group ->> 'name'), '') is null then
      raise exception 'Every option group needs a name.';
    end if;
    if jsonb_typeof(v_group -> 'options') is distinct from 'array' then
      raise exception 'Every option group needs an options array.';
    end if;
    if jsonb_array_length(v_group -> 'options') = 0 then
      raise exception 'Every option group needs at least one option.';
    end if;

    insert into public.product_option_groups (product_id, name, required, sort_order)
    values (p_product_id, trim(v_group ->> 'name'), coalesce((v_group ->> 'required')::boolean, true), v_sort)
    returning id into v_group_id;

    v_option_sort := 0;
    for v_option in select value from jsonb_array_elements(v_group -> 'options')
    loop
      if nullif(trim(v_option ->> 'name'), '') is null then
        raise exception 'Every option needs a name.';
      end if;
      insert into public.product_options (
        group_id, name, extra_price, stock_qty, is_default, sort_order
      ) values (
        v_group_id,
        trim(v_option ->> 'name'),
        coalesce((v_option ->> 'extra_price')::integer, 0),
        case when nullif(v_option ->> 'stock_qty', '') is null then null else (v_option ->> 'stock_qty')::integer end,
        coalesce((v_option ->> 'is_default')::boolean, false),
        v_option_sort
      );
      v_option_sort := v_option_sort + 1;
    end loop;
    v_result := v_result || jsonb_build_array(
      jsonb_build_object('name', trim(v_group ->> 'name'), 'options', jsonb_array_length(v_group -> 'options'))
    );
    v_sort := v_sort + 1;
  end loop;

  return v_result;
end;
$$;

revoke all on function public.save_product_option_groups(uuid, jsonb) from public;
revoke all on function public.save_product_option_groups(uuid, jsonb) from anon;
grant execute on function public.save_product_option_groups(uuid, jsonb) to authenticated;

-- Ensure PostgREST discovers this RPC immediately after the SQL is run.
notify pgrst, 'reload schema';
