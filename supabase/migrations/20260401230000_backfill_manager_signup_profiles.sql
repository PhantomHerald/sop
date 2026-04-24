/*
  # Backfill Manager Signup Profiles

  Fixes accounts created before manager signup trigger support was added.
  If auth metadata indicates signup_role=manager, ensure the profile is promoted
  to an active manager with self manager_id.
*/

UPDATE profiles p
SET role = 'manager',
    manager_id = p.id,
    is_active = true,
    updated_at = now()
FROM auth.users u
WHERE u.id = p.id
  AND lower(COALESCE(u.raw_user_meta_data ->> 'signup_role', '')) = 'manager'
  AND (
    p.role <> 'manager'
    OR p.manager_id IS DISTINCT FROM p.id
    OR p.is_active = false
  );
