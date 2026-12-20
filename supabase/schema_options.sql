-- Mtaani Fresh product options: additive, repeat-safe migration.
-- Run only after exporting a backup. Existing products/orders are not deleted.

begin;

create table if not exists public.product_option_groups (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  required boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_options (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.product_option_groups(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  extra_price integer not null default 0 check (extra_price >= 0),
  stock_qty integer check (stock_qty is null or stock_qty >= 0),
  is_default boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists product_option_groups_product_id_idx
  on public.product_option_groups(product_id);
create index if not exists product_options_group_id_idx
  on public.product_options(group_id);

create unique index if not exists product_option_groups_name_unique_idx
  on public.product_option_groups(product_id, lower(name));
create unique index if not exists product_options_name_unique_idx
  on public.product_options(group_id, lower(name));
create unique index if not exists product_options_one_default_per_group_idx
  on public.product_options(group_id) where is_default;

drop trigger if exists trg_product_option_groups_updated_at on public.product_option_groups;
create trigger trg_product_option_groups_updated_at
  before update on public.product_option_groups
  for each row execute function public.set_updated_at();
drop trigger if exists trg_product_options_updated_at on public.product_options;
create trigger trg_product_options_updated_at
  before update on public.product_options
  for each row execute function public.set_updated_at();

alter table public.product_option_groups enable row level security;
alter table public.product_options enable row level security;

drop policy if exists "Public can read groups for available products" on public.product_option_groups;
create policy "Public can read groups for available products"
  on public.product_option_groups for select
  using (
    exists (
      select 1 from public.products p
      where p.id = product_option_groups.product_id
        and (p.available = true or public.is_admin())
    )
  );

drop policy if exists "Admin can insert option groups" on public.product_option_groups;
create policy "Admin can insert option groups" on public.product_option_groups
  for insert to authenticated with check (public.is_admin());
drop policy if exists "Admin can update option groups" on public.product_option_groups;
create policy "Admin can update option groups" on public.product_option_groups
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admin can delete option groups" on public.product_option_groups;
create policy "Admin can delete option groups" on public.product_option_groups
  for delete to authenticated using (public.is_admin());

drop policy if exists "Public can read active options for available products" on public.product_options;
create policy "Public can read active options for available products"
  on public.product_options for select
  using (
    public.is_admin() or (active = true and exists (
      select 1
      from public.product_option_groups g
      join public.products p on p.id = g.product_id
      where g.id = product_options.group_id
        and p.available = true
    ))
  );

drop policy if exists "Admin can insert product options" on public.product_options;
create policy "Admin can insert product options" on public.product_options
  for insert to authenticated with check (public.is_admin());
drop policy if exists "Admin can update product options" on public.product_options;
create policy "Admin can update product options" on public.product_options
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admin can delete product options" on public.product_options;
create policy "Admin can delete product options" on public.product_options
  for delete to authenticated using (public.is_admin());

-- PostgreSQL cannot express “one child row must be marked default” as a
-- normal CHECK. These deferred constraint triggers enforce exactly one at
-- transaction end, allowing the admin save operation to replace a full group
-- in one transaction. Deleting the whole group is allowed.
create or replace function public.ensure_option_group_has_one_default()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_group_id uuid;
  v_default_count integer;
begin
  if tg_table_name = 'product_option_groups' then
    v_group_id := case when tg_op = 'DELETE' then old.id else new.id end;
    if tg_op = 'DELETE' then
      return old;
    end if;
  else
    v_group_id := case when tg_op = 'DELETE' then old.group_id else new.group_id end;
  end if;

  if not exists (select 1 from public.product_option_groups where id = v_group_id) then
    return null;
  end if;

  select count(*) into v_default_count
    from public.product_options
   where group_id = v_group_id and is_default;
  if v_default_count <> 1 then
    raise exception 'Each option group must have exactly one default option.';
  end if;
  return null;
end;
$$;

drop trigger if exists trg_group_requires_default on public.product_option_groups;
create constraint trigger trg_group_requires_default
  after insert or update or delete on public.product_option_groups
  deferrable initially deferred
  for each row execute function public.ensure_option_group_has_one_default();
drop trigger if exists trg_option_group_requires_default on public.product_options;
create constraint trigger trg_option_group_requires_default
  after insert or update or delete on public.product_options
  deferrable initially deferred
  for each row execute function public.ensure_option_group_has_one_default();

-- The browser sends product_id, option_ids and qty only. Prices, option names,
-- stock, delivery fee and order snapshots are derived here in one transaction.
create or replace function public.create_order(
  p_customer_name text,
  p_customer_phone text,
  p_delivery_address text,
  p_items jsonb,
  p_payment_method text default 'Pay on Delivery'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := trim(coalesce(p_customer_name, ''));
  v_phone text := trim(coalesce(p_customer_phone, ''));
  v_address text := trim(coalesce(p_delivery_address, ''));
  v_payment text := case when p_payment_method = 'M-Pesa' then 'M-Pesa' else 'Pay on Delivery' end;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_qty_text text;
  v_product record;
  v_option_id uuid;
  v_option_text text;
  v_option_ids uuid[];
  v_option record;
  v_group record;
  v_chosen_count integer;
  v_selected_count integer;
  v_unit_price numeric(10, 2);
  v_options_snapshot jsonb;
  v_verified_items jsonb := '[]'::jsonb;
  v_subtotal numeric(10, 2) := 0;
  v_delivery_fee numeric(10, 2) := 0;
  v_total numeric(10, 2) := 0;
  v_order public.orders%rowtype;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'Please enter a valid customer name (2-120 characters).';
  end if;
  if char_length(v_phone) < 7 or char_length(v_phone) > 25 then
    raise exception 'Please enter a valid phone number.';
  end if;
  if char_length(v_address) > 300 then
    raise exception 'Delivery address is too long (max 300 characters).';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty.';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'Too many distinct items in one order.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    begin
      if jsonb_typeof(v_item) <> 'object'
        or coalesce(v_item ? 'product_id', false) = false
        or coalesce(v_item ? 'qty', false) = false then
        raise exception 'Invalid item in order.';
      end if;
      v_product_id := (v_item ->> 'product_id')::uuid;
      v_qty_text := v_item ->> 'qty';
      if v_qty_text !~ '^[0-9]+$' then
        raise exception 'Item quantity must be a whole number from 1 to 99.';
      end if;
      if char_length(v_qty_text) > 2 then
        raise exception 'Item quantity must be a whole number from 1 to 99.';
      end if;
      v_qty := v_qty_text::integer;
    exception when others then
      if sqlerrm like 'Item quantity%' then raise; end if;
      raise exception 'Invalid item in order.';
    end;

    if v_qty < 1 or v_qty > 99 then
      raise exception 'Item quantity must be a whole number from 1 to 99.';
    end if;
    select id, name, price, available
      into v_product
      from public.products
     where id = v_product_id
     for update;
    if not found then
      raise exception 'One of the products in your cart no longer exists.';
    end if;
    if not v_product.available then
      raise exception 'Product "%" is currently unavailable.', v_product.name;
    end if;

    v_option_ids := array[]::uuid[];
    if v_item ? 'option_ids' then
      if jsonb_typeof(v_item -> 'option_ids') <> 'array' then
        raise exception 'Invalid options for "%".', v_product.name;
      end if;
      for v_option_text in select value from jsonb_array_elements_text(v_item -> 'option_ids')
      loop
        begin
          v_option_id := v_option_text::uuid;
        exception when others then
          raise exception 'Invalid option selected for "%".', v_product.name;
        end;
        if v_option_id = any(v_option_ids) then
          raise exception 'An option was selected more than once for "%".', v_product.name;
        end if;
        v_option_ids := array_append(v_option_ids, v_option_id);
      end loop;
    end if;

    select count(*) into v_selected_count from unnest(v_option_ids);
    select count(*) into v_chosen_count
      from public.product_options o
      join public.product_option_groups g on g.id = o.group_id
     where o.id = any(v_option_ids) and g.product_id = v_product.id;
    if v_selected_count <> v_chosen_count then
      raise exception 'One of the selected options is invalid for "%".', v_product.name;
    end if;

    for v_group in
      select g.id, g.name, g.required
        from public.product_option_groups g
       where g.product_id = v_product.id
       order by g.sort_order, g.id
    loop
      select count(*) into v_chosen_count
        from public.product_options o
       where o.group_id = v_group.id and o.id = any(v_option_ids);
      if (v_group.required and v_chosen_count <> 1) or (not v_group.required and v_chosen_count > 1) then
        raise exception 'Choose a valid option for the "%" group on "%".', v_group.name, v_product.name;
      end if;
    end loop;

    v_unit_price := v_product.price;
    v_options_snapshot := '[]'::jsonb;
    for v_option in
      select o.id, o.name, o.extra_price, o.stock_qty, g.id as group_id, g.name as group_name
        from public.product_options o
        join public.product_option_groups g on g.id = o.group_id
       where o.id = any(v_option_ids) and g.product_id = v_product.id
       order by g.sort_order, o.sort_order, o.id
       for update of o
    loop
      if not exists (
        select 1 from public.product_options live
        where live.id = v_option.id and live.active
      ) then
        raise exception 'Option "%" is no longer available.', v_option.name;
      end if;
      if v_option.stock_qty is not null and v_option.stock_qty < v_qty then
        raise exception '% % only has % left.', v_option.name, v_option.group_name, v_option.stock_qty;
      end if;
      v_unit_price := v_unit_price + v_option.extra_price;
      v_options_snapshot := v_options_snapshot || jsonb_build_array(
        jsonb_build_object('group', v_option.group_name, 'option', v_option.name)
      );
    end loop;

    update public.product_options o
       set stock_qty = o.stock_qty - v_qty
      from public.product_option_groups g
     where o.group_id = g.id
       and g.product_id = v_product.id
       and o.id = any(v_option_ids)
       and o.stock_qty is not null;

    v_subtotal := v_subtotal + (v_unit_price * v_qty);
    v_verified_items := v_verified_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'name', v_product.name,
        'options', v_options_snapshot,
        'unit_price', v_unit_price,
        'qty', v_qty,
        'line_total', v_unit_price * v_qty
      )
    );
  end loop;

  v_delivery_fee := case when v_address <> '' then 100.00 else 0.00 end;
  v_total := v_subtotal + v_delivery_fee;
  insert into public.orders (
    customer_name, customer_phone, delivery_address, items, subtotal,
    delivery_fee, total, status, payment_method, payment_status
  ) values (
    v_name, v_phone, v_address, v_verified_items, v_subtotal,
    v_delivery_fee, v_total, 'New', v_payment, 'pending'
  ) returning * into v_order;

  return jsonb_build_object(
    'id', v_order.id, 'subtotal', v_order.subtotal,
    'delivery_fee', v_order.delivery_fee, 'total', v_order.total,
    'status', v_order.status, 'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status, 'created_at', v_order.created_at
  );
end;
$$;

revoke all on function public.create_order(text, text, text, jsonb, text) from public;
grant execute on function public.create_order(text, text, text, jsonb, text) to anon, authenticated;

commit;
