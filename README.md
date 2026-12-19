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
