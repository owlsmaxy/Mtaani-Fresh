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
  one default at the end of a transaction. The admin saves groups and options
  together in one transaction using the helper RPC described below.
- RLS: shoppers can read groups for published products and active options;
  admins can read/manage all option rows.
- A replacement `public.create_order` RPC. It accepts each item as
  `{ "product_id": "…", "option_ids": ["…"], "qty": 2 }`. The old shape
  `{ "product_id": "…", "qty": 2 }` still works for products without option
  groups. The RPC ignores browser-supplied prices, checks group membership,
  required/optional selection, active status, quantity, and tracked stock,
  computes the delivery fee, decrements tracked option stock, and stores
  readable option-name snapshots in `orders.items`.

## Admin options editor database helper

After `schema_options.sql`, run `supabase/save_product_options.sql` once in
Supabase SQL Editor. The admin uses this authenticated, admin-checked RPC to
save a product's groups and options in one transaction. That is required
because the database checks each group's default option at transaction end.
The function runs as the caller and relies on the existing option-table RLS
policies.

## Admin CSV import

Run `supabase/save_product_csv_import.sql` after `save_product_options.sql`.
The CSV admin calls one RPC per product; that RPC creates or updates the
product and calls the existing `save_product_option_groups` function in the
same transaction. It matches by ID when supplied, or by trimmed,
case-insensitive product name otherwise. The import interface accepts at most
500 data rows, previews all rows before saving, and requires an explicit
confirmation when existing option rows will be replaced. CSV does not import
photos.

CSV columns are `product_name,category,base_price,group,option,extra_price,
stock_qty,is_default`, with optional `id`. Products without options have one
row with `group` and `option` blank. Each option uses one row.

Existing orders remain unchanged. Their saved totals and item JSON are not
recalculated when a product or option is later edited.

## Phase status

`schema_options.sql` provides the option tables and server-verified order
function. `save_product_options.sql` provides the admin's atomic save RPC.
Run these files in Supabase SQL Editor in the order above before using the
live options editor.


Never run SQL against the Supabase database without asking me first. Only rollback-only tests are allowed. Never run anything that inserts, updates or deletes permanent data.