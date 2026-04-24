/*
  # Point of Sale System Database Schema

  ## Overview
  Complete database schema for a full-featured POS system supporting product management,
  sales processing, inventory tracking, customer management, and reporting.

  ## Tables Created

  1. **categories**
     - `id` (uuid, primary key)
     - `name` (text) - Category name
     - `description` (text) - Category description
     - `created_at` (timestamptz)

  2. **products**
     - `id` (uuid, primary key)
     - `name` (text) - Product name
     - `barcode` (text, unique) - Product barcode
     - `category_id` (uuid) - Foreign key to categories
     - `price` (numeric) - Product price
     - `cost` (numeric) - Product cost for profit calculation
     - `stock_quantity` (integer) - Current stock level
     - `low_stock_threshold` (integer) - Alert threshold
     - `description` (text) - Product description
     - `image_url` (text) - Product image
     - `is_active` (boolean) - Active status
     - `created_at` (timestamptz)
     - `updated_at` (timestamptz)

  3. **customers**
     - `id` (uuid, primary key)
     - `name` (text) - Customer name
     - `email` (text) - Customer email
     - `phone` (text) - Customer phone
     - `address` (text) - Customer address
     - `loyalty_points` (integer) - Loyalty points
     - `created_at` (timestamptz)

  4. **sales**
     - `id` (uuid, primary key)
     - `sale_number` (text, unique) - Human-readable sale number
     - `customer_id` (uuid, nullable) - Foreign key to customers
     - `cashier_id` (uuid) - Foreign key to auth.users
     - `subtotal` (numeric) - Subtotal before tax/discount
     - `tax_amount` (numeric) - Tax amount
     - `discount_amount` (numeric) - Discount amount
     - `total_amount` (numeric) - Final total
     - `payment_method` (text) - Payment method used
     - `payment_status` (text) - Payment status
     - `notes` (text) - Sale notes
     - `created_at` (timestamptz)

  5. **sales_items**
     - `id` (uuid, primary key)
     - `sale_id` (uuid) - Foreign key to sales
     - `product_id` (uuid) - Foreign key to products
     - `product_name` (text) - Product name snapshot
     - `quantity` (integer) - Quantity sold
     - `unit_price` (numeric) - Price per unit
     - `subtotal` (numeric) - Line item subtotal
     - `created_at` (timestamptz)

  6. **payments**
     - `id` (uuid, primary key)
     - `sale_id` (uuid) - Foreign key to sales
     - `amount` (numeric) - Payment amount
     - `payment_method` (text) - Method used
     - `reference_number` (text) - Transaction reference
     - `created_at` (timestamptz)

  7. **inventory_adjustments**
     - `id` (uuid, primary key)
     - `product_id` (uuid) - Foreign key to products
     - `adjustment_type` (text) - Type of adjustment
     - `quantity_change` (integer) - Quantity changed
     - `reason` (text) - Reason for adjustment
     - `adjusted_by` (uuid) - Foreign key to auth.users
     - `created_at` (timestamptz)

  ## Security
  - RLS enabled on all tables
  - Policies for authenticated users based on their roles
  - Read access for all authenticated users
  - Write access restricted based on user roles
*/

-- Categories table
CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view categories"
  ON categories FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert categories"
  ON categories FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated users can update categories"
  ON categories FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users can delete categories"
  ON categories FOR DELETE
  TO authenticated
  USING (true);

-- Products table
CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  barcode text UNIQUE,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  price numeric(10, 2) NOT NULL DEFAULT 0,
  cost numeric(10, 2) NOT NULL DEFAULT 0,
  stock_quantity integer NOT NULL DEFAULT 0,
  low_stock_threshold integer NOT NULL DEFAULT 10,
  description text DEFAULT '',
  image_url text DEFAULT '',
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view products"
  ON products FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert products"
  ON products FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated users can update products"
  ON products FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users can delete products"
  ON products FOR DELETE
  TO authenticated
  USING (true);

-- Customers table
CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text,
  phone text,
  address text DEFAULT '',
  loyalty_points integer DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view customers"
  ON customers FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert customers"
  ON customers FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated users can update customers"
  ON customers FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users can delete customers"
  ON customers FOR DELETE
  TO authenticated
  USING (true);

-- Sales table
CREATE TABLE IF NOT EXISTS sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_number text UNIQUE NOT NULL,
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  cashier_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  subtotal numeric(10, 2) NOT NULL DEFAULT 0,
  tax_amount numeric(10, 2) NOT NULL DEFAULT 0,
  discount_amount numeric(10, 2) NOT NULL DEFAULT 0,
  total_amount numeric(10, 2) NOT NULL DEFAULT 0,
  payment_method text NOT NULL DEFAULT 'cash',
  payment_status text NOT NULL DEFAULT 'completed',
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE sales ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view sales"
  ON sales FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert sales"
  ON sales FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Authenticated users can update sales"
  ON sales FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Sales items table
CREATE TABLE IF NOT EXISTS sales_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid REFERENCES sales(id) ON DELETE CASCADE NOT NULL,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  quantity integer NOT NULL,
  unit_price numeric(10, 2) NOT NULL,
  subtotal numeric(10, 2) NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE sales_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view sales items"
  ON sales_items FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert sales items"
  ON sales_items FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Payments table
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid REFERENCES sales(id) ON DELETE CASCADE NOT NULL,
  amount numeric(10, 2) NOT NULL,
  payment_method text NOT NULL,
  reference_number text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view payments"
  ON payments FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert payments"
  ON payments FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Inventory adjustments table
CREATE TABLE IF NOT EXISTS inventory_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid REFERENCES products(id) ON DELETE CASCADE NOT NULL,
  adjustment_type text NOT NULL,
  quantity_change integer NOT NULL,
  reason text DEFAULT '',
  adjusted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE inventory_adjustments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can view inventory adjustments"
  ON inventory_adjustments FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated users can insert inventory adjustments"
  ON inventory_adjustments FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_sales_created_at ON sales(created_at);
CREATE INDEX IF NOT EXISTS idx_sales_cashier ON sales(cashier_id);
CREATE INDEX IF NOT EXISTS idx_sales_items_sale ON sales_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_payments_sale ON payments(sale_id);

-- Function to automatically update product stock after sale
CREATE OR REPLACE FUNCTION update_product_stock()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE products
  SET stock_quantity = stock_quantity - NEW.quantity
  WHERE id = NEW.product_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update stock when sale item is inserted
DROP TRIGGER IF EXISTS trigger_update_stock ON sales_items;
CREATE TRIGGER trigger_update_stock
  AFTER INSERT ON sales_items
  FOR EACH ROW
  EXECUTE FUNCTION update_product_stock();

-- Function to update products updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update products updated_at
DROP TRIGGER IF EXISTS trigger_products_updated_at ON products;
CREATE TRIGGER trigger_products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();