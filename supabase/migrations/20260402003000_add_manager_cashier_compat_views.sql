/*
  # Add Manager/Cashier Compatibility Views

  The RBAC model in this project stores users in `profiles` with a `role` enum,
  but some tooling and troubleshooting workflows expect dedicated
  `managers` and `cashiers` relations.

  This migration provides compatibility views while keeping `profiles`
  as the single source of truth.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type
    WHERE typname = 'app_role'
  ) THEN
    CREATE TYPE app_role AS ENUM ('manager', 'cashier');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text DEFAULT '',
  role app_role NOT NULL DEFAULT 'cashier',
  manager_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  shift_assignment text DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  override_pin_hash text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_manager_role ON public.profiles(manager_id, role);

CREATE OR REPLACE VIEW public.managers
WITH (security_invoker = true)
AS
SELECT
  p.id,
  p.email,
  p.full_name,
  p.is_active,
  p.created_at,
  p.updated_at
FROM public.profiles p
WHERE p.role = 'manager';

CREATE OR REPLACE VIEW public.cashiers
WITH (security_invoker = true)
AS
SELECT
  p.id,
  p.email,
  p.full_name,
  p.manager_id,
  p.shift_assignment,
  p.is_active,
  p.created_at,
  p.updated_at
FROM public.profiles p
WHERE p.role = 'cashier';

GRANT SELECT ON public.managers TO authenticated;
GRANT SELECT ON public.cashiers TO authenticated;
