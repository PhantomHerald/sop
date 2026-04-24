/*
  # Manager Scope Isolation

  Enforces strict data isolation per manager account.
  - Every cashier is assigned to one manager.
  - Every business record is scoped by manager_id.
  - RLS policies restrict reads/writes to current manager scope.
*/

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

UPDATE profiles
SET manager_id = id
WHERE role = 'manager'
  AND manager_id IS DISTINCT FROM id;

UPDATE profiles c
SET manager_id = c.created_by
WHERE c.role = 'cashier'
  AND c.manager_id IS NULL
  AND c.created_by IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM profiles m
    WHERE m.id = c.created_by
      AND m.role = 'manager'
      AND m.is_active = true
  );

UPDATE profiles
SET is_active = false
WHERE role = 'cashier'
  AND manager_id IS NULL;

CREATE OR REPLACE FUNCTION public.current_manager_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    CASE
      WHEN role = 'manager' THEN id
      ELSE manager_id
    END
  FROM profiles
  WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.manager_approve_override(manager_email text, manager_pin text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM profiles
    WHERE id = public.current_manager_id()
      AND role = 'manager'
      AND is_active = true
      AND lower(email) = lower(manager_email)
      AND override_pin_hash IS NOT NULL
      AND override_pin_hash = extensions.crypt(manager_pin, override_pin_hash)
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_count integer;
  assigned_role app_role := 'cashier';
  assigned_manager_id uuid := NULL;
  assigned_is_active boolean := false;
BEGIN
  SELECT COUNT(*) INTO manager_count FROM profiles WHERE role = 'manager';

  IF manager_count = 0 THEN
    assigned_role := 'manager';
    assigned_manager_id := NEW.id;
    assigned_is_active := true;
  END IF;

  INSERT INTO profiles (id, email, full_name, role, manager_id, is_active)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    assigned_role,
    assigned_manager_id,
    assigned_is_active
  )
  ON CONFLICT (id)
  DO UPDATE SET
    email = EXCLUDED.email,
    full_name = CASE
      WHEN COALESCE(EXCLUDED.full_name, '') = '' THEN profiles.full_name
      ELSE EXCLUDED.full_name
    END,
    updated_at = now();

  RETURN NEW;
END;
$$;

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE sales_items
  ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE inventory_adjustments
  ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

WITH default_manager AS (
  SELECT id FROM profiles WHERE role = 'manager' ORDER BY created_at, id LIMIT 1
)
UPDATE categories
SET manager_id = (SELECT id FROM default_manager)
WHERE manager_id IS NULL;

WITH default_manager AS (
  SELECT id FROM profiles WHERE role = 'manager' ORDER BY created_at, id LIMIT 1
)
UPDATE products
SET manager_id = (SELECT id FROM default_manager)
WHERE manager_id IS NULL;

WITH default_manager AS (
  SELECT id FROM profiles WHERE role = 'manager' ORDER BY created_at, id LIMIT 1
)
UPDATE customers
SET manager_id = (SELECT id FROM default_manager)
WHERE manager_id IS NULL;

UPDATE sales s
SET manager_id = p.manager_id
FROM profiles p
WHERE s.manager_id IS NULL
  AND s.cashier_id = p.id
  AND p.manager_id IS NOT NULL;

WITH default_manager AS (
  SELECT id FROM profiles WHERE role = 'manager' ORDER BY created_at, id LIMIT 1
)
UPDATE sales
SET manager_id = (SELECT id FROM default_manager)
WHERE manager_id IS NULL;

UPDATE sales_items si
SET manager_id = s.manager_id
FROM sales s
WHERE si.manager_id IS NULL
  AND si.sale_id = s.id
  AND s.manager_id IS NOT NULL;

WITH default_manager AS (
  SELECT id FROM profiles WHERE role = 'manager' ORDER BY created_at, id LIMIT 1
)
UPDATE sales_items
SET manager_id = (SELECT id FROM default_manager)
WHERE manager_id IS NULL;

UPDATE payments p
SET manager_id = s.manager_id
FROM sales s
WHERE p.manager_id IS NULL
  AND p.sale_id = s.id
  AND s.manager_id IS NOT NULL;

WITH default_manager AS (
  SELECT id FROM profiles WHERE role = 'manager' ORDER BY created_at, id LIMIT 1
)
UPDATE payments
SET manager_id = (SELECT id FROM default_manager)
WHERE manager_id IS NULL;

UPDATE inventory_adjustments ia
SET manager_id = p.manager_id
FROM profiles p
WHERE ia.manager_id IS NULL
  AND ia.adjusted_by = p.id
  AND p.manager_id IS NOT NULL;

WITH default_manager AS (
  SELECT id FROM profiles WHERE role = 'manager' ORDER BY created_at, id LIMIT 1
)
UPDATE inventory_adjustments
SET manager_id = (SELECT id FROM default_manager)
WHERE manager_id IS NULL;

ALTER TABLE categories ALTER COLUMN manager_id SET DEFAULT public.current_manager_id();
ALTER TABLE products ALTER COLUMN manager_id SET DEFAULT public.current_manager_id();
ALTER TABLE customers ALTER COLUMN manager_id SET DEFAULT public.current_manager_id();
ALTER TABLE sales ALTER COLUMN manager_id SET DEFAULT public.current_manager_id();
ALTER TABLE sales_items ALTER COLUMN manager_id SET DEFAULT public.current_manager_id();
ALTER TABLE payments ALTER COLUMN manager_id SET DEFAULT public.current_manager_id();
ALTER TABLE inventory_adjustments ALTER COLUMN manager_id SET DEFAULT public.current_manager_id();

ALTER TABLE categories ALTER COLUMN manager_id SET NOT NULL;
ALTER TABLE products ALTER COLUMN manager_id SET NOT NULL;
ALTER TABLE customers ALTER COLUMN manager_id SET NOT NULL;
ALTER TABLE sales ALTER COLUMN manager_id SET NOT NULL;
ALTER TABLE sales_items ALTER COLUMN manager_id SET NOT NULL;
ALTER TABLE payments ALTER COLUMN manager_id SET NOT NULL;
ALTER TABLE inventory_adjustments ALTER COLUMN manager_id SET NOT NULL;

DROP POLICY IF EXISTS "Active users can view categories" ON categories;
DROP POLICY IF EXISTS "Managers can manage categories" ON categories;

CREATE POLICY "Scoped users can view categories"
  ON categories FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND manager_id = public.current_manager_id()
  );

CREATE POLICY "Scoped managers can manage categories"
  ON categories FOR ALL
  TO authenticated
  USING (
    public.is_manager()
    AND manager_id = public.current_manager_id()
  )
  WITH CHECK (
    public.is_manager()
    AND manager_id = public.current_manager_id()
  );

DROP POLICY IF EXISTS "Active users can view products" ON products;
DROP POLICY IF EXISTS "Managers can manage products" ON products;

CREATE POLICY "Scoped users can view products"
  ON products FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND manager_id = public.current_manager_id()
  );

CREATE POLICY "Scoped managers can manage products"
  ON products FOR ALL
  TO authenticated
  USING (
    public.is_manager()
    AND manager_id = public.current_manager_id()
  )
  WITH CHECK (
    public.is_manager()
    AND manager_id = public.current_manager_id()
  );

DROP POLICY IF EXISTS "Active users can view customers" ON customers;
DROP POLICY IF EXISTS "Active users can create customers" ON customers;
DROP POLICY IF EXISTS "Active users can update customers" ON customers;
DROP POLICY IF EXISTS "Managers can delete customers" ON customers;

CREATE POLICY "Scoped users can view customers"
  ON customers FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND manager_id = public.current_manager_id()
  );

CREATE POLICY "Scoped users can create customers"
  ON customers FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND manager_id = public.current_manager_id()
  );

CREATE POLICY "Scoped users can update customers"
  ON customers FOR UPDATE
  TO authenticated
  USING (
    public.is_active_user()
    AND manager_id = public.current_manager_id()
  )
  WITH CHECK (
    public.is_active_user()
    AND manager_id = public.current_manager_id()
  );

CREATE POLICY "Scoped managers can delete customers"
  ON customers FOR DELETE
  TO authenticated
  USING (
    public.is_manager()
    AND manager_id = public.current_manager_id()
  );

DROP POLICY IF EXISTS "Active users can view sales" ON sales;
DROP POLICY IF EXISTS "Cashiers can create sales" ON sales;
DROP POLICY IF EXISTS "Cashier own or manager can update sales" ON sales;

CREATE POLICY "Scoped users can view sales"
  ON sales FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND manager_id = public.current_manager_id()
  );

CREATE POLICY "Scoped cashiers can create sales"
  ON sales FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND public.current_user_role() = 'cashier'
    AND cashier_id = auth.uid()
    AND manager_id = public.current_manager_id()
  );

CREATE POLICY "Scoped cashier own or manager can update sales"
  ON sales FOR UPDATE
  TO authenticated
  USING (
    manager_id = public.current_manager_id()
    AND (
      public.is_manager()
      OR (
        public.current_user_role() = 'cashier'
        AND cashier_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    manager_id = public.current_manager_id()
    AND (
      public.is_manager()
      OR (
        public.current_user_role() = 'cashier'
        AND cashier_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Active users can view sales items" ON sales_items;
DROP POLICY IF EXISTS "Cashiers can create sales items" ON sales_items;

CREATE POLICY "Scoped users can view sales items"
  ON sales_items FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND manager_id = public.current_manager_id()
  );

CREATE POLICY "Scoped cashiers can create sales items"
  ON sales_items FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'cashier'
    AND manager_id = public.current_manager_id()
    AND EXISTS (
      SELECT 1
      FROM sales s
      WHERE s.id = sales_items.sale_id
        AND s.manager_id = public.current_manager_id()
    )
  );

DROP POLICY IF EXISTS "Active users can view payments" ON payments;
DROP POLICY IF EXISTS "Cashiers can create payments" ON payments;

CREATE POLICY "Scoped users can view payments"
  ON payments FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND manager_id = public.current_manager_id()
  );

CREATE POLICY "Scoped cashiers can create payments"
  ON payments FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_role() = 'cashier'
    AND manager_id = public.current_manager_id()
    AND EXISTS (
      SELECT 1
      FROM sales s
      WHERE s.id = payments.sale_id
        AND s.manager_id = public.current_manager_id()
    )
  );

DROP POLICY IF EXISTS "Active users can view inventory adjustments" ON inventory_adjustments;
DROP POLICY IF EXISTS "Managers can create inventory adjustments" ON inventory_adjustments;

CREATE POLICY "Scoped users can view inventory adjustments"
  ON inventory_adjustments FOR SELECT
  TO authenticated
  USING (
    public.is_active_user()
    AND manager_id = public.current_manager_id()
  );

CREATE POLICY "Scoped managers can create inventory adjustments"
  ON inventory_adjustments FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_manager()
    AND manager_id = public.current_manager_id()
  );

DROP POLICY IF EXISTS "Managers can view all profiles" ON profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
DROP POLICY IF EXISTS "Managers can insert cashier profiles" ON profiles;
DROP POLICY IF EXISTS "Managers can update cashier profiles" ON profiles;
DROP POLICY IF EXISTS "Managers can delete cashier profiles" ON profiles;

CREATE POLICY "Users can view own profile"
  ON profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid());

CREATE POLICY "Managers can view assigned cashiers"
  ON profiles FOR SELECT
  TO authenticated
  USING (
    public.is_manager()
    AND role = 'cashier'
    AND manager_id = auth.uid()
  );

CREATE POLICY "Managers can insert assigned cashiers"
  ON profiles FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_manager()
    AND role = 'cashier'
    AND manager_id = auth.uid()
  );

CREATE POLICY "Managers can update assigned cashiers"
  ON profiles FOR UPDATE
  TO authenticated
  USING (
    public.is_manager()
    AND role = 'cashier'
    AND manager_id = auth.uid()
  )
  WITH CHECK (
    public.is_manager()
    AND role = 'cashier'
    AND manager_id = auth.uid()
  );

CREATE POLICY "Managers can delete assigned cashiers"
  ON profiles FOR DELETE
  TO authenticated
  USING (
    public.is_manager()
    AND role = 'cashier'
    AND manager_id = auth.uid()
  );
