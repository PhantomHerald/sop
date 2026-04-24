# Codebase Architecture And Integration Walkthrough

This document explains how the full system works end-to-end: frontend structure, backend schema and security, integration points, API calls, and runtime workflows.

## 1. Big-Picture Architecture

The app is a single-page React + TypeScript frontend running on Vite.

Backend capabilities are provided by Supabase:

- Supabase Auth: user identity/session
- Postgres tables: products, sales, customers, profiles, etc.
- Row-Level Security (RLS): role and manager-scope data isolation
- SQL RPC functions: role checks and manager override PIN verification
- Edge Functions (Deno): privileged operations (`register-manager`, `manage-cashiers`, `process-paystack-payment`)

External integration:

- Paystack inline checkout for card/mobile-money authorization

## 2. Runtime Entry Flow (Frontend)

### `src/main.tsx`

- Bootstraps React and renders `<App />`.

### `src/App.tsx`

- Wraps the app in `AuthProvider`.
- `AppContent` is the runtime gatekeeper:
  - Shows loading states while auth/profile resolves.
  - Shows `Login` when unauthenticated.
  - Shows `Layout` + active feature screen when authenticated and role-resolved.
- Tab switching is role-aware via `canAccessTab` + `defaultTabForRole` from `src/lib/rbac.ts`.

### `src/contexts/AuthContext.tsx`

This is the central auth/session/profile integration layer.

Responsibilities:

- Holds `user`, `profile`, `role`, `loading`, and auth issue messages.
- Validates session on startup (`getSession` -> `getUser` -> optional `refreshSession` fallback).
- Loads profile from `profiles` table and applies fallback profile if DB sync is delayed.
- Enforces inactive account handling (`signOut` if profile is inactive).
- Exposes auth and privileged actions:
  - `signIn` -> `supabase.auth.signInWithPassword`
  - `signUpManager` -> calls Edge Function `register-manager` first, then fallback to `supabase.auth.signUp`
  - `signOut`
  - `verifyManagerOverride` -> RPC `manager_approve_override`
  - `setManagerOverridePin` -> RPC `set_manager_override_pin`

Why this matters:

- All role-based frontend behavior depends on this context.
- It bridges Auth user state with business profile/RBAC state.

## 3. Frontend Module Breakdown (File By File)

## Core UI shell

### `src/components/Login.tsx`

- Handles sign-in and manager self-sign-up.
- For sign-up, validates name/password/confirm-password before calling `signUpManager`.
- Displays `authIssue` messages from context (for stale session/profile sync situations).

### `src/components/Layout.tsx`

- Sidebar navigation + sign-out button.
- Tab list changes by role:
  - Manager tabs: dashboard, products, inventory, customers, reports, users, settings.
  - Cashier tabs: dashboard, pos, products, inventory, customers.

### `src/lib/rbac.ts`

- Defines app roles and tab permissions.
- `canAccessTab(role, tab)` is the frontend authorization helper.

## Business feature screens

### `src/components/Dashboard.tsx`

- Reads scoped sales data using `getScopedCashierIds()`.
- Fetches:
  - active products
  - customers
  - today sales
  - recent sales
- Computes KPIs (today revenue, low stock count, etc.).
- Revenue card is manager-only visibility (cashier sees restricted text).

### `src/components/POSCheckout.tsx`

The most integration-heavy file.

Key features:

- Loads products/customers and auto-seed helper (`ensureGhanaProductsSeed`).
- Cart management (add/remove/update quantity).
- Barcode input support:
  - keyboard scanner burst parsing
  - camera scanning with native `BarcodeDetector`
  - fallback to ZXing (`@zxing/browser`, `@zxing/library`)
- Manager override workflow for risky cashier actions:
  - high discount
  - remove item
  - void cart
  - refund request
  - open drawer
  - Approval checks RPC `manager_approve_override`.
- Payment methods:
  - cash (local validation for amount received)
  - card/mobile (Paystack popup + server-side verification)

Checkout transaction sequence:

1. Insert `sales` row (pending for non-cash).
2. Insert `sales_items` rows.
3. For card/mobile: open Paystack popup, receive `reference`.
4. Invoke Edge Function `process-paystack-payment` with `{ action: "verify" }`.
5. Insert `payments` row.
6. Update `sales.payment_status`.
7. Trigger on `sales_items` decrements stock automatically in `products`.

Important role enforcement:

- Manager accounts are blocked from processing POS checkout in UI (`canProcessPOS`).

### `src/components/ProductManagement.tsx`

- Manager can create/update/delete products.
- Cashier is view-only.
- Handles scoped barcode uniqueness error (`products_manager_barcode_unique`) with user-friendly message.
- Uses `ensureGhanaProductsSeed()` and fetches categories.

### `src/components/InventoryManagement.tsx`

- Reads active products and recent inventory adjustments.
- Manager can add/remove stock:
  - inserts into `inventory_adjustments`
  - updates `products.stock_quantity`
- Cashier is view-only.

### `src/components/CustomerManagement.tsx`

- Both roles can create/update customers.
- Delete action is manager-only (UI disables for cashier).
- Supports loyalty fields and search.

### `src/components/SalesReports.tsx`

- Date range filters (`today/week/month/year`).
- Uses `getScopedCashierIds()` to limit report scope by manager hierarchy.
- Fetches `sales`, then `customers`, then `sales_items` for aggregate summaries/top products.

### `src/components/UserManagement.tsx`

- Manager-only cashier administration UI.
- Uses custom `fetch` to call Edge Function endpoint `/functions/v1/manage-cashiers` with explicit Bearer token + apikey.
- Supports actions:
  - list
  - create
  - update
  - suspend/activate
  - reset-password
  - delete
- Includes token refresh retry path for auth failures.

### `src/components/Settings.tsx`

- Manager-only settings screen.
- Can set manager override PIN via RPC `set_manager_override_pin`.
- Can manage product categories (CRUD).

## Shared libs and styling

### `src/lib/supabase.ts`

- Initializes typed Supabase client with env vars:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY` (or `VITE_SUPABASE_PUBLISHABLE_KEY` fallback)

### `src/lib/storeScope.ts`

- Computes cashier IDs visible to current user:
  - cashier: only own ID
  - manager: own ID + active assigned cashiers
- Used by dashboard and reports to scope sales visibility.

### `src/lib/seedGhanaProducts.ts`

- Idempotent client-side seeding helper for categories/products.
- Inserts missing categories and missing products by barcode.

### `src/lib/database.types.ts`

- TS schema types for tables, enums, and RPC functions.

### `src/index.css`

- Global design system layer (`ui-*` utility components).
- Tailwind-powered component classes for consistent look/feel.

## 4. Backend: Supabase Schema, Security, and Functions

## Base schema (`20260322123534_create_pos_schema.sql`)

Creates core tables:

- `categories`
- `products`
- `customers`
- `sales`
- `sales_items`
- `payments`
- `inventory_adjustments`

Also adds:

- indexes for common queries
- trigger `trigger_update_stock` using function `update_product_stock()`
- trigger `trigger_products_updated_at` using `update_updated_at()`

## RBAC + profiles (`20260401201500_add_rbac_roles.sql`)

Adds role model:

- enum `app_role` (`manager`, `cashier`)
- table `profiles` with active flag, shift, override pin hash, creator

Adds RPC/helper functions:

- `current_user_role()`
- `is_manager()`
- `is_active_user()`
- `set_manager_override_pin(manager_pin)`
- `manager_approve_override(manager_email, manager_pin)`

Adds auth trigger:

- `handle_new_user_profile()` on `auth.users` insert

Replaces permissive policies with role-aware policies.

## Manager-scope isolation (`20260401214000_add_manager_scope_isolation.sql`)

Introduces strict multi-tenant style scoping:

- `profiles.manager_id`
- `manager_id` column on business tables (`categories`, `products`, `customers`, `sales`, `sales_items`, `payments`, `inventory_adjustments`)
- backfills manager IDs
- sets defaults to `current_manager_id()` and non-null constraints

Defines `current_manager_id()` and rewrites RLS policies so all access is constrained to manager scope.

## Manager self-signup and profile corrections

- `20260401223000_allow_manager_self_signup.sql`
  - updates `handle_new_user_profile` to honor `signup_role=manager`.
- `20260401230000_backfill_manager_signup_profiles.sql`
  - promotes legacy metadata-tagged manager accounts.
- `20260401234000_profile_bootstrap_on_login.sql`
  - adds `ensure_current_user_profile(...)` compatibility function to create/fix profile row for logged-in users.
- `20260402022000_fix_cashier_profile_activation.sql`
  - improves metadata-driven cashier activation/manager assignment logic in trigger.

## Other migrations

- `20260401191000_seed_ghanaian_products.sql`: SQL-side Ghana product/category seed data.
- `20260402003000_add_manager_cashier_compat_views.sql`: compatibility views `managers` and `cashiers` over `profiles`.
- `20260402012000_scope_product_barcode_uniqueness.sql`: replaces global barcode uniqueness with scoped uniqueness `(manager_id, barcode)`.

## 5. Edge Functions (Backend API Layer)

### `supabase/functions/register-manager/index.ts`

Purpose:

- Creates manager account using service role key.

Flow:

1. Validates input email/password.
2. `auth.admin.createUser` with manager metadata.
3. Updates metadata to set `manager_id = user.id`.

Used by:

- `AuthContext.signUpManager()`.

### `supabase/functions/manage-cashiers/index.ts`

Purpose:

- Manager-controlled cashier lifecycle operations.

Flow:

1. Verifies JWT from `Authorization` header.
2. Confirms requester is manager.
3. Executes action (`list/create/update/suspend/activate/reset-password/delete`) with admin API.
4. Ensures manager ownership when operating on cashier accounts.

Used by:

- `UserManagement.tsx` through explicit HTTP `fetch`.

### `supabase/functions/process-paystack-payment/index.ts`

Purpose:

- Server-side Paystack verification.

Flow:

1. Verifies caller JWT.
2. Validates required payload fields.
3. Calls Paystack verify API with `PAYSTACK_SECRET_KEY`.
4. Confirms transaction status and amount match expected amount.
5. Returns verification payload to frontend.

Used by:

- `POSCheckout.tsx` before finalizing non-cash payments.

## 6. Integration and API Call Map

This section lists the main runtime integration points.

## Auth and profile

- `Login.tsx` -> `AuthContext.signIn()` -> `supabase.auth.signInWithPassword`
- `Login.tsx` -> `AuthContext.signUpManager()` -> Edge Function `register-manager` (fallback: `supabase.auth.signUp`)
- `AuthContext` startup -> `supabase.auth.getSession/getUser/refreshSession`
- `AuthContext` profile sync -> `supabase.from("profiles")`

## RPC calls

- `AuthContext.verifyManagerOverride()` -> `rpc("manager_approve_override")`
- `AuthContext.setManagerOverridePin()` -> `rpc("set_manager_override_pin")`

## Cashier management API

- `UserManagement.callManageCashiersFunction()` -> `POST /functions/v1/manage-cashiers`
  - includes Bearer access token and apikey header.

## POS + payments

- POS writes:
  - `sales` insert
  - `sales_items` insert
  - `payments` insert
  - `sales` update payment status
- Non-cash verification:
  - `supabase.functions.invoke("process-paystack-payment")`
  - Edge Function validates with Paystack.
- Stock deduction:
  - DB trigger on `sales_items` updates `products.stock_quantity`.

## Reporting and scope

- `Dashboard` and `SalesReports` call `getScopedCashierIds()`.
- Scope helper reads `profiles` and manager-assigned cashier IDs.
- Sales queries then filter by `cashier_id IN (...)`.

## 7. End-To-End Workflow Examples

## A) Manager signup and first login

1. User picks Create Manager Account on login screen.
2. Frontend calls `register-manager` Edge Function.
3. Function creates auth user with manager metadata.
4. AuthContext signs user in.
5. Profile is loaded from `profiles` (or temporary fallback if migration sync is pending).

## B) Manager creates cashier

1. Manager opens Cashier Administration.
2. Frontend POSTs `action=create` to `manage-cashiers`.
3. Function verifies manager identity from JWT.
4. Function creates cashier auth user with metadata (`role=cashier`, `manager_id`, etc.).
5. Cashier appears in list scoped to that manager.

## C) Cashier processes card/mobile sale

1. Cashier adds products to cart.
2. Checkout inserts sale + items in Supabase.
3. Paystack popup authorizes payment.
4. Frontend sends reference to `process-paystack-payment`.
5. Edge Function verifies transaction server-side.
6. Payment row is written and sale status updated to `completed`.
7. Inventory is decremented via DB trigger.

## D) Cashier requests high-risk action

1. Cashier attempts high discount/remove item/void/refund/open drawer.
2. Override modal prompts manager email + PIN.
3. Frontend calls RPC `manager_approve_override`.
4. If approved, pending action executes locally.

## 8. Build/Tooling/Config Files

- `package.json`: Vite scripts + dependencies (`@supabase/supabase-js`, ZXing, React, Tailwind).
- `vite.config.ts`: React plugin + optimized deps config.
- `tailwind.config.js` + `postcss.config.js`: styling pipeline setup.
- `tsconfig*.json`: strict TS settings for app and node-side config.
- `eslint.config.js`: TypeScript + React hooks linting rules.
- `index.html`: SPA shell mounting `src/main.tsx`.
- `supabase/config.toml`: local Supabase CLI/dev service config.

## 9. Notes About Current State

1. There are both SQL migration seed data and client-side seed logic (`ensureGhanaProductsSeed`). This is intentional redundancy for easier bootstrap, but it means product/category seed can happen from either path.
2. `UserManagement` calls Edge Function using manual `fetch` instead of `supabase.functions.invoke`; this works but is a different integration style from `register-manager` and `process-paystack-payment` calls.
3. Environment variables include both client and server secrets. Only `VITE_*` values are intended for frontend exposure. Server-only keys (service role, secret keys) should remain server-side and be rotated if accidentally exposed.

## 10. Quick Connectivity Summary

- Frontend-to-backend data path: React components -> Supabase JS client -> PostgREST/Auth/RPC/Edge Functions.
- Authorization path: Supabase Auth JWT + RLS policies + SQL helper functions (`is_manager`, `current_manager_id`, etc.).
- Payment path: POS UI -> Paystack popup -> Supabase Edge verification -> DB payment status updates.
- Multi-user isolation path: `profiles.manager_id` + table-level `manager_id` + scoped RLS policies.

This is the current connected architecture across the whole codebase.
