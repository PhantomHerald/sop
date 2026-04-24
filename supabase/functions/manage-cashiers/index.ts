import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
};

type ManageCashierAction =
  | "list"
  | "create"
  | "update"
  | "suspend"
  | "activate"
  | "reset-password"
  | "delete";

interface ManageCashierPayload {
  action: ManageCashierAction;
  cashierId?: string;
  email?: string;
  password?: string;
  fullName?: string;
  shiftAssignment?: string;
  isActive?: boolean;
}

interface CashierSummary {
  id: string;
  email: string;
  full_name: string;
  shift_assignment: string;
  is_active: boolean;
  created_at: string;
}

const jsonResponse = (status: number, body: Record<string, unknown>) => {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
};

const normalizeRole = (metadata: Record<string, unknown>): string => {
  const rawRole = metadata.role ?? metadata.signup_role ?? "";
  return String(rawRole).toLowerCase();
};

const isManagerUser = (
  metadata: Record<string, unknown>,
  userId: string,
): boolean => {
  const role = normalizeRole(metadata);
  const managerId = String(metadata.manager_id || "");
  // Legacy managers may not yet have metadata role assigned.
  return role === "manager" || role === "" || managerId === userId;
};

const toCashierSummary = (user: {
  id: string;
  email?: string;
  created_at?: string;
  user_metadata?: Record<string, unknown>;
}): CashierSummary => {
  const metadata = user.user_metadata || {};

  return {
    id: user.id,
    email: user.email || "",
    full_name: String(metadata.full_name || ""),
    shift_assignment: String(metadata.shift_assignment || ""),
    is_active:
      typeof metadata.is_active === "boolean" ? metadata.is_active : true,
    created_at: user.created_at || new Date().toISOString(),
  };
};

const belongsToManager = (
  user: {
    user_metadata?: Record<string, unknown>;
  },
  managerId: string,
): boolean => {
  const metadata = user.user_metadata || {};
  const role = normalizeRole(metadata);
  const mappedManagerId = String(metadata.manager_id || "");
  return role === "cashier" && mappedManagerId === managerId;
};

const listAllUsers = async (
  adminClient: ReturnType<typeof createClient>,
): Promise<
  Array<{
    id: string;
    email?: string;
    created_at?: string;
    user_metadata?: Record<string, unknown>;
  }>
> => {
  const users: Array<{
    id: string;
    email?: string;
    created_at?: string;
    user_metadata?: Record<string, unknown>;
  }> = [];

  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage,
    });

    if (error) {
      throw new Error(error.message);
    }

    const currentPageUsers = data.users || [];
    users.push(...currentPageUsers);

    if (currentPageUsers.length < perPage) {
      break;
    }

    page += 1;
  }

  return users;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader) {
      return jsonResponse(401, { error: "Missing Authorization header" });
    }

    const accessToken = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!accessToken) {
      return jsonResponse(401, { error: "Invalid Authorization header" });
    }

    const payload = (await req.json()) as ManageCashierPayload;
    if (!payload.action) {
      return jsonResponse(400, { error: "Missing action" });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse(500, {
        error:
          "SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_ANON_KEY are required",
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const requestAuthClient = createClient(supabaseUrl, anonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    });

    const {
      data: { user: requester },
      error: requesterError,
    } = await requestAuthClient.auth.getUser();

    if (requesterError || !requester) {
      return jsonResponse(401, {
        error:
          requesterError?.message ||
          "Unauthorized. Sign out and sign in again, then retry.",
      });
    }

    const requesterMetadata = requester.user_metadata || {};
    if (!isManagerUser(requesterMetadata, requester.id)) {
      return jsonResponse(403, { error: "Manager access is required" });
    }

    const managerId = requester.id;

    if (payload.action === "list") {
      const users = await listAllUsers(adminClient);
      const cashiers = users
        .filter((candidate) => belongsToManager(candidate, managerId))
        .map((cashier) => toCashierSummary(cashier))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));

      return jsonResponse(200, {
        success: true,
        cashiers,
      });
    }

    if (payload.action === "create") {
      if (!payload.email || !payload.password) {
        return jsonResponse(400, {
          error: "email and password are required for cashier creation",
        });
      }

      const { data: createdUser, error: createError } =
        await adminClient.auth.admin.createUser({
          email: payload.email,
          password: payload.password,
          email_confirm: true,
          user_metadata: {
            role: "cashier",
            full_name: payload.fullName || "",
            manager_id: managerId,
            shift_assignment: payload.shiftAssignment || "",
            is_active: payload.isActive ?? true,
            created_by: managerId,
          },
        });

      if (createError || !createdUser.user) {
        return jsonResponse(400, {
          error: createError?.message || "Unable to create cashier account",
        });
      }

      return jsonResponse(200, {
        success: true,
        cashier: toCashierSummary(createdUser.user),
      });
    }

    if (!payload.cashierId) {
      return jsonResponse(400, { error: "cashierId is required" });
    }

    const { data: targetUser, error: targetUserError } =
      await adminClient.auth.admin.getUserById(payload.cashierId);

    if (targetUserError || !targetUser.user) {
      return jsonResponse(404, { error: "Cashier account not found" });
    }

    if (!belongsToManager(targetUser.user, managerId)) {
      return jsonResponse(404, { error: "Cashier account not found" });
    }

    const targetMetadata = targetUser.user.user_metadata || {};

    if (payload.action === "update") {
      const nextMetadata: Record<string, unknown> = {
        ...targetMetadata,
      };

      if (typeof payload.fullName === "string") {
        nextMetadata.full_name = payload.fullName;
      }
      if (typeof payload.shiftAssignment === "string") {
        nextMetadata.shift_assignment = payload.shiftAssignment;
      }
      if (typeof payload.isActive === "boolean") {
        nextMetadata.is_active = payload.isActive;
      }

      const updatePayload: {
        email?: string;
        user_metadata: Record<string, unknown>;
      } = {
        user_metadata: nextMetadata,
      };

      if (typeof payload.email === "string" && payload.email.length > 3) {
        updatePayload.email = payload.email;
      }

      const { error: updateError } =
        await adminClient.auth.admin.updateUserById(
          payload.cashierId,
          updatePayload,
        );

      if (updateError) {
        return jsonResponse(400, { error: updateError.message });
      }

      return jsonResponse(200, { success: true });
    }

    if (payload.action === "suspend" || payload.action === "activate") {
      const shouldBeActive = payload.action === "activate";

      const { error: statusError } =
        await adminClient.auth.admin.updateUserById(payload.cashierId, {
          user_metadata: {
            ...targetMetadata,
            is_active: shouldBeActive,
          },
        });

      if (statusError) {
        return jsonResponse(400, { error: statusError.message });
      }

      return jsonResponse(200, { success: true });
    }

    if (payload.action === "reset-password") {
      if (!payload.password) {
        return jsonResponse(400, {
          error: "A temporary password is required",
        });
      }

      const { error: resetError } = await adminClient.auth.admin.updateUserById(
        payload.cashierId,
        {
          password: payload.password,
        },
      );

      if (resetError) {
        return jsonResponse(400, { error: resetError.message });
      }

      return jsonResponse(200, { success: true });
    }

    if (payload.action === "delete") {
      const { error: deleteError } = await adminClient.auth.admin.deleteUser(
        payload.cashierId,
      );

      if (deleteError) {
        return jsonResponse(400, { error: deleteError.message });
      }

      return jsonResponse(200, { success: true });
    }

    return jsonResponse(400, { error: "Unsupported action" });
  } catch (error) {
    return jsonResponse(500, {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
});
