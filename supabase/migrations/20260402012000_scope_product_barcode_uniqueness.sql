/*
  # Scope Product Barcode Uniqueness Per Manager

  Align barcode uniqueness with manager-level store isolation.
  This allows different managers to use the same barcode while
  still preventing duplicate barcodes inside one manager scope.
*/

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_barcode_key;

CREATE UNIQUE INDEX IF NOT EXISTS products_manager_barcode_unique
  ON public.products (manager_id, barcode)
  WHERE barcode IS NOT NULL;
