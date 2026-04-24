import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
};

interface RegisterManagerPayload {
  email?: string;
  password?: string;
  fullName?: string;
}

const jsonResponse = (status: number, body: Record<string, unknown>) => {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(500, {
        error: "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required",
      });
    }

    const payload = (await req.json()) as RegisterManagerPayload;
    const email = payload.email?.trim().toLowerCase() || "";
    const password = payload.password || "";
    const fullName = payload.fullName?.trim() || "";

    if (!email || !password) {
      return jsonResponse(400, {
        error: "email and password are required",
      });
    }

    if (password.length < 8) {
      return jsonResponse(400, {
        error: "Password must be at least 8 characters",
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: createdUser, error: createError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          role: "manager",
          signup_role: "manager",
          manager_id: null,
          is_active: true,
        },
      });

    if (createError || !createdUser.user) {
      const normalizedMessage = (createError?.message || "").toLowerCase();
      if (
        normalizedMessage.includes("already been registered") ||
        normalizedMessage.includes("already registered") ||
        normalizedMessage.includes("user already registered")
      ) {
        return jsonResponse(409, {
          error:
            "An account with this email already exists. Use Sign in instead.",
        });
      }

      return jsonResponse(400, {
        error: createError?.message || "Unable to create manager account",
      });
    }

    await adminClient.auth.admin.updateUserById(createdUser.user.id, {
      user_metadata: {
        ...createdUser.user.user_metadata,
        manager_id: createdUser.user.id,
      },
    });

    return jsonResponse(200, {
      success: true,
      message: "Manager account created.",
    });
  } catch (error) {
    return jsonResponse(500, {
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
});
