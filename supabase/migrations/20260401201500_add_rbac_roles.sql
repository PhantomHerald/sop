/*
  # RBAC: Manager and Cashier Roles

  Adds role-based access control with separation of duties:
  - Manager: back-office administration, analytics, inventory control, cashier management
  - Cashier: transactional POS operations

  Also introduces manager override PIN validation for high-risk cashier actions.
*/

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type WHERE typname = 'app_role'
  ) THEN
    CREATE TYPE app_role AS ENUM ('manager', 'cashier');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text DEFAULT '',
  role app_role NOT NULL DEFAULT 'cashier',
  shift_assignment text DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  override_pin_hash text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_manager()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM profiles
    WHERE id = auth.uid()
      AND role = 'manager'
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM profiles
    WHERE id = auth.uid()
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.set_manager_override_pin(manager_pin text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF manager_pin IS NULL OR length(trim(manager_pin)) < 4 THEN
    RAISE EXCEPTION 'PIN must be at least 4 characters';
  END IF;

  IF NOT public.is_manager() THEN
    RAISE EXCEPTION 'Only managers can set override PIN';
  END IF;

  UPDATE profiles
  SET override_pin_hash = extensions.crypt(manager_pin, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = auth.uid();
END;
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
    WHERE role = 'manager'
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
BEGIN
  SELECT COUNT(*) INTO manager_count FROM profiles WHERE role = 'manager';

  IF manager_count = 0 THEN
    assigned_role := 'manager';
  END IF;

  INSERT INTO profiles (id, email, full_name, role, is_active)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    assigned_role,
    true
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

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user_profile();

WITH has_manager AS (
  SELECT EXISTS(SELECT 1 FROM profiles WHERE role = 'manager') AS value
),
missing_users AS (
  SELECT
    u.id,
    COALESCE(u.email, '') AS email,
    COALESCE(u.raw_user_meta_data ->> 'full_name', '') AS full_name,
    ROW_NUMBER() OVER (ORDER BY u.created_at, u.id) AS rn
  FROM auth.users u
  LEFT JOIN profiles p ON p.id = u.id
  WHERE p.id IS NULL
)
INSERT INTO profiles (id, email, full_name, role, is_active)
SELECT
  mu.id,
  mu.email,
  mu.full_name,
  CASE
    WHEN (SELECT value FROM has_manager) THEN 'cashier'::app_role
    WHEN mu.rn = 1 THEN 'manager'::app_role
    ELSE 'cashier'::app_role
  END,
  true
FROM missing_users mu;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE role = 'manager') THEN
    UPDATE profiles
    SET role = 'manager', updated_at = now()
    WHERE id = (
      SELECT id FROM profiles ORDER BY created_at, id LIMIT 1
    );
  END IF;
END
$$;

UPDATE profiles p
SET email = COALESCE(u.email, p.email),
    updated_at = now()
FROM auth.users u
WHERE p.id = u.id
  AND COALESCE(u.email, '') <> COALESCE(p.email, '');

DROP TRIGGER IF EXISTS trigger_profiles_updated_at ON profiles;
CREATE TRIGGER trigger_profiles_updated_at
BEFORE UPDATE ON profiles
FOR EACH ROW
EXECUTE FUNCTION update_updated_at();

DROP POLICY IF EXISTS "Authenticated users can view categories" ON categories;
DROP POLICY IF EXISTS "Authenticated users can insert categories" ON categories;
DROP POLICY IF EXISTS "Authenticated users can update categories" ON categories;
DROP POLICY IF EXISTS "Authenticated users can delete categories" ON categories;

CREATE POLICY "Active users can view categories"
  ON categories FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Managers can manage categories"
  ON categories FOR ALL
  TO authenticated
  USING (public.is_manager())
  WITH CHECK (public.is_manager());

DROP POLICY IF EXISTS "Authenticated users can view products" ON products;
DROP POLICY IF EXISTS "Authenticated users can insert products" ON products;
DROP POLICY IF EXISTS "Authenticated users can update products" ON products;
DROP POLICY IF EXISTS "Authenticated users can delete products" ON products;

CREATE POLICY "Active users can view products"
  ON products FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Managers can manage products"
  ON products FOR ALL
  TO authenticated
  USING (public.is_manager())
  WITH CHECK (public.is_manager());

DROP POLICY IF EXISTS "Authenticated users can view customers" ON customers;
DROP POLICY IF EXISTS "Authenticated users can insert customers" ON customers;
DROP POLICY IF EXISTS "Authenticated users can update customers" ON customers;
DROP POLICY IF EXISTS "Authenticated users can delete customers" ON customers;

CREATE POLICY "Active users can view customers"
  ON customers FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Active users can create customers"
  ON customers FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_user());

CREATE POLICY "Active users can update customers"
  ON customers FOR UPDATE
  TO authenticated
  USING (public.is_active_user())
  WITH CHECK (public.is_active_user());

CREATE POLICY "Managers can delete customers"
  ON customers FOR DELETE
  TO authenticated
  USING (public.is_manager());

DROP POLICY IF EXISTS "Authenticated users can view sales" ON sales;
DROP POLICY IF EXISTS "Authenticated users can insert sales" ON sales;
DROP POLICY IF EXISTS "Authenticated users can update sales" ON sales;

CREATE POLICY "Active users can view sales"
  ON sales FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Cashiers can create sales"
  ON sales FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND public.current_user_role() = 'cashier'
    AND cashier_id = auth.uid()
  );

CREATE POLICY "Cashier own or manager can update sales"
  ON sales FOR UPDATE
  TO authenticated
  USING (
    public.is_manager()
    OR (
      public.current_user_role() = 'cashier'
      AND cashier_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_manager()
    OR (
      public.current_user_role() = 'cashier'
      AND cashier_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Authenticated users can view sales items" ON sales_items;
DROP POLICY IF EXISTS "Authenticated users can insert sales items" ON sales_items;

CREATE POLICY "Active users can view sales items"
  ON sales_items FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Cashiers can create sales items"
  ON sales_items FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_role() = 'cashier');

DROP POLICY IF EXISTS "Authenticated users can view payments" ON payments;
DROP POLICY IF EXISTS "Authenticated users can insert payments" ON payments;

CREATE POLICY "Active users can view payments"
  ON payments FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Cashiers can create payments"
  ON payments FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_role() = 'cashier');

DROP POLICY IF EXISTS "Authenticated users can view inventory adjustments" ON inventory_adjustments;
DROP POLICY IF EXISTS "Authenticated users can insert inventory adjustments" ON inventory_adjustments;

CREATE POLICY "Active users can view inventory adjustments"
  ON inventory_adjustments FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Managers can create inventory adjustments"
  ON inventory_adjustments FOR INSERT
  TO authenticated
  WITH CHECK (public.is_manager());

DROP POLICY IF EXISTS "Managers can view all profiles" ON profiles;
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
DROP POLICY IF EXISTS "Managers can insert cashier profiles" ON profiles;
DROP POLICY IF EXISTS "Managers can update cashier profiles" ON profiles;
DROP POLICY IF EXISTS "Managers can delete cashier profiles" ON profiles;

CREATE POLICY "Managers can view all profiles"
  ON profiles FOR SELECT
  TO authenticated
  USING (public.is_manager());

CREATE POLICY "Users can view own profile"
  ON profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid());

CREATE POLICY "Managers can insert cashier profiles"
  ON profiles FOR INSERT
  TO authenticated
  WITH CHECK (public.is_manager() AND role = 'cashier');

CREATE POLICY "Managers can update cashier profiles"
  ON profiles FOR UPDATE
  TO authenticated
  USING (public.is_manager() AND role = 'cashier')
  WITH CHECK (public.is_manager() AND role = 'cashier');

CREATE POLICY "Managers can delete cashier profiles"
  ON profiles FOR DELETE
  TO authenticated
  USING (public.is_manager() AND role = 'cashier');
