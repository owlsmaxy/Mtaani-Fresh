# Mtaani Fresh — Online Grocery & Food Shop

A clean, mobile-first online grocery and food ordering platform built incrementally with HTML5, CSS3, and vanilla JavaScript — prepared for Supabase (Auth, PostgreSQL, Storage), GitHub, and online deployment.

## Current Stage: Stage 1 (Local Storefront)

Everything currently runs locally in the browser with no external backend required yet.

### What Works Right Now
- **Modern responsive storefront** using the navy (`#0B1F33`), fresh green (`#16A34A`), soft white (`#F8FAFC`), and light grey (`#E2E8F0`) palette
- **Live open/closed status badge** (`Africa/Nairobi`, Mon–Sat, 6:00 am–8:00 pm)
- **Product categories** (Breakfast, Bakery, Dairy Products, Snacks, Drinks, Groceries, Fresh Produce)
- **Dynamic local catalog** shaped identically to the future Supabase `products` table (Mandazi, Chapati, Fresh milk, Bread, Eggs, and Tea)
- **Real-time product search & category filtering**
- **Shopping cart** with `localStorage` persistence (backward compatible with legacy saved carts), quantity `+`/`-`, remove item, clear cart, item count badge, and WhatsApp order summary in `KSh`
- **Mobile navigation menu** and accessible controls

## Project Structure

```text
.
├── index.html              # Storefront markup
├── style.css               # Design system & responsive styles
├── script.js               # Storefront logic (catalog, search, filter, cart, WhatsApp)
├── js/
│   └── config.example.js   # Template for future Supabase public config
├── .gitignore              # Keeps .env, local configs, and OS files out of Git
└── README.md               # Project docs and roadmap
```

## Running Locally in VS Code

1. Open this folder in **VS Code**.
2. Install the **Live Server** extension (by Ritwick Dey) if you don't already have it.
3. Right-click `index.html` and choose **Open with Live Server**.
   - Alternatively, you can double-click `index.html` to open it directly in your browser.

## How to add products with options

### Set up the database (once)

In the Supabase dashboard, open **SQL Editor** and run these files in order:

1. `supabase/schema_options.sql` — creates option groups/options and installs the server-side `create_order` function that recalculates prices and checks selections and stock.
2. `supabase/save_product_options.sql` — installs the admin-only atomic option-group save function used by the dashboard.
3. `supabase/save_product_csv_import.sql` — optional; installs the atomic save function needed by CSV import. Run it after step 2.

The base schema (`supabase/schema.sql`) must already be installed. Do not run the sample seed file unless you want its sample products. Do not rely on prices sent by a browser: the database calculates order prices from the saved base price and selected option extras.

### Add or edit a product in the admin

1. Open the admin dashboard and sign in with an account listed in `public.admins`.
2. Add a product (or edit an existing one) and set its **base price**. This is the price before option extras.
3. Add one or more option groups, such as **Size** or **Flavour**. Mark a group required if the shopper must choose one.
4. Add the choices to each group. Set each extra price (zero is allowed), optionally set stock, and choose exactly one default per group.
5. Check the displayed combination-price preview, then save. The preview is for staff convenience; the server remains authoritative at checkout.
6. For a product with no choices, leave the option groups empty and save as usual.

### Bulk import/export

Use the admin CSV controls to download the template, export the current catalog, or import a CSV. The template contains two clearly marked example products. Use one row per option; repeat `product_name` for rows belonging to one product. Leave `group` and `option` blank for a product without options. Use the dry-run preview to resolve row errors. If the preview says existing options will be replaced, tick the confirmation before importing. Imports are limited to 500 data rows; pictures are not imported. Exported prices are whole KSh values, and the export is UTF-8 with BOM for Excel compatibility.

Keep a backup before replacing an existing catalog. Importing the same file again updates the matched product instead of adding a duplicate.

## Preparing for Supabase & GitHub (Next Stages)

### Git & Private GitHub Repository
When you are ready to push this project to GitHub:
1. Create a **private** repository on GitHub.
2. Run:
   ```bash
   git init
   git add .
   git commit -m "Stage 1: upgraded storefront UI, search, categories, and cart"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
   git push -u origin main
   ```
3. Never commit `.env` files, `js/config.local.js`, or any `service_role`/secret keys.

### Planned Roadmap
- **Stage 1 (Done):** Local storefront upgrade, branding, categories, search, cart
- **Stage 2:** Supabase SQL schema (`admins`, `categories`, `products`, `orders`, `order_items`), RLS policies, Storage bucket policies, and server-side order pricing RPC
- **Stage 3:** Load live products & categories from Supabase
- **Stage 4:** Protected Admin Login & Dashboard (CRUD, category management, image upload/replace/delete)
- **Stage 5:** Online Checkout page with authoritative database pricing & M-Pesa Daraja-ready status fields
- **Stage 6:** Testing, private GitHub push, and Vercel/Render deployment
