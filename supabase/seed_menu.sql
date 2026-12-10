-- ============================================================================
-- Seed: Multiverse Gaming Zone & Cafe menu (from the QR menu)
-- Run this in the Supabase SQL Editor after a data reset.
-- It only adds missing items; existing items are left unchanged.
-- ============================================================================

WITH seed(name, category, price) AS (
  VALUES
    ('Cold Coffee',            'Thick Shakes',  129),
    ('Caramel Thick Shake',    'Thick Shakes',  149),
    ('Hazelnut Thick Shake',   'Thick Shakes',  149),
    ('Cheese Balls',           'Starters',      119),
    ('Mushroom Cheese Rolls',  'Starters',      169),
    ('Paneer Cheese Bites',    'Starters',      150),
    ('Loaded Fries',           'Fries',         129),
    ('Salted Fries',           'Fries',          99),
    ('Peri Peri Fries',        'Fries',         110),
    ('Veg Smash Burger',       'Burgers',       179),
    ('Diet Coke',              'Beverages',      50),
    ('Kurkure',                'Snacks',         10),
    ('Lay''s Chips',           'Snacks',         10),
    ('Cheese Maggi',           'Maggi',          69),
    ('Masala Maggi',           'Maggi',          59),
    ('Hot Chocolate',          'Hot Beverages', 169),
    ('Espresso',               'Hot Beverages',  59),
    ('Coffee',                 'Hot Beverages',  69)
)
INSERT INTO menu_items (name, category, price, stock_qty, is_active)
SELECT s.name, s.category, s.price, 0, true
FROM seed s
WHERE NOT EXISTS (
  SELECT 1
  FROM menu_items m
  WHERE lower(m.name) = lower(s.name)
);
