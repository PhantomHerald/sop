import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import { Plus, CreditCard as Edit, Trash2, Tag } from "lucide-react";

interface Category {
  id: string;
  name: string;
  description: string;
}

export default function Settings() {
  const { role, setManagerOverridePin } = useAuth();

  const [categories, setCategories] = useState<Category[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [overridePin, setOverridePin] = useState("");
  const [pinStatus, setPinStatus] = useState("");
  const [pinError, setPinError] = useState("");
  const [formData, setFormData] = useState({
    name: "",
    description: "",
  });

  useEffect(() => {
    fetchCategories();
  }, []);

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

    if (editingCategory) {
      await supabase
        .from("categories")
        .update(formData)
        .eq("id", editingCategory.id);
    } else {
      await supabase.from("categories").insert([formData]);
    }

    setShowModal(false);
    setEditingCategory(null);
    resetForm();
    fetchCategories();
  };

  const handleEdit = (category: Category) => {
    setEditingCategory(category);
    setFormData({
      name: category.name,
      description: category.description,
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (confirm("Are you sure you want to delete this category?")) {
      await supabase.from("categories").delete().eq("id", id);
      fetchCategories();
    }
  };

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
    });
  };

  const handleSaveOverridePin = async (event: React.FormEvent) => {
    event.preventDefault();
    setPinError("");
    setPinStatus("");

    if (overridePin.trim().length < 4) {
      setPinError("PIN must be at least 4 digits.");
      return;
    }

    try {
      await setManagerOverridePin(overridePin.trim());
      setOverridePin("");
      setPinStatus("Override PIN updated successfully.");
    } catch (error) {
      setPinError(
        error instanceof Error
          ? error.message
          : "Unable to update override PIN.",
      );
    }
  };

  if (role !== "manager") {
    return (
      <div className="ui-page">
        <div className="ui-card p-8 text-center">
          <h1 className="text-2xl font-bold text-slate-900">Access denied</h1>
          <p className="mt-2 text-slate-600">
            Settings are restricted to manager accounts.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="ui-page">
      <h1 className="ui-title mb-6">Settings</h1>

      <div className="ui-card mb-6">
        <h2 className="text-xl font-bold text-slate-900">
          Manager Override PIN
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          This PIN is used to approve high-risk cashier actions such as large
          discounts and cart voids.
        </p>

        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={handleSaveOverridePin}
        >
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-700">
              New PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              minLength={4}
              className="ui-input"
              value={overridePin}
              onChange={(event) => setOverridePin(event.target.value)}
              placeholder="Enter manager PIN"
              required
            />
          </div>
          <button type="submit" className="ui-btn-primary">
            Save PIN
          </button>
        </form>

        {pinError && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {pinError}
          </div>
        )}
        {pinStatus && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {pinStatus}
          </div>
        )}
      </div>

      <div className="ui-card">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <Tag className="h-6 w-6 text-slate-700" />
            <h2 className="text-xl font-bold text-slate-900">
              Product Categories
            </h2>
          </div>
          <button
            onClick={() => {
              setEditingCategory(null);
              resetForm();
              setShowModal(true);
            }}
            className="ui-btn-primary"
          >
            <Plus className="h-5 w-5" />
            <span>Add Category</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {categories.map((category) => (
            <div
              key={category.id}
              className="rounded-xl border border-slate-200/80 bg-slate-50 p-4 transition hover:border-slate-300"
            >
              <div className="flex justify-between items-start mb-2">
                <h3 className="font-semibold text-slate-800">
                  {category.name}
                </h3>
                <div className="flex space-x-2">
                  <button
                    onClick={() => handleEdit(category)}
                    className="rounded p-1 text-slate-600 transition hover:bg-slate-100"
                  >
                    <Edit className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(category.id)}
                    className="rounded p-1 text-rose-600 transition hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {category.description && (
                <p className="text-sm text-slate-600">{category.description}</p>
              )}
            </div>
          ))}
        </div>

        {categories.length === 0 && (
          <div className="py-12 text-center text-slate-400">
            <Tag className="mx-auto mb-2 h-12 w-12 opacity-50" />
            <p>No categories yet. Add one to get started.</p>
          </div>
        )}
      </div>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => {
            setShowModal(false);
            setEditingCategory(null);
            resetForm();
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200/70 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6">
              <h2 className="mb-6 text-2xl font-bold text-slate-900">
                {editingCategory ? "Edit Category" : "Add New Category"}
              </h2>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    Category Name *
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
                    Description
                  </label>
                  <textarea
                    value={formData.description}
                    onChange={(e) =>
                      setFormData({ ...formData, description: e.target.value })
                    }
                    className="ui-textarea"
                    rows={3}
                  />
                </div>

                <div className="flex justify-end space-x-3 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowModal(false);
                      setEditingCategory(null);
                      resetForm();
                    }}
                    className="ui-btn-soft"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="ui-btn-primary">
                    {editingCategory ? "Update Category" : "Add Category"}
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
