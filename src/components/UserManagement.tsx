import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import {
  Plus,
  UserCog,
  UserMinus,
  UserCheck,
  KeyRound,
  Trash2,
  CreditCard as Edit,
} from "lucide-react";

interface CashierProfile {
  id: string;
  email: string;
  full_name: string;
  shift_assignment: string;
  is_active: boolean;
  created_at: string;
}

interface CashierFormState {
  email: string;
  password: string;
  full_name: string;
  shift_assignment: string;
  is_active: boolean;
}

const initialFormState: CashierFormState = {
  email: "",
  password: "",
  full_name: "",
  shift_assignment: "",
  is_active: true,
};

export default function UserManagement() {
  const { role } = useAuth();
  const [cashiers, setCashiers] = useState<CashierProfile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingCashier, setEditingCashier] = useState<CashierProfile | null>(
    null,
  );
  const [formState, setFormState] =
    useState<CashierFormState>(initialFormState);
  const [notice, setNotice] = useState<string>("");
  const [error, setError] = useState<string>("");

  const toFunctionErrorMessage = (err: unknown, fallback: string) => {
    if (err instanceof Error) {
      const maybeResponse = (err as { context?: Response }).context;
      if (maybeResponse) {
        return fallback;
      }

      const normalized = err.message.toLowerCase();
      if (
        normalized.includes("failed to fetch") ||
        normalized.includes("failed to send a request") ||
        normalized.includes("network")
      ) {
        return "Unable to reach cashier service. Deploy Supabase Edge Function manage-cashiers and verify your network connection.";
      }
      return err.message;
    }

    return fallback;
  };

  const isInvalidJwtInvokeError = async (err: unknown) => {
    if (err instanceof Error) {
      const normalized = err.message.toLowerCase();
      if (
        normalized.includes("invalid jwt") ||
        normalized.includes("unauthorized") ||
        normalized.includes("401")
      ) {
        return true;
      }
    }

    if (
      err &&
      typeof err === "object" &&
      "context" in err &&
      (err as { context?: Response }).context instanceof Response
    ) {
      const response = (err as { context: Response }).context;

      if (response.status === 401) {
        return true;
      }

      try {
        const payload = (await response.clone().json()) as {
          message?: string;
          error?: string;
          code?: number;
        };

        if (payload.code === 401) {
          return true;
        }

        const combined = `${payload.message || ""} ${payload.error || ""}`
          .trim()
          .toLowerCase();

        if (
          combined.includes("invalid jwt") ||
          combined.includes("unauthorized")
        ) {
          return true;
        }
      } catch {
        // ignore parsing failure
      }

      try {
        const rawText = (await response.clone().text()).toLowerCase();
        return (
          rawText.includes("invalid jwt") || rawText.includes("unauthorized")
        );
      } catch {
        // ignore parsing failure
      }
    }

    return false;
  };

  const isAuthInvokeError = async (err: unknown) => {
    return isInvalidJwtInvokeError(err);
  };

  useEffect(() => {
    if (role === "manager") {
      void fetchCashiers();
    }
  }, [role]);

  const fetchCashiers = async () => {
    setError("");

    try {
      const result = (await callManageCashiersFunction({
        action: "list",
      })) as {
        cashiers?: CashierProfile[];
      };

      setCashiers(result.cashiers || []);
    } catch (fetchError) {
      setError(
        toFunctionErrorMessage(fetchError, "Unable to fetch cashier accounts."),
      );
    }
  };

  const callManageCashiersFunction = async (
    payload: Record<string, unknown>,
  ) => {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const supabaseKey =
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      throw new Error("Missing Supabase environment variables.");
    }

    const invoke = async (accessToken: string) => {
      const response = await fetch(
        `${supabaseUrl}/functions/v1/manage-cashiers`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            apikey: supabaseKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      const responseData = (await response.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        [key: string]: unknown;
      };

      if (!response.ok) {
        throw new Error(
          responseData.error ||
            responseData.message ||
            `Cashier action failed (${response.status}).`,
        );
      }

      return responseData;
    };

    const {
      data: { session: initialSession },
    } = await supabase.auth.getSession();

    let accessToken = initialSession?.access_token;

    if (!accessToken) {
      const { data: refreshedData, error } =
        await supabase.auth.refreshSession();
      if (error || !refreshedData.session?.access_token) {
        throw new Error("Your session expired. Please sign in again.");
      }
      accessToken = refreshedData.session.access_token;
    }

    let result: {
      error?: string;
      [key: string]: unknown;
    };

    try {
      result = await invoke(accessToken);
    } catch (invokeError) {
      if (!(await isAuthInvokeError(invokeError))) {
        throw invokeError;
      }

      const { data: refreshedData, error } =
        await supabase.auth.refreshSession();
      if (error || !refreshedData.session?.access_token) {
        throw new Error("Your session expired. Please sign in again.");
      }

      result = await invoke(refreshedData.session.access_token);
    }

    if (result.error) {
      throw new Error(result.error);
    }

    return result;
  };

  const openCreateModal = () => {
    setEditingCashier(null);
    setFormState(initialFormState);
    setShowModal(true);
    setError("");
    setNotice("");
  };

  const openEditModal = (cashier: CashierProfile) => {
    setEditingCashier(cashier);
    setFormState({
      email: cashier.email,
      password: "",
      full_name: cashier.full_name,
      shift_assignment: cashier.shift_assignment,
      is_active: cashier.is_active,
    });
    setShowModal(true);
    setError("");
    setNotice("");
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingCashier(null);
    setFormState(initialFormState);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setIsLoading(true);

    try {
      if (editingCashier) {
        await callManageCashiersFunction({
          action: "update",
          cashierId: editingCashier.id,
          email: formState.email,
          fullName: formState.full_name,
          shiftAssignment: formState.shift_assignment,
          isActive: formState.is_active,
        });
        setNotice("Cashier profile updated.");
      } else {
        await callManageCashiersFunction({
          action: "create",
          email: formState.email,
          password: formState.password,
          fullName: formState.full_name,
          shiftAssignment: formState.shift_assignment,
          isActive: formState.is_active,
        });
        setNotice("Cashier registered successfully.");
      }

      closeModal();
      await fetchCashiers();
    } catch (submitError) {
      setError(
        toFunctionErrorMessage(submitError, "Unable to save cashier details."),
      );
    } finally {
      setIsLoading(false);
    }
  };

  const toggleCashierStatus = async (cashier: CashierProfile) => {
    setError("");
    setNotice("");
    setIsLoading(true);
    try {
      await callManageCashiersFunction({
        action: cashier.is_active ? "suspend" : "activate",
        cashierId: cashier.id,
      });
      setNotice(
        cashier.is_active
          ? "Cashier suspended from sign-in."
          : "Cashier re-activated.",
      );
      await fetchCashiers();
    } catch (actionError) {
      setError(
        toFunctionErrorMessage(actionError, "Unable to update cashier status."),
      );
    } finally {
      setIsLoading(false);
    }
  };

  const resetCashierPassword = async (cashier: CashierProfile) => {
    const tempPassword = window.prompt(
      `Set a temporary password for ${cashier.email}:`,
    );

    if (!tempPassword) return;

    setError("");
    setNotice("");
    setIsLoading(true);
    try {
      await callManageCashiersFunction({
        action: "reset-password",
        cashierId: cashier.id,
        password: tempPassword,
      });
      setNotice("Cashier password reset successfully.");
    } catch (resetError) {
      setError(toFunctionErrorMessage(resetError, "Unable to reset password."));
    } finally {
      setIsLoading(false);
    }
  };

  const deleteCashier = async (cashier: CashierProfile) => {
    const confirmed = window.confirm(
      `Delete cashier account ${cashier.email}? This cannot be undone.`,
    );
    if (!confirmed) return;

    setError("");
    setNotice("");
    setIsLoading(true);
    try {
      await callManageCashiersFunction({
        action: "delete",
        cashierId: cashier.id,
      });
      setNotice("Cashier account deleted.");
      await fetchCashiers();
    } catch (deleteError) {
      setError(
        toFunctionErrorMessage(deleteError, "Unable to delete cashier."),
      );
    } finally {
      setIsLoading(false);
    }
  };

  if (role !== "manager") {
    return (
      <div className="ui-page min-h-[calc(100vh-2rem)] md:min-h-[calc(100vh-3rem)]">
        <div className="ui-card p-8 text-center">
          <UserCog className="mx-auto mb-3 h-10 w-10 text-slate-400" />
          <h1 className="text-2xl font-bold text-slate-900">Access denied</h1>
          <p className="mt-2 text-slate-600">
            Only managers can access cashier administration.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="ui-page min-h-[calc(100vh-2rem)] md:min-h-[calc(100vh-3rem)]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="ui-title">Cashier Administration</h1>
          <p className="ui-subtitle mt-1">
            Register, edit, suspend, reset passwords, and manage shifts.
          </p>
        </div>
        <button onClick={openCreateModal} className="ui-btn-primary">
          <Plus className="h-5 w-5" />
          <span>Register Cashier</span>
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white/90 shadow-sm">
        <table className="w-full">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                Cashier
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                Shift
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                Status
              </th>
              <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {cashiers.map((cashier) => (
              <tr key={cashier.id} className="hover:bg-slate-50">
                <td className="px-4 py-4">
                  <div className="font-semibold text-slate-900">
                    {cashier.full_name || "Unnamed cashier"}
                  </div>
                  <div className="text-sm text-slate-600">{cashier.email}</div>
                </td>
                <td className="px-4 py-4 text-sm text-slate-700">
                  {cashier.shift_assignment || "Unassigned"}
                </td>
                <td className="px-4 py-4">
                  <span
                    className={`rounded px-2 py-1 text-xs font-semibold ${
                      cashier.is_active
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {cashier.is_active ? "Active" : "Suspended"}
                  </span>
                </td>
                <td className="px-4 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => openEditModal(cashier)}
                      className="rounded-lg p-2 text-slate-600 transition hover:bg-slate-100"
                      title="Edit cashier"
                      disabled={isLoading}
                    >
                      <Edit className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => toggleCashierStatus(cashier)}
                      className="rounded-lg p-2 text-slate-600 transition hover:bg-slate-100"
                      title={
                        cashier.is_active
                          ? "Suspend cashier"
                          : "Activate cashier"
                      }
                      disabled={isLoading}
                    >
                      {cashier.is_active ? (
                        <UserMinus className="h-4 w-4" />
                      ) : (
                        <UserCheck className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      onClick={() => resetCashierPassword(cashier)}
                      className="rounded-lg p-2 text-slate-600 transition hover:bg-slate-100"
                      title="Reset password"
                      disabled={isLoading}
                    >
                      <KeyRound className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => deleteCashier(cashier)}
                      className="rounded-lg p-2 text-rose-600 transition hover:bg-rose-50"
                      title="Delete cashier"
                      disabled={isLoading}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] bg-slate-950/60 backdrop-blur-sm"
            onClick={closeModal}
          >
            <div className="flex min-h-full items-center justify-center p-4">
              <div
                className="max-h-[calc(100vh-3rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200/70 bg-white p-6 shadow-2xl"
                onClick={(event) => event.stopPropagation()}
              >
                <h2 className="mb-5 text-2xl font-bold text-slate-900">
                  {editingCashier ? "Edit Cashier" : "Register Cashier"}
                </h2>

                <form className="space-y-4" onSubmit={handleSubmit}>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Full Name
                    </label>
                    <input
                      className="ui-input"
                      value={formState.full_name}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          full_name: event.target.value,
                        }))
                      }
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Email
                    </label>
                    <input
                      className="ui-input"
                      type="email"
                      value={formState.email}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          email: event.target.value,
                        }))
                      }
                      required
                    />
                  </div>

                  {!editingCashier && (
                    <div>
                      <label className="mb-2 block text-sm font-medium text-slate-700">
                        Temporary Password
                      </label>
                      <input
                        className="ui-input"
                        type="password"
                        value={formState.password}
                        onChange={(event) =>
                          setFormState((prev) => ({
                            ...prev,
                            password: event.target.value,
                          }))
                        }
                        minLength={8}
                        required
                      />
                    </div>
                  )}

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Shift Assignment
                    </label>
                    <input
                      className="ui-input"
                      placeholder="Morning / Evening / Weekend"
                      value={formState.shift_assignment}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          shift_assignment: event.target.value,
                        }))
                      }
                    />
                  </div>

                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={formState.is_active}
                      onChange={(event) =>
                        setFormState((prev) => ({
                          ...prev,
                          is_active: event.target.checked,
                        }))
                      }
                    />
                    Active account
                  </label>

                  <div className="flex justify-end gap-3 pt-3">
                    <button
                      type="button"
                      className="ui-btn-soft"
                      onClick={closeModal}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="ui-btn-primary"
                      disabled={isLoading}
                    >
                      {isLoading
                        ? "Saving..."
                        : editingCashier
                          ? "Update Cashier"
                          : "Create Cashier"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
