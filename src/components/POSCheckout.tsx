import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { ensureGhanaProductsSeed } from "../lib/seedGhanaProducts";
import { useAuth } from "../contexts/AuthContext";
import {
  Search,
  ScanLine,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  CreditCard,
  Banknote,
  Smartphone,
  Sparkles,
  Loader2,
  CheckCircle2,
  LockKeyhole,
  CircleOff,
  Undo2,
} from "lucide-react";

interface Product {
  id: string;
  name: string;
  barcode: string | null;
  price: number;
  stock_quantity: number;
}

interface CartItem extends Product {
  quantity: number;
  subtotal: number;
}

interface Customer {
  id: string;
  name: string;
  phone: string | null;
}

interface SuccessReceipt {
  saleNumber: string;
  total: number;
  paymentStatus: string;
  paymentMethod: string;
  paymentReference: string;
}

interface PaystackVerificationResponse {
  status: "success" | "failed";
  reference: string;
  transactionId?: string;
  channel?: string;
}

type PaymentMethod = "cash" | "card" | "mobile";
type OverrideAction =
  | "high-discount"
  | "remove-item"
  | "void-cart"
  | "refund"
  | "open-drawer";

interface OverrideRequest {
  action: OverrideAction;
  pendingItemId?: string;
  pendingDiscount?: number;
}

const CASHIER_MAX_DISCOUNT_WITHOUT_OVERRIDE = 10;

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: {
        key: string;
        email: string;
        amount: number;
        currency: string;
        ref: string;
        channels?: string[];
        metadata: Record<string, unknown>;
        callback: (response: { reference: string; status: string }) => void;
        onClose: () => void;
      }) => {
        openIframe: () => void;
      };
    };
  }
}

export default function POSCheckout() {
  const { user, role, verifyManagerOverride } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [discount, setDiscount] = useState(0);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [isCompletingSale, setIsCompletingSale] = useState(false);
  const [isPaystackReady, setIsPaystackReady] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [successReceipt, setSuccessReceipt] = useState<SuccessReceipt | null>(
    null,
  );
  const [showCameraScannerModal, setShowCameraScannerModal] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [isCameraInitializing, setIsCameraInitializing] = useState(false);
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [managerEmail, setManagerEmail] = useState("");
  const [managerPin, setManagerPin] = useState("");
  const [overrideError, setOverrideError] = useState("");
  const [isOverrideSubmitting, setIsOverrideSubmitting] = useState(false);
  const [pendingOverride, setPendingOverride] =
    useState<OverrideRequest | null>(null);
  const scannerBufferRef = useRef("");
  const scannerStartedAtRef = useRef<number | null>(null);
  const scannerLastKeyAtRef = useRef<number | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraAnimationFrameRef = useRef<number | null>(null);
  const zxingControlsRef = useRef<{ stop: () => void } | null>(null);
  const zxingReaderRef = useRef<unknown>(null);
  const hasCameraDetectionRef = useRef(false);

  const paystackPublicKey = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY || "";
  const paystackCurrency = (
    import.meta.env.VITE_PAYSTACK_CURRENCY || "NGN"
  ).toUpperCase();
  const paystackMobileMoneyCurrency = (
    import.meta.env.VITE_PAYSTACK_MOBILE_MONEY_CURRENCY || paystackCurrency
  ).toUpperCase();
  const canProcessPOS = role === "cashier";

  useEffect(() => {
    const loadData = async () => {
      await ensureGhanaProductsSeed();
      await Promise.all([fetchProducts(), fetchCustomers()]);
    };

    loadData();
  }, []);

  useEffect(() => {
    if (window.PaystackPop) {
      setIsPaystackReady(true);
      return;
    }

    const script = document.createElement("script");
    script.src = "https://js.paystack.co/v1/inline.js";
    script.async = true;
    script.onload = () => setIsPaystackReady(true);
    script.onerror = () =>
      setErrorMessage(
        "Unable to load Paystack checkout script. Please refresh.",
      );
    document.body.appendChild(script);
  }, []);

  useEffect(() => {
    if (successReceipt) {
      setShowCheckoutModal(false);
    }
  }, [successReceipt]);

  const fetchProducts = async () => {
    const { data, error } = await supabase
      .from("products")
      .select("id, name, barcode, price, stock_quantity")
      .eq("is_active", true)
      .gt("stock_quantity", 0)
      .order("name");

    if (!error && data) {
      setProducts(data);
    }
  };

  const fetchCustomers = async () => {
    const { data, error } = await supabase
      .from("customers")
      .select("id, name, phone")
      .order("name");

    if (!error && data) {
      setCustomers(data);
    }
  };

  const showError = (message: string) => {
    setErrorMessage(message);
    setInfoMessage("");
  };

  const showInfo = (message: string) => {
    setInfoMessage(message);
    setErrorMessage("");
  };

  const openManagerOverride = (request: OverrideRequest) => {
    setPendingOverride(request);
    setShowOverrideModal(true);
    setManagerEmail("");
    setManagerPin("");
    setOverrideError("");
  };

  const closeManagerOverride = () => {
    setShowOverrideModal(false);
    setPendingOverride(null);
    setManagerEmail("");
    setManagerPin("");
    setOverrideError("");
  };

  const applyOverrideAction = (request: OverrideRequest) => {
    if (request.action === "high-discount") {
      setDiscount(request.pendingDiscount ?? 0);
      showInfo("Manager override approved for custom discount.");
      return;
    }

    if (request.action === "remove-item") {
      if (request.pendingItemId) {
        setCart((currentCart) =>
          currentCart.filter((item) => item.id !== request.pendingItemId),
        );
      }
      showInfo("Manager override approved. Item removed from cart.");
      return;
    }

    if (request.action === "void-cart") {
      setCart([]);
      setDiscount(0);
      setSelectedCustomer("");
      setPaymentAmount("");
      showInfo("Manager override approved. Current cart voided.");
      return;
    }

    if (request.action === "open-drawer") {
      showInfo("Manager override approved. Cash drawer opened.");
      return;
    }

    if (request.action === "refund") {
      showInfo(
        "Manager override approved. Proceed with return/refund according to your refund SOP.",
      );
    }
  };

  const submitManagerOverride = async () => {
    if (!pendingOverride) return;

    if (!managerEmail || !managerPin) {
      setOverrideError("Manager email and PIN are required.");
      return;
    }

    setIsOverrideSubmitting(true);
    setOverrideError("");

    try {
      const approved = await verifyManagerOverride(
        managerEmail.trim(),
        managerPin.trim(),
      );

      if (!approved) {
        setOverrideError("Manager approval failed. Check email and PIN.");
        return;
      }

      applyOverrideAction(pendingOverride);
      closeManagerOverride();
    } catch (error) {
      setOverrideError(
        error instanceof Error
          ? error.message
          : "Unable to verify manager override.",
      );
    } finally {
      setIsOverrideSubmitting(false);
    }
  };

  const stopCameraScanner = () => {
    hasCameraDetectionRef.current = false;

    if (zxingControlsRef.current) {
      zxingControlsRef.current.stop();
      zxingControlsRef.current = null;
    }

    if (zxingReaderRef.current) {
      const reader = zxingReaderRef.current as {
        reset?: () => void;
        stopContinuousDecode?: () => void;
      };
      reader.reset?.();
      reader.stopContinuousDecode?.();
      zxingReaderRef.current = null;
    }

    if (cameraAnimationFrameRef.current) {
      cancelAnimationFrame(cameraAnimationFrameRef.current);
      cameraAnimationFrameRef.current = null;
    }

    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }

    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!showCameraScannerModal) {
      stopCameraScanner();
      setIsCameraInitializing(false);
      return;
    }

    const setupCameraScanner = async () => {
      setCameraError("");
      setIsCameraInitializing(true);
      hasCameraDetectionRef.current = false;

      const BarcodeDetectorCtor = (
        window as Window & {
          BarcodeDetector?: new (options?: { formats?: string[] }) => {
            detect: (
              source: CanvasImageSource,
            ) => Promise<Array<{ rawValue?: string }>>;
          };
        }
      ).BarcodeDetector;

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Camera access is not supported on this browser/device.",
        );
        setIsCameraInitializing(false);
        return;
      }

      try {
        if (!cameraVideoRef.current) {
          setCameraError("Could not initialize camera preview.");
          setIsCameraInitializing(false);
          return;
        }

        if (!BarcodeDetectorCtor) {
          const { BrowserMultiFormatReader } = await import("@zxing/browser");
          const reader = new BrowserMultiFormatReader();
          zxingReaderRef.current = reader;

          const controls = await reader.decodeFromVideoDevice(
            undefined,
            cameraVideoRef.current,
            (result) => {
              if (hasCameraDetectionRef.current || !result) return;

              const raw = result.getText().trim();
              if (!raw) return;

              hasCameraDetectionRef.current = true;
              handleBarcodeLookup(raw);
              setShowCameraScannerModal(false);
            },
          );

          zxingControlsRef.current = controls;
          setIsCameraInitializing(false);
          return;
        }

        const detector = new BarcodeDetectorCtor({
          formats: [
            "ean_13",
            "ean_8",
            "upc_a",
            "upc_e",
            "code_128",
            "code_39",
            "itf",
            "qr_code",
          ],
        });

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
          },
          audio: false,
        });

        cameraStreamRef.current = stream;

        cameraVideoRef.current.srcObject = stream;
        await cameraVideoRef.current.play();

        setIsCameraInitializing(false);

        const scanFrame = async () => {
          if (!showCameraScannerModal || hasCameraDetectionRef.current) return;

          try {
            if (
              cameraVideoRef.current &&
              cameraVideoRef.current.readyState >= 2
            ) {
              const detected = await detector.detect(cameraVideoRef.current);
              const raw = detected
                .find((item) => item.rawValue?.trim())
                ?.rawValue?.trim();

              if (raw) {
                hasCameraDetectionRef.current = true;
                handleBarcodeLookup(raw);
                setShowCameraScannerModal(false);
                return;
              }
            }
          } catch {
            // Ignore intermittent detector errors during camera warmup.
          }

          cameraAnimationFrameRef.current = requestAnimationFrame(scanFrame);
        };

        cameraAnimationFrameRef.current = requestAnimationFrame(scanFrame);
      } catch (error) {
        setCameraError(
          error instanceof Error
            ? error.message
            : "Unable to access camera for barcode scanning.",
        );
        setIsCameraInitializing(false);
      }
    };

    setupCameraScanner();

    return () => {
      stopCameraScanner();
    };
  }, [showCameraScannerModal, products]);

  const handleBarcodeLookup = (barcodeValue: string) => {
    const normalized = barcodeValue.trim().toLowerCase();
    if (!normalized) return;

    const matchedProduct = products.find(
      (product) => product.barcode?.trim().toLowerCase() === normalized,
    );

    if (!matchedProduct) {
      showError(`No product found for barcode: ${barcodeValue.trim()}`);
      return;
    }

    addToCart(matchedProduct);
    setSearchTerm("");
    setErrorMessage("");
  };

  useEffect(() => {
    const handleScannerKeydown = (event: KeyboardEvent) => {
      if (showCheckoutModal || successReceipt) return;

      const now = Date.now();
      if (
        scannerLastKeyAtRef.current &&
        now - scannerLastKeyAtRef.current > 1200
      ) {
        scannerBufferRef.current = "";
        scannerStartedAtRef.current = null;
      }

      if (event.key === "Enter") {
        const startedAt = scannerStartedAtRef.current;
        const scannedValue = scannerBufferRef.current;
        const duration = startedAt ? now - startedAt : Number.MAX_SAFE_INTEGER;

        if (scannedValue.length >= 4 && duration <= 1000) {
          event.preventDefault();
          handleBarcodeLookup(scannedValue);
        }

        scannerBufferRef.current = "";
        scannerStartedAtRef.current = null;
        scannerLastKeyAtRef.current = null;
        return;
      }

      if (event.key.length === 1) {
        if (!scannerStartedAtRef.current) {
          scannerStartedAtRef.current = now;
        }
        scannerLastKeyAtRef.current = now;
        scannerBufferRef.current += event.key;

        if (scannerBufferRef.current.length > 80) {
          scannerBufferRef.current = scannerBufferRef.current.slice(-80);
        }
      }
    };

    window.addEventListener("keydown", handleScannerKeydown);
    return () => {
      window.removeEventListener("keydown", handleScannerKeydown);
    };
  }, [products, showCheckoutModal, successReceipt]);

  const addToCart = (product: Product) => {
    const existingItem = cart.find((item) => item.id === product.id);

    if (existingItem) {
      if (existingItem.quantity < product.stock_quantity) {
        setCart(
          cart.map((item) =>
            item.id === product.id
              ? {
                  ...item,
                  quantity: item.quantity + 1,
                  subtotal: (item.quantity + 1) * item.price,
                }
              : item,
          ),
        );
      } else {
        showError("Not enough stock available for this product.");
      }
      return;
    }

    setCart([
      ...cart,
      {
        ...product,
        quantity: 1,
        subtotal: product.price,
      },
    ]);
  };

  const updateQuantity = (id: string, newQuantity: number) => {
    const item = cart.find((cartItem) => cartItem.id === id);
    if (!item) return;

    if (newQuantity <= 0) {
      requestRemoveFromCart(id);
      return;
    }

    if (newQuantity > item.stock_quantity) {
      showError("Requested quantity exceeds available stock.");
      return;
    }

    setCart(
      cart.map((cartItem) =>
        cartItem.id === id
          ? {
              ...cartItem,
              quantity: newQuantity,
              subtotal: newQuantity * cartItem.price,
            }
          : cartItem,
      ),
    );
  };

  const requestRemoveFromCart = (id: string) => {
    if (role === "cashier") {
      openManagerOverride({
        action: "remove-item",
        pendingItemId: id,
      });
      return;
    }

    setCart((currentCart) => currentCart.filter((item) => item.id !== id));
  };

  const handleDiscountInput = (rawValue: string) => {
    const parsed = Number.parseFloat(rawValue);
    const normalized = Number.isFinite(parsed)
      ? Math.max(0, Math.min(100, parsed))
      : 0;

    if (
      role === "cashier" &&
      normalized > CASHIER_MAX_DISCOUNT_WITHOUT_OVERRIDE
    ) {
      openManagerOverride({
        action: "high-discount",
        pendingDiscount: normalized,
      });
      return;
    }

    setDiscount(normalized);
    setInfoMessage("");
  };

  const handleVoidCart = () => {
    if (cart.length === 0) return;

    if (role === "cashier") {
      openManagerOverride({ action: "void-cart" });
      return;
    }

    setCart([]);
    setDiscount(0);
    setSelectedCustomer("");
    setPaymentAmount("");
  };

  const handleOpenCashDrawer = () => {
    if (role === "cashier") {
      openManagerOverride({ action: "open-drawer" });
      return;
    }

    showInfo("Cash drawer opened.");
  };

  const handleRefundRequest = () => {
    if (role === "cashier") {
      openManagerOverride({ action: "refund" });
      return;
    }

    showInfo("Proceed with return/refund according to your refund SOP.");
  };

  const getOverridePrompt = (action: OverrideAction | undefined) => {
    switch (action) {
      case "high-discount":
        return {
          title: "Approve Manual Discount",
          description:
            "A cashier requested a manual discount above the allowed threshold.",
        };
      case "remove-item":
        return {
          title: "Approve Item Removal",
          description:
            "A cashier requested to delete an item that was already scanned.",
        };
      case "void-cart":
        return {
          title: "Approve Cart Void",
          description:
            "A cashier requested to void the active transaction cart.",
        };
      case "refund":
        return {
          title: "Approve Refund / Return",
          description: "A cashier requested permission to process a refund.",
        };
      case "open-drawer":
        return {
          title: "Approve Cash Drawer Access",
          description:
            "A cashier requested to open the cash drawer outside a normal sale.",
        };
      default:
        return {
          title: "Manager Override Required",
          description: "Manager approval is required to continue.",
        };
    }
  };

  const calculateTotals = () => {
    const subtotal = cart.reduce((sum, item) => sum + item.subtotal, 0);
    const taxRate = 0.1;
    const taxAmount = subtotal * taxRate;
    const discountAmount = (subtotal * discount) / 100;
    const total = subtotal + taxAmount - discountAmount;

    return { subtotal, taxAmount, discountAmount, total };
  };

  const handleCheckout = () => {
    if (cart.length === 0) {
      showError("Your cart is empty.");
      return;
    }

    setErrorMessage("");
    setShowCheckoutModal(true);
  };

  const openPaystackCheckout = async (
    totalAmount: number,
    saleId: string,
    selectedMethod: "card" | "mobile",
    currency: string,
  ): Promise<string> => {
    if (!paystackPublicKey) {
      throw new Error(
        "Paystack public key is missing. Set VITE_PAYSTACK_PUBLIC_KEY in your environment.",
      );
    }

    if (!isPaystackReady || !window.PaystackPop) {
      throw new Error("Paystack is still loading. Please wait a moment.");
    }

    return new Promise((resolve, reject) => {
      const reference = `pay_${saleId}_${Date.now()}`;
      const paystackChannels =
        selectedMethod === "mobile" ? ["mobile_money"] : ["card"];
      const handler = window.PaystackPop?.setup({
        key: paystackPublicKey,
        email: user?.email || "customer@pos.local",
        amount: Math.round(totalAmount * 100),
        currency,
        ref: reference,
        channels: paystackChannels,
        metadata: {
          custom_fields: [
            {
              display_name: "Sale ID",
              variable_name: "sale_id",
              value: saleId,
            },
            {
              display_name: "Preferred Method",
              variable_name: "preferred_method",
              value: selectedMethod,
            },
            {
              display_name: "Paystack Channel",
              variable_name: "paystack_channel",
              value: paystackChannels[0],
            },
          ],
        },
        callback: (response) => {
          if (response.reference) {
            resolve(response.reference);
            return;
          }
          reject(new Error("No payment reference returned by Paystack."));
        },
        onClose: () => {
          reject(
            new Error(
              selectedMethod === "mobile"
                ? "Mobile money payment was not completed. If Paystack showed 'No active channel', enable Mobile Money for this currency in your Paystack dashboard."
                : "Card payment was not completed. If Paystack showed 'No active channel', enable Card for this currency in your Paystack dashboard.",
            ),
          );
        },
      });

      if (!handler) {
        reject(new Error("Unable to initialize Paystack checkout."));
        return;
      }

      handler.openIframe();
    });
  };

  const getEdgeFunctionErrorMessage = async (
    error: unknown,
    fallbackMessage: string,
  ): Promise<string> => {
    if (!(error instanceof Error)) {
      return fallbackMessage;
    }

    const edgeError = error as Error & { context?: Response };

    if (edgeError.context) {
      try {
        const jsonPayload = (await edgeError.context
          .clone()
          .json()) as { error?: string; message?: string };
        if (jsonPayload?.error || jsonPayload?.message) {
          return jsonPayload.error || jsonPayload.message || fallbackMessage;
        }
      } catch {
        // Ignore JSON parse failures and continue with text parsing.
      }

      try {
        const textPayload = (await edgeError.context.clone().text()).trim();
        if (textPayload) {
          return textPayload;
        }
      } catch {
        // Ignore text parse failures and continue with default message.
      }
    }

    return edgeError.message || fallbackMessage;
  };

  const verifyPaystackPayment = async (
    saleId: string,
    totalAmount: number,
    reference: string,
    currency: string,
  ): Promise<PaystackVerificationResponse> => {
    const { data, error } = await supabase.functions.invoke(
      "process-paystack-payment",
      {
        body: {
          action: "verify",
          saleId,
          amount: totalAmount,
          reference,
          currency,
        },
      },
    );

    if (error) {
      const message = await getEdgeFunctionErrorMessage(
        error,
        "Unable to verify Paystack payment.",
      );
      throw new Error(message);
    }

    const result = (data ?? {}) as {
      error?: string;
      [key: string]: unknown;
    };

    if (result.error) {
      throw new Error(result.error);
    }

    return result as PaystackVerificationResponse;
  };

  const completeSale = async () => {
    if (!canProcessPOS) {
      showError("Only cashier accounts can process sales.");
      return;
    }

    const { subtotal, taxAmount, discountAmount, total } = calculateTotals();
    const saleNumber = `SALE-${Date.now()}`;

    if (
      paymentMethod === "cash" &&
      (!paymentAmount || parseFloat(paymentAmount) < total)
    ) {
      showError("Cash received cannot be less than total amount.");
      return;
    }

    setErrorMessage("");
    setIsCompletingSale(true);

    try {
      const { data: saleData, error: saleError } = await supabase
        .from("sales")
        .insert([
          {
            sale_number: saleNumber,
            customer_id: selectedCustomer || null,
            cashier_id: user?.id,
            subtotal,
            tax_amount: taxAmount,
            discount_amount: discountAmount,
            total_amount: total,
            payment_method: paymentMethod,
            payment_status: paymentMethod === "cash" ? "completed" : "pending",
          },
        ])
        .select()
        .single();

      if (saleError || !saleData) {
        throw new Error(saleError?.message || "Unable to create sale record.");
      }

      const salesItems = cart.map((item) => ({
        sale_id: saleData.id,
        product_id: item.id,
        product_name: item.name,
        quantity: item.quantity,
        unit_price: item.price,
        subtotal: item.subtotal,
      }));

      const { error: itemsError } = await supabase
        .from("sales_items")
        .insert(salesItems);
      if (itemsError) {
        throw new Error(itemsError.message);
      }

      let paymentStatus = "pending";
      let paymentReference = saleNumber;

      if (paymentMethod === "card" || paymentMethod === "mobile") {
        const selectedCurrency =
          paymentMethod === "mobile"
            ? paystackMobileMoneyCurrency
            : paystackCurrency;
        const reference = await openPaystackCheckout(
          total,
          saleData.id,
          paymentMethod,
          selectedCurrency,
        );
        const verification = await verifyPaystackPayment(
          saleData.id,
          total,
          reference,
          selectedCurrency,
        );

        if (verification.status !== "success") {
          throw new Error("Paystack payment was not approved.");
        }

        paymentStatus = "completed";
        paymentReference = verification.reference;
      }

      if (paymentMethod === "cash") {
        paymentStatus = "completed";
      }

      const { error: paymentError } = await supabase.from("payments").insert([
        {
          sale_id: saleData.id,
          amount: total,
          payment_method: paymentMethod,
          reference_number: paymentReference,
        },
      ]);

      if (paymentError) {
        throw new Error(paymentError.message);
      }

      const { error: updateError } = await supabase
        .from("sales")
        .update({ payment_status: paymentStatus })
        .eq("id", saleData.id);

      if (updateError) {
        throw new Error(updateError.message);
      }

      setSuccessReceipt({
        saleNumber,
        total,
        paymentStatus,
        paymentMethod,
        paymentReference,
      });

      setCart([]);
      setSelectedCustomer("");
      setDiscount(0);
      setShowCheckoutModal(false);
      setPaymentAmount("");
      fetchProducts();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "An unexpected payment issue occurred. Please try again.",
      );
    } finally {
      setIsCompletingSale(false);
    }
  };

  const filteredProducts = products.filter(
    (product) =>
      product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      product.barcode?.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const { subtotal, taxAmount, discountAmount, total } = calculateTotals();
  const change = paymentAmount ? parseFloat(paymentAmount) - total : 0;

  if (!canProcessPOS) {
    return (
      <div className="ui-page">
        <div className="ui-card p-8 text-center">
          <LockKeyhole className="mx-auto mb-3 h-10 w-10 text-slate-400" />
          <h1 className="text-2xl font-bold text-slate-900">POS restricted</h1>
          <p className="mt-2 text-slate-600">
            Manager accounts are blocked from transactional checkout to preserve
            separation of duties.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-[calc(100vh-1.5rem)] overflow-hidden rounded-3xl bg-slate-950 text-slate-100 md:h-[calc(100vh-3rem)]">
      <div className="pointer-events-none absolute -top-40 left-1/4 h-96 w-96 rounded-full bg-cyan-500/20 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[28rem] w-[28rem] rounded-full bg-emerald-500/20 blur-3xl" />

      <div className="relative z-10 grid h-full grid-cols-1 gap-6 p-4 lg:grid-cols-[1.2fr_0.8fr] lg:p-8">
        <section className="flex min-h-0 flex-col rounded-3xl border border-white/10 bg-slate-900/55 p-5 shadow-2xl backdrop-blur-xl lg:p-7">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-cyan-300">
                Live Checkout
              </p>
              <h1 className="mt-1 text-3xl font-bold text-white lg:text-4xl">
                Point of Sale Console
              </h1>
            </div>
            <div className="rounded-full border border-cyan-300/30 bg-cyan-300/10 px-4 py-2 text-xs font-semibold text-cyan-200">
              {filteredProducts.length} products ready
            </div>
          </div>

          {errorMessage && (
            <div className="mb-4 rounded-2xl border border-rose-400/40 bg-rose-500/15 px-4 py-3 text-sm text-rose-100">
              {errorMessage}
            </div>
          )}

          {infoMessage && (
            <div className="mb-4 rounded-2xl border border-emerald-300/40 bg-emerald-500/15 px-4 py-3 text-sm text-emerald-100">
              {infoMessage}
            </div>
          )}

          <div className="relative mb-6">
            <Search className="absolute left-4 top-3.5 h-5 w-5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by product name or barcode"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleBarcodeLookup(searchTerm);
                }
              }}
              className="w-full rounded-2xl border border-white/10 bg-black/30 py-3 pl-12 pr-4 text-slate-100 outline-none ring-cyan-400/60 transition placeholder:text-slate-400 focus:ring"
            />
          </div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-cyan-200/80">
              Scan barcode with scanner + Enter, or use camera scan.
            </p>
            <button
              onClick={() => {
                setCameraError("");
                setShowCameraScannerModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-300/40 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
            >
              <ScanLine className="h-4 w-4" />
              <span>Scan With Camera</span>
            </button>
          </div>

          <div className="soft-scrollbar min-h-0 flex-1 overflow-auto pr-1">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((product) => (
                <button
                  key={product.id}
                  onClick={() => addToCart(product)}
                  className="group rounded-2xl border border-white/10 bg-slate-950/45 p-4 text-left transition hover:-translate-y-1 hover:border-cyan-300/50 hover:bg-slate-900"
                >
                  <h3 className="line-clamp-2 font-semibold text-white">
                    {product.name}
                  </h3>
                  <p className="mt-2 text-2xl font-bold text-cyan-300">
                    GHc {product.price.toFixed(2)}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Stock {product.stock_quantity}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside className="flex min-h-0 flex-col rounded-3xl border border-white/10 bg-gradient-to-b from-slate-900/80 to-slate-950 p-5 shadow-2xl backdrop-blur lg:p-7">
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-6 w-6 text-cyan-300" />
              <h2 className="text-2xl font-bold text-white">Cart</h2>
            </div>
            <Sparkles className="h-5 w-5 text-emerald-300" />
          </div>

          <div className="mb-4">
            <label className="mb-2 block text-xs uppercase tracking-[0.14em] text-slate-400">
              Customer
            </label>
            <select
              value={selectedCustomer}
              onChange={(e) => setSelectedCustomer(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-slate-100 outline-none ring-cyan-400/60 transition focus:ring"
            >
              <option value="">Walk-in Customer</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} {customer.phone ? `(${customer.phone})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="soft-scrollbar mb-4 min-h-0 flex-1 space-y-3 overflow-auto pr-1">
            {cart.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/20 px-4 py-10 text-center text-slate-400">
                <ShoppingCart className="mx-auto mb-2 h-10 w-10" />
                <p>Cart is empty</p>
              </div>
            ) : (
              cart.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-white/10 bg-black/25 p-3"
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <h4 className="text-sm font-semibold text-white">
                      {item.name}
                    </h4>
                    <button
                      onClick={() => requestRemoveFromCart(item.id)}
                      className="rounded-lg p-1 text-rose-300 transition hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          updateQuantity(item.id, item.quantity - 1)
                        }
                        className="rounded-lg bg-white/10 p-1 transition hover:bg-white/20"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-7 text-center text-sm font-medium">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() =>
                          updateQuantity(item.id, item.quantity + 1)
                        }
                        className="rounded-lg bg-white/10 p-1 transition hover:bg-white/20"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                    <span className="text-sm font-bold text-cyan-300">
                      GHc {item.subtotal.toFixed(2)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-3 border-t border-white/10 pt-4">
            <div>
              <label className="mb-2 block text-xs uppercase tracking-[0.14em] text-slate-400">
                Discount %
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={discount}
                onChange={(e) => handleDiscountInput(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-400/60 transition focus:ring"
              />
              <p className="mt-2 text-xs text-slate-400">
                Discounts above {CASHIER_MAX_DISCOUNT_WITHOUT_OVERRIDE}% require
                manager override.
              </p>
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between text-slate-300">
                <span>Subtotal</span>
                <span>GHc {subtotal.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Tax (10%)</span>
                <span>GHc {taxAmount.toFixed(2)}</span>
              </div>
              {discount > 0 && (
                <div className="flex items-center justify-between text-emerald-300">
                  <span>Discount ({discount}%)</span>
                  <span>-GHc {discountAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-white/10 pt-2 text-lg font-bold text-white">
                <span>Total</span>
                <span>GHc {total.toFixed(2)}</span>
              </div>
            </div>

            <button
              onClick={handleCheckout}
              disabled={cart.length === 0}
              className="w-full rounded-2xl bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-500 px-4 py-3 font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Open Checkout
            </button>

            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
              <button
                onClick={handleVoidCart}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-300/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/20"
              >
                <CircleOff className="h-4 w-4" />
                <span>Void Cart</span>
              </button>
              <button
                onClick={handleRefundRequest}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-300/40 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/20"
              >
                <Undo2 className="h-4 w-4" />
                <span>Refund / Return</span>
              </button>
              <button
                onClick={handleOpenCashDrawer}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-300/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/20"
              >
                <LockKeyhole className="h-4 w-4" />
                <span>Open Drawer</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {showCameraScannerModal && (
        <div
          className="fixed inset-0 z-[55] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          onClick={() => setShowCameraScannerModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-cyan-300/20 bg-slate-950 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-white">Scan Barcode</h3>
            <p className="mt-1 text-sm text-slate-400">
              Align the product barcode inside the frame.
            </p>

            <div className="relative mt-4 overflow-hidden rounded-2xl border border-white/10 bg-black">
              <video
                ref={cameraVideoRef}
                className="h-[320px] w-full object-cover"
                autoPlay
                playsInline
                muted
              />
              <div className="pointer-events-none absolute inset-0 border-[3px] border-cyan-400/40" />
              {isCameraInitializing && (
                <div className="absolute inset-0 grid place-items-center bg-slate-950/60 text-sm text-cyan-200">
                  Initializing camera...
                </div>
              )}
            </div>

            {cameraError && (
              <div className="mt-4 rounded-xl border border-rose-300/30 bg-rose-500/15 px-3 py-2 text-sm text-rose-200">
                {cameraError}
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <button
                onClick={() => setShowCameraScannerModal(false)}
                className="rounded-xl border border-white/20 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/10"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showOverrideModal && pendingOverride && (
        <div
          className="fixed inset-0 z-[58] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={closeManagerOverride}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-950 p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-white">
              {getOverridePrompt(pendingOverride.action).title}
            </h3>
            <p className="mt-1 text-sm text-slate-400">
              {getOverridePrompt(pendingOverride.action).description}
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs uppercase tracking-[0.12em] text-slate-400">
                  Manager Email
                </label>
                <input
                  type="email"
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-400/60 transition focus:ring"
                  value={managerEmail}
                  onChange={(event) => setManagerEmail(event.target.value)}
                  placeholder="manager@store.com"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs uppercase tracking-[0.12em] text-slate-400">
                  Manager PIN
                </label>
                <input
                  type="password"
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-100 outline-none ring-cyan-400/60 transition focus:ring"
                  value={managerPin}
                  onChange={(event) => setManagerPin(event.target.value)}
                  placeholder="Enter manager PIN"
                />
              </div>
            </div>

            {overrideError && (
              <div className="mt-3 rounded-xl border border-rose-300/30 bg-rose-500/15 px-3 py-2 text-sm text-rose-200">
                {overrideError}
              </div>
            )}

            <div className="mt-5 flex gap-3">
              <button
                onClick={closeManagerOverride}
                disabled={isOverrideSubmitting}
                className="flex-1 rounded-xl border border-white/20 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                onClick={submitManagerOverride}
                disabled={isOverrideSubmitting}
                className="flex-1 rounded-xl bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isOverrideSubmitting ? "Verifying..." : "Approve"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCheckoutModal && !successReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => {
            if (isCompletingSale) return;
            setShowCheckoutModal(false);
            setPaymentAmount("");
            setErrorMessage("");
          }}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-white/10 bg-slate-950 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-2xl font-bold text-white">Complete Payment</h2>
            <p className="mt-1 text-sm text-slate-400">
              Choose method and finish this sale.
            </p>

            <div className="mt-6 grid grid-cols-3 gap-2">
              <button
                onClick={() => setPaymentMethod("cash")}
                className={`rounded-xl border p-3 text-center transition ${
                  paymentMethod === "cash"
                    ? "border-emerald-300 bg-emerald-500/20 text-emerald-200"
                    : "border-white/10 bg-white/5 text-slate-300"
                }`}
              >
                <Banknote className="mx-auto mb-1 h-5 w-5" />
                <span className="text-xs">Cash</span>
              </button>
              <button
                onClick={() => setPaymentMethod("card")}
                className={`rounded-xl border p-3 text-center transition ${
                  paymentMethod === "card"
                    ? "border-cyan-300 bg-cyan-500/20 text-cyan-100"
                    : "border-white/10 bg-white/5 text-slate-300"
                }`}
              >
                <CreditCard className="mx-auto mb-1 h-5 w-5" />
                <span className="text-xs">Card</span>
              </button>
              <button
                onClick={() => setPaymentMethod("mobile")}
                className={`rounded-xl border p-3 text-center transition ${
                  paymentMethod === "mobile"
                    ? "border-violet-300 bg-violet-500/20 text-violet-100"
                    : "border-white/10 bg-white/5 text-slate-300"
                }`}
              >
                <Smartphone className="mx-auto mb-1 h-5 w-5" />
                <span className="text-xs">Mobile Money</span>
              </button>
            </div>

            {paymentMethod === "cash" && (
              <div className="mt-5">
                <label className="mb-2 block text-xs uppercase tracking-[0.14em] text-slate-400">
                  Amount Received
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-slate-100 outline-none ring-cyan-400/60 transition focus:ring"
                  placeholder="0.00"
                />
                {change >= 0 && paymentAmount && (
                  <p className="mt-2 text-sm text-emerald-300">
                    Change: GHc {change.toFixed(2)}
                  </p>
                )}
              </div>
            )}

            {(paymentMethod === "card" || paymentMethod === "mobile") && (
              <div className="mt-4 rounded-2xl border border-cyan-300/30 bg-cyan-500/10 p-4 text-sm text-cyan-100">
                <p className="font-semibold">Paystack secure checkout</p>
                <p className="mt-1 text-cyan-50/90">
                  {paymentMethod === "card"
                    ? "Card payment is processed in a secure Paystack pop-up."
                    : "Mobile money authorization is handled in the Paystack pop-up."}
                </p>
                <p className="mt-1 text-xs text-cyan-200/90">
                  Currency:{" "}
                  {paymentMethod === "mobile"
                    ? paystackMobileMoneyCurrency
                    : paystackCurrency}
                  . If Paystack says "No active channel", enable channels for
                  this currency in your Paystack dashboard.
                </p>
                {!isPaystackReady && (
                  <p className="mt-2 text-xs text-amber-200">
                    Loading Paystack script...
                  </p>
                )}
              </div>
            )}

            <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="flex items-center justify-between text-lg font-bold text-white">
                <span>Total Amount</span>
                <span>GHc {total.toFixed(2)}</span>
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => {
                  setShowCheckoutModal(false);
                  setPaymentAmount("");
                  setErrorMessage("");
                }}
                disabled={isCompletingSale}
                className="flex-1 rounded-xl border border-white/20 px-4 py-2.5 text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                onClick={completeSale}
                disabled={
                  isCompletingSale ||
                  (paymentMethod === "cash"
                    ? !paymentAmount || parseFloat(paymentAmount) < total
                    : false) ||
                  ((paymentMethod === "card" || paymentMethod === "mobile") &&
                    !isPaystackReady)
                }
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-blue-500 to-emerald-500 px-4 py-2.5 font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isCompletingSale ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Processing</span>
                  </>
                ) : (
                  <span>
                    {paymentMethod === "cash"
                      ? "Complete Sale"
                      : paymentMethod === "card"
                        ? "Pay With Card"
                        : "Pay With Mobile Money"}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {successReceipt && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/90 p-4"
          onClick={() => {
            setSuccessReceipt(null);
            setErrorMessage("");
          }}
        >
          <div
            className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-emerald-300/25 bg-slate-900 p-8 shadow-[0_0_120px_rgba(16,185,129,0.35)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(16,185,129,0.28),transparent_45%),radial-gradient(circle_at_bottom_left,_rgba(59,130,246,0.28),transparent_45%)]" />
            <div className="relative z-10 text-center">
              <CheckCircle2 className="mx-auto h-16 w-16 text-emerald-300" />
              <p className="mt-4 text-xs uppercase tracking-[0.22em] text-emerald-200">
                Payment Completed
              </p>
              <h3 className="mt-2 text-4xl font-bold text-white">
                Transaction Approved
              </h3>
              <p className="mt-2 text-slate-300">
                The order has been finalized and recorded successfully.
              </p>

              <div className="mt-6 rounded-2xl border border-white/15 bg-black/20 p-4 text-left">
                <div className="flex justify-between py-1 text-sm text-slate-200">
                  <span>Sale Number</span>
                  <span className="font-semibold text-white">
                    {successReceipt.saleNumber}
                  </span>
                </div>
                <div className="flex justify-between py-1 text-sm text-slate-200">
                  <span>Amount</span>
                  <span className="font-semibold text-white">
                    GHc {successReceipt.total.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between py-1 text-sm text-slate-200">
                  <span>Method</span>
                  <span className="font-semibold capitalize text-white">
                    {successReceipt.paymentMethod === "mobile"
                      ? "Mobile Money"
                      : successReceipt.paymentMethod}
                  </span>
                </div>
                <div className="flex justify-between py-1 text-sm text-slate-200">
                  <span>Status</span>
                  <span className="font-semibold capitalize text-emerald-200">
                    {successReceipt.paymentStatus}
                  </span>
                </div>
                <div className="flex justify-between py-1 text-sm text-slate-200">
                  <span>Reference</span>
                  <span className="max-w-[13rem] truncate font-semibold text-white">
                    {successReceipt.paymentReference}
                  </span>
                </div>
              </div>

              <button
                onClick={() => {
                  setSuccessReceipt(null);
                  setErrorMessage("");
                }}
                className="mt-7 inline-flex items-center justify-center rounded-xl bg-white px-8 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-slate-200"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
