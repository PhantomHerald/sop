import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
};

interface VerifyPaymentRequest {
  action: "verify";
  amount: number;
  currency?: string;
  saleId: string;
  reference: string;
}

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
      return new Response(
        JSON.stringify({ error: "Missing Authorization header" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const accessToken = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!accessToken) {
      return new Response(
        JSON.stringify({ error: "Invalid Authorization header" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");

    const missingEnvVars = [
      !paystackSecretKey ? "PAYSTACK_SECRET_KEY" : null,
      !supabaseUrl ? "SUPABASE_URL" : null,
      !supabaseAnonKey ? "SUPABASE_ANON_KEY" : null,
    ].filter(Boolean);

    if (missingEnvVars.length > 0) {
      return new Response(
        JSON.stringify({
          error: `Missing function environment variables: ${missingEnvVars.join(", ")}`,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    });

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const payload = (await req.json()) as VerifyPaymentRequest;

    if (payload.action !== "verify") {
      return new Response(
        JSON.stringify({ error: "Unsupported action. Expected action=verify" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (!payload.reference || payload.amount == null || !payload.saleId) {
      return new Response(
        JSON.stringify({
          error:
            "Missing required fields: reference, amount, and saleId are required",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const verifyResponse = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(payload.reference)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
      },
    );

    const verificationData = await verifyResponse.json();

    if (!verifyResponse.ok || !verificationData?.status) {
      return new Response(
        JSON.stringify({
          error:
            verificationData?.message ||
            "Paystack verification failed. Please try again.",
        }),
        {
          status: verifyResponse.status || 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const transaction = verificationData?.data;

    if (!transaction || transaction.status !== "success") {
      return new Response(
        JSON.stringify({
          status: "failed",
          error: "Transaction is not successful",
          reference: payload.reference,
        }),
        {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const expectedAmount = Math.round(payload.amount * 100);
    if (Number(transaction.amount) !== expectedAmount) {
      return new Response(
        JSON.stringify({
          status: "failed",
          error: "Amount mismatch detected during verification",
          reference: payload.reference,
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const responsePayload = {
      status: "success",
      reference: transaction.reference || payload.reference,
      transactionId: String(transaction.id),
      channel: transaction.channel,
      saleId: payload.saleId,
      amount: payload.amount,
      currency: payload.currency || transaction.currency,
    };

    return new Response(JSON.stringify(responsePayload), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Unknown error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
