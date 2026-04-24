/*
  # Allow Manager Self Sign-Up

  Enables manager account registration from the login page by honoring
  user metadata signup_role=manager at auth user creation time.
*/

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
  requested_role text := lower(COALESCE(NEW.raw_user_meta_data ->> 'signup_role', ''));
BEGIN
  SELECT COUNT(*) INTO manager_count FROM profiles WHERE role = 'manager';

  IF manager_count = 0 OR requested_role = 'manager' THEN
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
    role = CASE
      WHEN requested_role = 'manager' THEN 'manager'::app_role
      ELSE profiles.role
    END,
    manager_id = CASE
      WHEN requested_role = 'manager' THEN NEW.id
      ELSE profiles.manager_id
    END,
    is_active = CASE
      WHEN requested_role = 'manager' THEN true
      ELSE profiles.is_active
    END,
    updated_at = now();

  RETURN NEW;
END;
$$;
