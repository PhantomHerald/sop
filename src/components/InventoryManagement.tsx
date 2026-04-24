import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import {
  AlertTriangle,
  Plus,
  Minus,
  TrendingUp,
  TrendingDown,
} from "lucide-react";

interface Product {
  id: string;
  name: string;
  stock_quantity: number;
  low_stock_threshold: number;
}

interface InventoryAdjustment {
  id: string;
  product_id: string;
  product_name: string;
  adjustment_type: string;
  quantity_change: number;
  reason: string;
  created_at: string;
}

export default function InventoryManagement() {
  const { user, role } = useAuth();
  const isManager = role === "manager";
  const [products, setProducts] = useState<Product[]>([]);
  const [adjustments, setAdjustments] = useState<InventoryAdjustment[]>([]);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [adjustmentType, setAdjustmentType] = useState<"add" | "remove">("add");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    fetchProducts();
    fetchAdjustments();
  }, []);

  const fetchProducts = async () => {
    const { data, error } = await supabase
      .from("products")
      .select("id, name, stock_quantity, low_stock_threshold")
      .eq("is_active", true)
      .order("name");

    if (!error && data) {
      setProducts(data);
    }
  };

  const fetchAdjustments = async () => {
    const { data, error } = await supabase
      .from("inventory_adjustments")
      .select(
        "id, product_id, adjustment_type, quantity_change, reason, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(50);

    if (!error && data) {
      const productIds = Array.from(new Set(data.map((row) => row.product_id)));

      const { data: productRows } = await supabase
        .from("products")
        .select("id, name")
        .in("id", productIds);

      const productNameById = new Map<string, string>(
        (productRows || []).map((product) => [product.id, product.name]),
      );

      const mappedAdjustments: InventoryAdjustment[] = data.map(
        (adjustment) => ({
          ...adjustment,
          product_name:
            productNameById.get(adjustment.product_id) || "Unknown product",
        }),
      );

      setAdjustments(mappedAdjustments);
    }
  };

  const handleAdjustment = async () => {
    if (!isManager) {
      return;
    }

    if (!selectedProduct || !quantity || !reason) {
      alert("Please fill all fields");
      return;
    }

    const quantityChange =
      adjustmentType === "add" ? parseInt(quantity) : -parseInt(quantity);

    const { error: adjustError } = await supabase
      .from("inventory_adjustments")
      .insert([
        {
          product_id: selectedProduct.id,
          adjustment_type: adjustmentType,
          quantity_change: quantityChange,
          reason,
          adjusted_by: user?.id,
        },
      ]);

    if (adjustError) {
      alert("Error recording adjustment");
      return;
    }

    const newQuantity = selectedProduct.stock_quantity + quantityChange;

    const { error: updateError } = await supabase
      .from("products")
      .update({ stock_quantity: newQuantity })
      .eq("id", selectedProduct.id);

    if (updateError) {
      alert("Error updating stock");
      return;
    }

    alert("Inventory adjusted successfully");
    setShowAdjustModal(false);
    setSelectedProduct(null);
    setQuantity("");
    setReason("");
    fetchProducts();
    fetchAdjustments();
  };

  const lowStockProducts = products.filter(
    (p) => p.stock_quantity <= p.low_stock_threshold,
  );

  return (
    <div className="ui-page">
      <h1 className="ui-title mb-6">Inventory Management</h1>

      {!isManager && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Cashiers can view stock and alerts. Inventory adjustments require
          manager permissions.
        </div>
      )}

      {lowStockProducts.length > 0 && (
        <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 p-4">
          <div className="flex items-start">
            <AlertTriangle className="mr-3 mt-0.5 h-5 w-5 text-rose-600" />
            <div>
              <h3 className="mb-2 font-semibold text-rose-800">
                Low Stock Alert
              </h3>
              <p className="mb-2 text-sm text-rose-700">
                The following products are running low on stock:
              </p>
              <ul className="space-y-1 text-sm text-rose-700">
                {lowStockProducts.map((product) => (
                  <li key={product.id}>
                    {product.name} - Only {product.stock_quantity} left
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      <div className="mb-6 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="ui-card">
          <h2 className="mb-4 text-xl font-bold text-slate-900">
            Current Stock Levels
          </h2>
          <div className="max-h-96 space-y-3 overflow-auto">
            {products.map((product) => (
              <div
                key={product.id}
                className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 p-3"
              >
                <div className="flex-1">
                  <h3 className="font-semibold text-slate-800">
                    {product.name}
                  </h3>
                  <p
                    className={`text-sm ${
                      product.stock_quantity <= product.low_stock_threshold
                        ? "text-rose-600"
                        : "text-slate-600"
                    }`}
                  >
                    Stock: {product.stock_quantity}
                  </p>
                </div>
                <button
                  disabled={!isManager}
                  onClick={() => {
                    setSelectedProduct(product);
                    setShowAdjustModal(true);
                  }}
                  className="ui-btn-primary px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Adjust
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="ui-card">
          <h2 className="mb-4 text-xl font-bold text-slate-900">
            Recent Adjustments
          </h2>
          <div className="max-h-96 space-y-3 overflow-auto">
            {adjustments.map((adjustment) => (
              <div
                key={adjustment.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50 p-3"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start space-x-2">
                    {adjustment.adjustment_type === "add" ? (
                      <TrendingUp className="mt-0.5 h-5 w-5 text-emerald-600" />
                    ) : (
                      <TrendingDown className="mt-0.5 h-5 w-5 text-rose-600" />
                    )}
                    <div>
                      <h3 className="font-semibold text-slate-800">
                        {adjustment.product_name}
                      </h3>
                      <p className="text-sm text-slate-600">
                        {adjustment.adjustment_type === "add" ? "+" : ""}
                        {adjustment.quantity_change} units
                      </p>
                      <p className="text-xs text-slate-500">
                        {adjustment.reason}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs text-slate-500">
                    {new Date(adjustment.created_at).toLocaleDateString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {showAdjustModal && selectedProduct && isManager && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => {
            setShowAdjustModal(false);
            setSelectedProduct(null);
            setQuantity("");
            setReason("");
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200/70 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="mb-4 text-2xl font-bold text-slate-900">
              Adjust Inventory
            </h2>
            <h3 className="mb-4 text-lg text-slate-700">
              {selectedProduct.name}
            </h3>
            <p className="mb-4 text-sm text-slate-600">
              Current Stock: {selectedProduct.stock_quantity}
            </p>

            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Adjustment Type
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setAdjustmentType("add")}
                    className={`p-3 border-2 rounded-lg flex items-center justify-center space-x-2 ${
                      adjustmentType === "add"
                        ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                        : "border-slate-300 text-slate-600"
                    }`}
                  >
                    <Plus className="h-5 w-5" />
                    <span>Add Stock</span>
                  </button>
                  <button
                    onClick={() => setAdjustmentType("remove")}
                    className={`p-3 border-2 rounded-lg flex items-center justify-center space-x-2 ${
                      adjustmentType === "remove"
                        ? "border-rose-500 bg-rose-50 text-rose-700"
                        : "border-slate-300 text-slate-600"
                    }`}
                  >
                    <Minus className="h-5 w-5" />
                    <span>Remove Stock</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Quantity
                </label>
                <input
                  type="number"
                  min="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="ui-input"
                  placeholder="Enter quantity"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Reason
                </label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="ui-textarea"
                  rows={3}
                  placeholder="Enter reason for adjustment"
                />
              </div>

              <div className="flex space-x-3 pt-4">
                <button
                  onClick={() => {
                    setShowAdjustModal(false);
                    setSelectedProduct(null);
                    setQuantity("");
                    setReason("");
                  }}
                  className="ui-btn-soft flex-1"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAdjustment}
                  className="ui-btn-primary flex-1"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
