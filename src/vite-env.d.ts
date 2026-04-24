/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PAYSTACK_PUBLIC_KEY?: string;
  readonly VITE_PAYSTACK_CURRENCY?: string;
  readonly VITE_PAYSTACK_MOBILE_MONEY_CURRENCY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
