-- Allows the new categories to be saved. Run once in the Supabase SQL Editor.
alter table public.products drop constraint if exists products_category_check;

alter table public.products add constraint products_category_check check (
  category in (
    'Breakfast',
    'Bakery',
    'Dairy Products',
    'Snacks',
    'Drinks',
    'Groceries',
    'Fresh Produce',
    'Cereals',
    'Legumes',
    'Cosmetics',
    'Cooking Essentials',
    'Canned Foods'
  )
);
