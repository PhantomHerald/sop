import { supabase } from "./supabase";

export async function getScopedCashierIds(): Promise<string[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return [];

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, manager_id, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.is_active === false) {
    return [user.id];
  }

  if (profile.role === "cashier") {
    return [user.id];
  }

  const managerId = profile.role === "manager" ? user.id : profile.manager_id;
  if (!managerId) {
    return [user.id];
  }

  const { data: cashiers, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("role", "cashier")
    .eq("manager_id", managerId)
    .eq("is_active", true);

  if (error) {
    return [user.id];
  }

  return Array.from(
    new Set([user.id, ...(cashiers || []).map((cashier) => cashier.id)]),
  );
}
