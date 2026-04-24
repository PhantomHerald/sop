import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import { ensureGhanaProductsSeed } from "../lib/seedGhanaProducts";
import { useAuth } from "../contexts/AuthContext";
import {
  Plus,
  CreditCard as Edit,
  Trash2,
  Search,
  AlertTriangle,
} from "lucide-react";

interface Product {
  id: string;
  name: string;
  barcode: string | null;
  category_id: string | null;
  price: number;
  cost: number;
  stock_quantity: number;
  low_stock_threshold: number;
  description: string;
  is_active: boolean;
}

interface Category {
  id: string;
  name: string;
}

export default function ProductManagement() {
  const { role } = useAuth();
  const isManager = role === "manager";

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");
  const [formData, setFormData] = useState({
    name: "",
    barcode: "",
    category_id: "",
    price: "",
    cost: "",
    stock_quantity: "",
    low_stock_threshold: "10",
    description: "",
    is_active: true,
  });

  useEffect(() => {
    const loadData = async () => {
      await ensureGhanaProductsSeed();
      await Promise.all([fetchProducts(), fetchCategories()]);
    };

    loadData();
  }, []);

  const fetchProducts = async () => {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (!error && data) {
      setProducts(data);
    }
  };

  const fetchCategories = async () => {
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .order("name");

    if (!error && data) {
      setCategories(data);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isManager) {
      return;
    }

    const parsedPrice = parseFloat(formData.price);
    const parsedCost = parseFloat(formData.cost);
    const parsedStockQuantity = parseInt(formData.stock_quantity);
    const parsedLowStockThreshold = parseInt(formData.low_stock_threshold);

    if (
      Number.isNaN(parsedPrice) ||
      Number.isNaN(parsedCost) ||
      Number.isNaN(parsedStockQuantity) ||
      Number.isNaN(parsedLowStockThreshold)
    ) {
      setErrorMessage(
        "Please provide valid numeric values for price, cost and stock fields.",
      );
      return;
    }

    const normalizedBarcode = formData.barcode.trim();

    const productData = {
      name: formData.name,
      barcode: normalizedBarcode || null,
      category_id: formData.category_id || null,
      price: parsedPrice,
      cost: parsedCost,
      stock_quantity: parsedStockQuantity,
      low_stock_threshold: parsedLowStockThreshold,
      description: formData.description,
      is_active: formData.is_active,
    };

    setErrorMessage("");
    setNoticeMessage("");
    setIsSaving(true);

    try {
      if (editingProduct) {
        const { error } = await supabase
          .from("products")
          .update(productData)
          .eq("id", editingProduct.id);

        if (error) {
          throw error;
        }

        setNoticeMessage("Product updated successfully.");
      } else {
        const { error } = await supabase.from("products").insert([productData]);

        if (error) {
          throw error;
        }

        setNoticeMessage("Product added successfully.");
      }

      setShowModal(false);
      setEditingProduct(null);
      resetForm();
      await fetchProducts();
    } catch (err) {
      const maybeError = err as { code?: string; message?: string };
      const normalizedMessage = String(maybeError?.message || "").toLowerCase();

      if (
        maybeError?.code === "23505" &&
        (normalizedMessage.includes("barcode") ||
          normalizedMessage.includes("products_barcode_key") ||
          normalizedMessage.includes("products_manager_barcode_unique"))
      ) {
        setErrorMessage(
          "A product with this barcode already exists in your store. Use a different barcode or leave barcode empty.",
        );
      } else {
        setErrorMessage(maybeError?.message || "Unable to save product.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = (product: Product) => {
    setErrorMessage("");
    setNoticeMessage("");
    setEditingProduct(product);
    setFormData({
      name: product.name,
      barcode: product.barcode || "",
      category_id: product.category_id || "",
      price: product.price.toString(),
      cost: product.cost.toString(),
      stock_quantity: product.stock_quantity.toString(),
      low_stock_threshold: product.low_stock_threshold.toString(),
      description: product.description,
      is_active: product.is_active,
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!isManager) {
      return;
    }

    if (confirm("Are you sure you want to delete this product?")) {
      await supabase.from("products").delete().eq("id", id);
      setNoticeMessage("Product deleted.");
      setErrorMessage("");
      fetchProducts();
    }
  };

  const resetForm = () => {
    setFormData({
      name: "",
      barcode: "",
      category_id: "",
      price: "",
      cost: "",
      stock_quantity: "",
      low_stock_threshold: "10",
      description: "",
      is_active: true,
    });
  };

  const filteredProducts = products.filter(
    (product) =>
      product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      product.barcode?.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  return (
    <div className="ui-page">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="ui-title">Product Management</h1>
          <p className="ui-subtitle mt-1">
            Curate catalog, pricing and stock thresholds.
          </p>
        </div>
        <button
          disabled={!isManager}
          onClick={() => {
            setErrorMessage("");
            setNoticeMessage("");
            setEditingProduct(null);
            resetForm();
            setShowModal(true);
          }}
          className="ui-btn-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-5 w-5" />
          <span>Add Product</span>
        </button>
      </div>

      {!isManager && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Cashier access is view-only. Product pricing and catalog updates
          require manager permissions.
        </div>
      )}

      {errorMessage && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMessage}
        </div>
      )}

      {noticeMessage && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {noticeMessage}
        </div>
      )}

      <div className="ui-card mb-6">
        <div className="relative">
          <Search className="absolute left-3 top-3 h-5 w-5 text-slate-400" />
          <input
            type="text"
            placeholder="Search products by name or barcode..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="ui-input pl-10"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filteredProducts.map((product) => (
          <div
            key={product.id}
            className="rounded-2xl border border-slate-200/80 bg-white/90 p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="mb-4 flex items-start justify-between">
              <div className="flex-1">
                <h3 className="text-lg font-semibold text-slate-900">
                  {product.name}
                </h3>
                {product.barcode && (
                  <p className="text-sm text-slate-500">
                    Barcode: {product.barcode}
                  </p>
                )}
              </div>
              <div className="flex space-x-2">
                {isManager && (
                  <>
                    <button
                      onClick={() => handleEdit(product)}
                      className="rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Edit className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(product.id)}
                      className="rounded-lg p-2 text-rose-600 transition hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Price:</span>
                <span className="font-semibold">
                  GH₵{product.price.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Stock:</span>
                <span
                  className={`font-semibold ${
                    product.stock_quantity <= product.low_stock_threshold
                      ? "text-rose-600"
                      : "text-emerald-600"
                  }`}
                >
                  {product.stock_quantity}
                  {product.stock_quantity <= product.low_stock_threshold && (
                    <AlertTriangle className="ml-1 inline h-4 w-4" />
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status:</span>
                <span
                  className={`rounded px-2 py-1 text-xs font-semibold ${
                    product.is_active
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {product.is_active ? "Active" : "Inactive"}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {showModal && isManager && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => {
            setShowModal(false);
            setEditingProduct(null);
            resetForm();
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200/70 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6">
              <h2 className="mb-6 text-2xl font-bold text-slate-900">
                {editingProduct ? "Edit Product" : "Add New Product"}
              </h2>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Product Name *
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) =>
                        setFormData({ ...formData, name: e.target.value })
                      }
                      className="ui-input"
                      required
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Barcode
                    </label>
                    <input
                      type="text"
                      value={formData.barcode}
                      onChange={(e) =>
                        setFormData({ ...formData, barcode: e.target.value })
                      }
                      className="ui-input"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Category
                    </label>
                    <select
                      value={formData.category_id}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          category_id: e.target.value,
                        })
                      }
                      className="ui-select"
                    >
                      <option value="">Select Category</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Price *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.price}
                      onChange={(e) =>
                        setFormData({ ...formData, price: e.target.value })
                      }
                      className="ui-input"
                      required
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Cost *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.cost}
                      onChange={(e) =>
                        setFormData({ ...formData, cost: e.target.value })
                      }
                      className="ui-input"
                      required
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Stock Quantity *
                    </label>
                    <input
                      type="number"
                      value={formData.stock_quantity}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          stock_quantity: e.target.value,
                        })
                      }
                      className="ui-input"
                      required
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Low Stock Threshold *
                    </label>
                    <input
                      type="number"
                      value={formData.low_stock_threshold}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          low_stock_threshold: e.target.value,
                        })
                      }
                      className="ui-input"
                      required
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Description
                    </label>
                    <textarea
                      value={formData.description}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          description: e.target.value,
                        })
                      }
                      className="ui-textarea"
                      rows={3}
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="flex items-center space-x-2">
                      <input
                        type="checkbox"
                        checked={formData.is_active}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            is_active: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded text-slate-900"
                      />
                      <span className="text-sm font-medium text-slate-700">
                        Active Product
                      </span>
                    </label>
                  </div>
                </div>

                <div className="flex justify-end space-x-3 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowModal(false);
                      setEditingProduct(null);
                      resetForm();
                    }}
                    className="ui-btn-soft"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="ui-btn-primary"
                    disabled={isSaving}
                  >
                    {isSaving
                      ? "Saving..."
                      : editingProduct
                        ? "Update Product"
                        : "Add Product"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
