/*
  # Fix cashier profile activation from auth metadata

  Problem:
  Cashier accounts created through admin flows can receive role/manager metadata,
  but profile bootstrap logic may still persist them as inactive cashiers.

  Fix:
  - Rework handle_new_user_profile to honor cashier metadata (`role`, `manager_id`, `is_active`, `created_by`, `shift_assignment`)
  - Backfill existing cashier profiles from auth.users metadata
*/

CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_count integer;
  requested_role text := lower(
    coalesce(
      NEW.raw_user_meta_data ->> 'signup_role',
      NEW.raw_user_meta_data ->> 'role',
      ''
    )
  );
  requested_manager_id_text text := nullif(NEW.raw_user_meta_data ->> 'manager_id', '');
  requested_created_by_text text := nullif(NEW.raw_user_meta_data ->> 'created_by', '');
  requested_shift_assignment text := coalesce(NEW.raw_user_meta_data ->> 'shift_assignment', '');
  requested_is_active_raw text := lower(coalesce(NEW.raw_user_meta_data ->> 'is_active', ''));
  requested_manager_id uuid := null;
  requested_created_by uuid := null;
  requested_is_active boolean := true;
  assigned_role app_role := 'cashier';
  assigned_manager_id uuid := null;
  assigned_created_by uuid := null;
  assigned_shift_assignment text := '';
  assigned_is_active boolean := false;
BEGIN
  SELECT COUNT(*) INTO manager_count FROM profiles WHERE role = 'manager';

  IF requested_manager_id_text IS NOT NULL
     AND requested_manager_id_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
    requested_manager_id := requested_manager_id_text::uuid;
  END IF;

  IF requested_created_by_text IS NOT NULL
     AND requested_created_by_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
    requested_created_by := requested_created_by_text::uuid;
  END IF;

  IF requested_is_active_raw IN ('false', 'f', '0', 'no') THEN
    requested_is_active := false;
  ELSIF requested_is_active_raw IN ('true', 't', '1', 'yes') THEN
    requested_is_active := true;
  ELSE
    requested_is_active := true;
  END IF;

  IF manager_count = 0 OR requested_role = 'manager' THEN
    assigned_role := 'manager';
    assigned_manager_id := NEW.id;
    assigned_created_by := NEW.id;
    assigned_shift_assignment := '';
    assigned_is_active := true;
  ELSIF requested_role = 'cashier' AND requested_manager_id IS NOT NULL THEN
    assigned_role := 'cashier';
    assigned_manager_id := requested_manager_id;
    assigned_created_by := coalesce(requested_created_by, requested_manager_id);
    assigned_shift_assignment := requested_shift_assignment;
    assigned_is_active := requested_is_active;
  END IF;

  INSERT INTO profiles (
    id,
    email,
    full_name,
    role,
    manager_id,
    shift_assignment,
    is_active,
    created_by
  )
  VALUES (
    NEW.id,
    coalesce(NEW.email, ''),
    coalesce(NEW.raw_user_meta_data ->> 'full_name', ''),
    assigned_role,
    assigned_manager_id,
    assigned_shift_assignment,
    assigned_is_active,
    assigned_created_by
  )
  ON CONFLICT (id)
  DO UPDATE SET
    email = EXCLUDED.email,
    full_name = CASE
      WHEN coalesce(EXCLUDED.full_name, '') = '' THEN profiles.full_name
      ELSE EXCLUDED.full_name
    END,
    role = CASE
      WHEN requested_role = 'manager' THEN 'manager'::app_role
      WHEN requested_role = 'cashier' AND requested_manager_id IS NOT NULL THEN 'cashier'::app_role
      ELSE profiles.role
    END,
    manager_id = CASE
      WHEN requested_role = 'manager' THEN NEW.id
      WHEN requested_role = 'cashier' AND requested_manager_id IS NOT NULL THEN requested_manager_id
      ELSE profiles.manager_id
    END,
    shift_assignment = CASE
      WHEN requested_role = 'cashier' AND requested_shift_assignment <> '' THEN requested_shift_assignment
      ELSE profiles.shift_assignment
    END,
    is_active = CASE
      WHEN requested_role = 'manager' THEN true
      WHEN requested_role = 'cashier' AND requested_manager_id IS NOT NULL THEN requested_is_active
      ELSE profiles.is_active
    END,
    created_by = CASE
      WHEN requested_role = 'manager' THEN NEW.id
      WHEN requested_role = 'cashier' AND requested_manager_id IS NOT NULL THEN coalesce(requested_created_by, requested_manager_id)
      ELSE profiles.created_by
    END,
    updated_at = now();

  RETURN NEW;
END;
$$;

UPDATE profiles p
SET
  role = 'cashier'::app_role,
  manager_id = nullif(u.raw_user_meta_data ->> 'manager_id', '')::uuid,
  created_by = coalesce(
    nullif(u.raw_user_meta_data ->> 'created_by', '')::uuid,
    nullif(u.raw_user_meta_data ->> 'manager_id', '')::uuid
  ),
  shift_assignment = coalesce(nullif(u.raw_user_meta_data ->> 'shift_assignment', ''), p.shift_assignment),
  is_active = CASE
    WHEN lower(coalesce(u.raw_user_meta_data ->> 'is_active', 'true')) IN ('false', 'f', '0', 'no') THEN false
    ELSE true
  END,
  updated_at = now()
FROM auth.users u
WHERE u.id = p.id
  AND lower(coalesce(u.raw_user_meta_data ->> 'role', u.raw_user_meta_data ->> 'signup_role', '')) = 'cashier'
  AND nullif(u.raw_user_meta_data ->> 'manager_id', '') IS NOT NULL
  AND (
    p.role <> 'cashier'
    OR p.manager_id IS DISTINCT FROM nullif(u.raw_user_meta_data ->> 'manager_id', '')::uuid
    OR p.is_active IS DISTINCT FROM CASE
      WHEN lower(coalesce(u.raw_user_meta_data ->> 'is_active', 'true')) IN ('false', 'f', '0', 'no') THEN false
      ELSE true
    END
  );
