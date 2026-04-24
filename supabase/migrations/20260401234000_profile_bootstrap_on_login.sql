/*
  # Profile Bootstrap On Login

  Adds a compatibility function to ensure authenticated users always have
  a usable profile row. This addresses legacy accounts created before
  RBAC/profile migrations were finalized.
*/

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.ensure_current_user_profile(
  input_email text DEFAULT NULL,
  input_full_name text DEFAULT NULL
)
RETURNS profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  resolved_email text := COALESCE(NULLIF(input_email, ''), '');
  resolved_full_name text := COALESCE(NULLIF(input_full_name, ''), '');
  existing_profile profiles;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO existing_profile
  FROM profiles
  WHERE id = auth.uid();

  IF FOUND THEN
    UPDATE profiles
    SET email = CASE
          WHEN resolved_email = '' THEN profiles.email
          ELSE resolved_email
        END,
        full_name = CASE
          WHEN resolved_full_name = '' THEN profiles.full_name
          ELSE resolved_full_name
        END,
        role = CASE
          WHEN profiles.role = 'cashier' AND profiles.manager_id IS NULL THEN 'manager'::app_role
          ELSE profiles.role
        END,
        manager_id = CASE
          WHEN profiles.role = 'manager' THEN profiles.id
          WHEN profiles.role = 'cashier' AND profiles.manager_id IS NULL THEN profiles.id
          ELSE profiles.manager_id
        END,
        is_active = CASE
          WHEN profiles.role = 'cashier' AND profiles.manager_id IS NULL THEN true
          ELSE profiles.is_active
        END,
        updated_at = now()
    WHERE id = auth.uid()
    RETURNING * INTO existing_profile;

    RETURN existing_profile;
  END IF;

  INSERT INTO profiles (
    id,
    email,
    full_name,
    role,
    manager_id,
    is_active,
    created_by
  )
  VALUES (
    auth.uid(),
    resolved_email,
    resolved_full_name,
    'manager',
    auth.uid(),
    true,
    auth.uid()
  )
  RETURNING * INTO existing_profile;

  RETURN existing_profile;
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_current_user_profile(text, text) TO authenticated;
