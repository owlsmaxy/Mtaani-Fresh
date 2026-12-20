# Product options database setup

This is the database part of the product-options update. It adds option groups
and options without removing or rewriting existing products or orders. The
existing `products.price` remains the base price. Option extra prices are whole
KSh values, and nullable option stock means “unlimited”. The current
`products.stock_quantity` remains unchanged for compatibility; it is not used
as option stock.

## Before you run SQL

1. Open your Supabase project.
2. Export/download a database backup first. Keep the backup somewhere safe.
3. In the dashboard, open **SQL Editor** and choose **New query**.
4. Open `supabase/schema_options.sql` in VS Code, copy the complete file, paste
   it into the SQL Editor, and press **Run**.
5. Confirm the query succeeds. It is repeat-safe, so rerunning it will not
   delete products or orders.

Do not paste any passwords, API keys, or service-role keys into this file or
into browser code. This SQL relies on the existing `public.is_admin()` helper
from `supabase/schema.sql`.

## Optional sample products

Only if you want invented test products, run `supabase/seed_sample_options.sql`
as a second query after the schema migration. It creates products prefixed
`SAMPLE —` for Delmonte Juice, Maize Flour, and Eggs. The prices are test data.
It does not touch an existing product with a different name and it does not
create a Mandazi sample; your existing no-options products cover that path.
Do not run this optional file if you do not want sample products in the shop.

## What the migration adds

- `product_option_groups`: a product’s named groups such as Size or Flavour.
- `product_options`: each choice, extra price, optional stock, active state,
  default state, and display order.
- Cascading foreign keys so deleting a product removes its groups and options.
- Foreign-key indexes, case-insensitive unique names, and a unique index that
  prevents two defaults in one group. Deferred database checks require exactly
  one default at the end of a transaction. The admin must save a group and its
  options together in one transaction (the admin phase will handle this).
- RLS: shoppers can read groups for published products and active options;
  admins can read/manage all option rows.
- A replacement `public.create_order` RPC. It accepts each item as
  `{ "product_id": "…", "option_ids": ["…"], "qty": 2 }`. The old shape
  `{ "product_id": "…", "qty": 2 }` still works for products without option
  groups. The RPC ignores browser-supplied prices, checks group membership,
  required/optional selection, active status, quantity, and tracked stock,
  computes the delivery fee, decrements tracked option stock, and stores
  readable option-name snapshots in `orders.items`.

Existing orders remain unchanged. Their saved totals and item JSON are not
recalculated when a product or option is later edited.

## After running this phase

No storefront or admin UI change is included yet. The new RPC expects the
option-aware item payload described above, while the current storefront still
sends the old product-and-quantity payload. That remains compatible for
products without options; option products become orderable in the later shop
phase. The migration was prepared locally only: it has **not** been run against
your Supabase project, because I do not have access to it.
