# Paystack Payment Integration Setup Guide

This POS system uses Paystack for:

- Card payments
- Mobile Money payments

## Environment Variables

Set these values in your local env file:

VITE_PAYSTACK_PUBLIC_KEY=pk_test_4e708eb4cab9850c86bdbc2e53695b753662bbae
VITE_PAYSTACK_CURRENCY=NGN
VITE_PAYSTACK_MOBILE_MONEY_CURRENCY=GHS
PAYSTACK_SECRET_KEY=sk_test_db6f913e1e1f691461ce2c20cbed146309610f55

## How It Works

1. Cashier opens checkout and chooses Card or Mobile Money.
2. Paystack inline popup handles user authorization.
3. Frontend sends the returned reference to Supabase Edge Function.
4. Edge Function verifies transaction directly with Paystack secret key.
5. Sale and payment records are marked completed when verification succeeds.

## Supabase Function

Function endpoint:

- /functions/v1/process-paystack-payment

Server file:

- supabase/functions/process-paystack-payment/index.ts

## Security Notes

- Never expose PAYSTACK_SECRET_KEY in frontend code.
- Use only VITE_PAYSTACK_PUBLIC_KEY in browser code.
- Always verify transaction references server-side before marking payment as completed.
- If Paystack shows "No active channel", enable card/mobile money test channels for the configured currency in your Paystack dashboard.
