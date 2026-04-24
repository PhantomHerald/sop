/*
  # Seed Ghanaian Products (GHS)

  Adds practical Ghana market products and baseline pricing in GHS.
  Inserts are idempotent and keyed by barcode.
*/

-- Ensure baseline categories exist
INSERT INTO categories (name, description)
SELECT
  'Beverages',
  'Drinks and water products common in Ghanaian retail stores'
WHERE NOT EXISTS (
  SELECT 1 FROM categories WHERE name = 'Beverages'
);

INSERT INTO categories (name, description)
SELECT
  'Groceries',
  'Packaged food and pantry staples'
WHERE NOT EXISTS (
  SELECT 1 FROM categories WHERE name = 'Groceries'
);

INSERT INTO categories (name, description)
SELECT
  'Personal Care',
  'Daily home and personal care essentials'
WHERE NOT EXISTS (
  SELECT 1 FROM categories WHERE name = 'Personal Care'
);

-- Ghanaian beverages
INSERT INTO products (
  name,
  barcode,
  category_id,
  price,
  cost,
  stock_quantity,
  low_stock_threshold,
  description,
  is_active
)
SELECT
  'Voltic Natural Mineral Water 1.5L',
  'GH-BEV-0001',
  (SELECT id FROM categories WHERE name = 'Beverages' ORDER BY created_at LIMIT 1),
  8.50,
  6.20,
  120,
  20,
  'Popular bottled water in Ghana',
  true
WHERE NOT EXISTS (SELECT 1 FROM products WHERE barcode = 'GH-BEV-0001');

INSERT INTO products (
  name,
  barcode,
  category_id,
  price,
  cost,
  stock_quantity,
  low_stock_threshold,
  description,
  is_active
)
SELECT
  'Bel Aqua Water 750ml',
  'GH-BEV-0002',
  (SELECT id FROM categories WHERE name = 'Beverages' ORDER BY created_at LIMIT 1),
  6.00,
  4.20,
  100,
  20,
  'Affordable bottled water option',
  true
WHERE NOT EXISTS (SELECT 1 FROM products WHERE barcode = 'GH-BEV-0002');

INSERT INTO products (
  name,
  barcode,
  category_id,
  price,
  cost,
  stock_quantity,
  low_stock_threshold,
  description,
  is_active
)
SELECT
  'FanYogo Strawberry Drink 200ml',
  'GH-BEV-0003',
  (SELECT id FROM categories WHERE name = 'Beverages' ORDER BY created_at LIMIT 1),
  7.00,
  5.00,
  80,
  15,
  'Ready-to-drink yogurt beverage by Fan Milk',
  true
WHERE NOT EXISTS (SELECT 1 FROM products WHERE barcode = 'GH-BEV-0003');

INSERT INTO products (
  name,
  barcode,
  category_id,
  price,
  cost,
  stock_quantity,
  low_stock_threshold,
  description,
  is_active
)
SELECT
  'Coca-Cola PET 1.5L',
  'GH-BEV-0004',
  (SELECT id FROM categories WHERE name = 'Beverages' ORDER BY created_at LIMIT 1),
  18.00,
  13.40,
  90,
  15,
  'Common family-size soft drink',
  true
WHERE NOT EXISTS (SELECT 1 FROM products WHERE barcode = 'GH-BEV-0004');

-- Ghanaian grocery staples
INSERT INTO products (
  name,
  barcode,
  category_id,
  price,
  cost,
  stock_quantity,
  low_stock_threshold,
  description,
  is_active
)
SELECT
  'Indomie Chicken Noodles 70g',
  'GH-GRO-0001',
  (SELECT id FROM categories WHERE name = 'Groceries' ORDER BY created_at LIMIT 1),
  9.00,
  6.80,
  150,
  30,
  'Fast-moving instant noodles',
  true
WHERE NOT EXISTS (SELECT 1 FROM products WHERE barcode = 'GH-GRO-0001');

INSERT INTO products (
  name,
  barcode,
  category_id,
  price,
  cost,
  stock_quantity,
  low_stock_threshold,
  description,
  is_active
)
SELECT
  'Tasty Tom Tomato Mix 210g',
  'GH-GRO-0002',
  (SELECT id FROM categories WHERE name = 'Groceries' ORDER BY created_at LIMIT 1),
  10.50,
  8.10,
  90,
  20,
  'Tomato mix for stews and soups',
  true
WHERE NOT EXISTS (SELECT 1 FROM products WHERE barcode = 'GH-GRO-0002');

INSERT INTO products (
  name,
  barcode,
  category_id,
  price,
  cost,
  stock_quantity,
  low_stock_threshold,
  description,
  is_active
)
SELECT
  'Milo Refill Sachet 400g',
  'GH-GRO-0003',
  (SELECT id FROM categories WHERE name = 'Groceries' ORDER BY created_at LIMIT 1),
  46.00,
  38.50,
  70,
  10,
  'Breakfast cocoa beverage staple',
  true
WHERE NOT EXISTS (SELECT 1 FROM products WHERE barcode = 'GH-GRO-0003');

INSERT INTO products (
  name,
  barcode,
  category_id,
  price,
  cost,
  stock_quantity,
  low_stock_threshold,
  description,
  is_active
)
SELECT
  'Ideal Milk Tin 170g',
  'GH-GRO-0004',
  (SELECT id FROM categories WHERE name = 'Groceries' ORDER BY created_at LIMIT 1),
  11.50,
  8.90,
  80,
  15,
  'Evaporated milk for tea and cooking',
  true
WHERE NOT EXISTS (SELECT 1 FROM products WHERE barcode = 'GH-GRO-0004');

-- Personal care
INSERT INTO products (
  name,
  barcode,
  category_id,
  price,
  cost,
  stock_quantity,
  low_stock_threshold,
  description,
  is_active
)
SELECT
  'Key Soap Green Bar',
  'GH-CARE-0001',
  (SELECT id FROM categories WHERE name = 'Personal Care' ORDER BY created_at LIMIT 1),
  16.00,
  12.20,
  60,
  10,
  'Popular Ghanaian household soap',
  true
WHERE NOT EXISTS (SELECT 1 FROM products WHERE barcode = 'GH-CARE-0001');

INSERT INTO products (
  name,
  barcode,
  category_id,
  price,
  cost,
  stock_quantity,
  low_stock_threshold,
  description,
  is_active
)
SELECT
  'Medisoft Antiseptic 750ml',
  'GH-CARE-0002',
  (SELECT id FROM categories WHERE name = 'Personal Care' ORDER BY created_at LIMIT 1),
  24.00,
  18.00,
  45,
  8,
  'General-use antiseptic liquid',
  true
WHERE NOT EXISTS (SELECT 1 FROM products WHERE barcode = 'GH-CARE-0002');
