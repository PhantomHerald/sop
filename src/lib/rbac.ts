import type { Database } from "./database.types";

export type AppRole = Database["public"]["Enums"]["app_role"];

export type AppTab =
  | "dashboard"
  | "pos"
  | "products"
  | "inventory"
  | "customers"
  | "reports"
  | "users"
  | "settings";

export const managerTabs: AppTab[] = [
  "dashboard",
  "products",
  "inventory",
  "customers",
  "reports",
  "users",
  "settings",
];

export const cashierTabs: AppTab[] = [
  "dashboard",
  "pos",
  "products",
  "inventory",
  "customers",
];

export const canAccessTab = (role: AppRole | null, tab: AppTab): boolean => {
  if (!role) return false;
  return role === "manager"
    ? managerTabs.includes(tab)
    : cashierTabs.includes(tab);
};

export const defaultTabForRole = (role: AppRole | null): AppTab => {
  if (role === "cashier") return "pos";
  return "dashboard";
};
