-- ============================================================================
-- Mtaani Fresh — Supabase Database, Security (RLS) & Storage Setup
-- Paste this entire script into: Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- Helper extension for UUID generation
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ADMINS TABLE & AUTHORIZATION HELPER
--    Only users whose auth.users ID is listed here are allowed to manage
--    products, announcements, orders, and product images.
--    Do NOT use editable user_metadata for admin permissions.
-- ----------------------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

-- Helper function used by every RLS and Storage policy below
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select exists (
    select 1
    from public.admins
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Admin can verify their own row (no public read or write)
drop policy if exists "Admins can view own admin row" on public.admins;
create policy "Admins can view own admin row"
  on public.admins
  for select
  to authenticated
  using (user_id = auth.uid());

-- Automatically keep updated_at fresh on row updates
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. PRODUCTS TABLE
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 500),
  price numeric(10, 2) not null check (price >= 0),
  category text not null check (
    category in (
      'Breakfast',
      'Bakery',
      'Dairy Products',
      'Snacks',
      'Drinks',
      'Groceries',
      'Fresh Produce',
      'Cereals'
    )
  ),
  image_url text,
  image_path text,
  package_size text not null default '' check (char_length(package_size) <= 60),
  available boolean not null default true,
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  icon text not null default '🛒',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

alter table public.products enable row level security;

-- Public shoppers can READ only available products; admin can read all
drop policy if exists "Public can read available products" on public.products;
create policy "Public can read available products"
  on public.products
  for select
  using (available = true or public.is_admin());

-- Only admin can add, edit, or delete products
drop policy if exists "Admin can insert products" on public.products;
create policy "Admin can insert products"
  on public.products
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admin can update products" on public.products;
create policy "Admin can update products"
  on public.products
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin can delete products" on public.products;
create policy "Admin can delete products"
  on public.products
  for delete
  to authenticated
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- 3. ANNOUNCEMENTS TABLE (editable homepage banner text)
-- ----------------------------------------------------------------------------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  message text not null check (char_length(trim(message)) between 1 and 300),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_announcements_updated_at on public.announcements;
create trigger trg_announcements_updated_at
  before update on public.announcements
  for each row execute function public.set_updated_at();

alter table public.announcements enable row level security;

-- Public shoppers can READ only active announcements; admin can read all
drop policy if exists "Public can read active announcements" on public.announcements;
create policy "Public can read active announcements"
  on public.announcements
  for select
  using (active = true or public.is_admin());

drop policy if exists "Admin can insert announcements" on public.announcements;
create policy "Admin can insert announcements"
  on public.announcements
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admin can update announcements" on public.announcements;
create policy "Admin can update announcements"
  on public.announcements
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin can delete announcements" on public.announcements;
create policy "Admin can delete announcements"
  on public.announcements
  for delete
  to authenticated
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- 4. ORDERS TABLE
--    Public customers CANNOT read orders and CANNOT insert forged prices.
--    They place orders through public.create_order() below, which recalculates
--    every price and total on the server using public.products.
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 120),
  customer_phone text not null check (char_length(trim(customer_phone)) between 7 and 25),
  delivery_address text not null default '' check (char_length(delivery_address) <= 300),
  items jsonb not null check (
    jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0
  ),
  subtotal numeric(10, 2) not null check (subtotal >= 0),
  delivery_fee numeric(10, 2) not null default 0 check (delivery_fee >= 0),
  total numeric(10, 2) not null check (total >= 0),
  status text not null default 'New' check (
    status in ('New', 'Confirmed', 'Delivered', 'Cancelled')
  ),
  payment_method text not null default 'Pay on Delivery' check (
    payment_method in ('Pay on Delivery', 'M-Pesa')
  ),
  -- Ready for future M-Pesa Daraja verification (never auto-mark as verified)
  payment_status text not null default 'pending' check (
    payment_status in ('pending', 'verified', 'failed')
  ),
  mpesa_receipt text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

alter table public.orders enable row level security;

-- Only admin can read, update, or delete orders
drop policy if exists "Admin can read orders" on public.orders;
create policy "Admin can read orders"
  on public.orders
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admin can update orders" on public.orders;
create policy "Admin can update orders"
  on public.orders
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin can delete orders" on public.orders;
create policy "Admin can delete orders"
  on public.orders
  for delete
  to authenticated
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. SECURE SERVER-SIDE ORDER CREATION RPC
--    Trusts ONLY product_id + qty from the browser. Looks up real prices from
--    public.products so no customer can tamper with order totals.
-- ----------------------------------------------------------------------------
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
  v_payment text := case
    when p_payment_method = 'M-Pesa' then 'M-Pesa'
    else 'Pay on Delivery'
  end;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_product record;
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

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    begin
      v_product_id := (v_item ->> 'product_id')::uuid;
      v_qty := (v_item ->> 'qty')::integer;
    exception when others then
      raise exception 'Invalid item in order.';
    end;

    if v_qty is null or v_qty < 1 or v_qty > 100 then
      raise exception 'Item quantity must be between 1 and 100.';
    end if;

    select id, name, price, available
      into v_product
      from public.products
     where id = v_product_id;

    if not found then
      raise exception 'One of the products in your cart no longer exists.';
    end if;

    if not v_product.available then
      raise exception 'Product "%" is currently out of stock.', v_product.name;
    end if;

    v_subtotal := v_subtotal + (v_product.price * v_qty);
    v_verified_items := v_verified_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'name', v_product.name,
        'unit_price', v_product.price,
        'qty', v_qty,
        'line_total', v_product.price * v_qty
      )
    );
  end loop;

  -- Delivery fee: KSh 100 if a delivery address is provided, KSh 0 for pickup
  v_delivery_fee := case when v_address <> '' then 100.00 else 0.00 end;
  v_total := v_subtotal + v_delivery_fee;

  insert into public.orders (
    customer_name,
    customer_phone,
    delivery_address,
    items,
    subtotal,
    delivery_fee,
    total,
    status,
    payment_method,
    payment_status
  )
  values (
    v_name,
    v_phone,
    v_address,
    v_verified_items,
    v_subtotal,
    v_delivery_fee,
    v_total,
    'New',
    v_payment,
    'pending'
  )
  returning * into v_order;

  return jsonb_build_object(
    'id', v_order.id,
    'subtotal', v_order.subtotal,
    'delivery_fee', v_order.delivery_fee,
    'total', v_order.total,
    'status', v_order.status,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'created_at', v_order.created_at
  );
end;
$$;

revoke all on function public.create_order(text, text, text, jsonb, text) from public;
grant execute on function public.create_order(text, text, text, jsonb, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. STORAGE BUCKET & POLICIES (product-images)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  2097152, -- 2 MB max per image
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Anyone can view product photos
drop policy if exists "Public can view product images" on storage.objects;
create policy "Public can view product images"
  on storage.objects
  for select
  using (bucket_id = 'product-images');

-- Only admin can upload new product photos
drop policy if exists "Admin can upload product images" on storage.objects;
create policy "Admin can upload product images"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());

-- Only admin can replace/update product photos
drop policy if exists "Admin can update product images" on storage.objects;
create policy "Admin can update product images"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'product-images' and public.is_admin())
  with check (bucket_id = 'product-images' and public.is_admin());

-- Only admin can delete product photos
drop policy if exists "Admin can delete product images" on storage.objects;
create policy "Admin can delete product images"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

-- ----------------------------------------------------------------------------
-- 7. STARTER SEED DATA (only inserts if tables are empty)
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from public.products) then
    insert into public.products (name, description, price, category, available, stock_quantity, icon)
    values
      ('Mandazi', 'Soft and freshly fried every morning.', 10.00, 'Snacks', true, 80, '🍩'),
      ('Chapati', 'Warm, soft and nicely layered.', 20.00, 'Breakfast', true, 60, '🫓'),
      ('Fresh milk', '500 ml packet, chilled and fresh.', 60.00, 'Dairy Products', true, 35, '🥛'),
      ('Bread', 'Soft white loaf baked daily.', 65.00, 'Bakery', true, 25, '🍞'),
      ('Eggs', 'Farm fresh eggs, sold per egg.', 15.00, 'Breakfast', true, 120, '🥚'),
      ('Tea', 'Spiced chai served hot and fresh.', 20.00, 'Drinks', true, 50, '🍵');
  end if;

  if not exists (select 1 from public.announcements) then
    insert into public.announcements (message, active)
    values ('Fresh morning batch ready! Hot mandazi, chapati & spiced tea from 6:00 am.', true);
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. GRANT YOURSELF ADMIN ACCESS (run AFTER creating your user in Auth!)
--    Replace 'owner@example.com' with the exact email you created under
--    Supabase Dashboard -> Authentication -> Users -> Add user.
-- ----------------------------------------------------------------------------
-- insert into public.admins (user_id, email)
-- select id, email
-- from auth.users
-- where email = 'owner@example.com'
-- on conflict (user_id) do nothing;
