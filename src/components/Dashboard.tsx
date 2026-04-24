import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import {
  ShoppingCart,
  Package,
  Users,
  DollarSign,
  AlertTriangle,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { AppTab } from "../lib/rbac";
import { getScopedCashierIds } from "../lib/storeScope";

interface DashboardStats {
  totalProducts: number;
  lowStockProducts: number;
  totalCustomers: number;
  todaySales: number;
  todayRevenue: number;
}

interface RecentActivity {
  id: string;
  sale_number: string;
  total_amount: number;
  created_at: string;
}

interface DashboardProps {
  onQuickAction?: (tab: AppTab) => void;
}

export default function Dashboard({ onQuickAction }: DashboardProps) {
  const { role } = useAuth();
  const isManager = role === "manager";

  const [stats, setStats] = useState<DashboardStats>({
    totalProducts: 0,
    lowStockProducts: 0,
    totalCustomers: 0,
    todaySales: 0,
    todayRevenue: 0,
  });
  const [recentActivity, setRecentActivity] = useState<RecentActivity[]>([]);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    const scopedCashierIds = await getScopedCashierIds();

    if (scopedCashierIds.length === 0) {
      setRecentActivity([]);
      setStats((prev) => ({
        ...prev,
        todaySales: 0,
        todayRevenue: 0,
      }));
      return;
    }

    const { data: products } = await supabase
      .from("products")
      .select("stock_quantity, low_stock_threshold")
      .eq("is_active", true);

    const { data: customers } = await supabase.from("customers").select("id");

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const { data: todaySales } = await supabase
      .from("sales")
      .select("id, sale_number, total_amount, created_at")
      .in("cashier_id", scopedCashierIds)
      .gte("created_at", today.toISOString())
      .order("created_at", { ascending: false });

    const { data: recentSales } = await supabase
      .from("sales")
      .select("id, sale_number, total_amount, created_at")
      .in("cashier_id", scopedCashierIds)
      .order("created_at", { ascending: false })
      .limit(5);

    if (products) {
      const lowStock = products.filter(
        (p) => p.stock_quantity <= p.low_stock_threshold,
      ).length;

      setStats((prev) => ({
        ...prev,
        totalProducts: products.length,
        lowStockProducts: lowStock,
      }));
    }

    if (customers) {
      setStats((prev) => ({ ...prev, totalCustomers: customers.length }));
    }

    if (todaySales) {
      const revenue = todaySales.reduce(
        (sum, sale) => sum + sale.total_amount,
        0,
      );
      setStats((prev) => ({
        ...prev,
        todaySales: todaySales.length,
        todayRevenue: revenue,
      }));
    }

    if (recentSales) {
      setRecentActivity(recentSales);
    }
  };

  return (
    <div className="ui-page">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="ui-title">Dashboard Overview</h1>
          <p className="ui-subtitle mt-1">Your store pulse in one view.</p>
        </div>
      </div>

      <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="ui-stat">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-500">
              Total Products
            </h3>
            <Package className="h-6 w-6 text-cyan-700" />
          </div>
          <p className="text-3xl font-bold text-slate-900">
            {stats.totalProducts}
          </p>
          {stats.lowStockProducts > 0 && (
            <div className="mt-2 flex items-center text-sm text-rose-600">
              <AlertTriangle className="mr-1 h-4 w-4" />
              <span>{stats.lowStockProducts} low stock</span>
            </div>
          )}
        </div>

        <div className="ui-stat">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-500">Customers</h3>
            <Users className="h-6 w-6 text-emerald-700" />
          </div>
          <p className="text-3xl font-bold text-slate-900">
            {stats.totalCustomers}
          </p>
          <p className="mt-2 text-sm text-slate-500">Total registered</p>
        </div>

        <div className="ui-stat">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-500">
              Today's Sales
            </h3>
            <ShoppingCart className="h-6 w-6 text-violet-700" />
          </div>
          <p className="text-3xl font-bold text-slate-900">
            {stats.todaySales}
          </p>
          <p className="mt-2 text-sm text-slate-500">Transactions</p>
        </div>

        <div className="ui-stat">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-500">
              Today's Revenue
            </h3>
            <DollarSign className="h-6 w-6 text-amber-700" />
          </div>
          {isManager ? (
            <>
              <p className="text-3xl font-bold text-slate-900">
                GH₵{stats.todayRevenue.toFixed(2)}
              </p>
              <div className="mt-2 flex items-center text-sm text-emerald-700">
                <TrendingUp className="mr-1 h-4 w-4" />
                <span>Active</span>
              </div>
            </>
          ) : (
            <>
              <p className="text-base font-semibold text-slate-800">
                Revenue visibility is manager-restricted
              </p>
              <p className="mt-2 text-sm text-slate-500">
                You can still process and review your transactions.
              </p>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="ui-card">
          <h2 className="mb-4 text-xl font-bold text-slate-900">
            Recent Sales Activity
          </h2>
          <div className="space-y-3">
            {recentActivity.length > 0 ? (
              recentActivity.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 p-3 transition hover:border-slate-300"
                >
                  <div>
                    <p className="font-semibold text-slate-800">
                      {activity.sale_number}
                    </p>
                    <p className="text-sm text-slate-500">
                      {new Date(activity.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-emerald-700">
                      GH₵{activity.total_amount.toFixed(2)}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-slate-400">
                <ShoppingCart className="mx-auto mb-2 h-12 w-12 opacity-50" />
                <p>No sales activity yet</p>
              </div>
            )}
          </div>
        </div>

        <div className="ui-card">
          <h2 className="mb-4 text-xl font-bold text-slate-900">
            Quick Actions
          </h2>
          <div className="grid grid-cols-2 gap-4">
            {isManager ? (
              <button
                onClick={() => onQuickAction?.("users")}
                className="flex flex-col items-center space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-700 transition hover:bg-slate-100"
              >
                <Users className="h-8 w-8" />
                <span className="font-medium">Manage Cashiers</span>
              </button>
            ) : (
              <button
                onClick={() => onQuickAction?.("pos")}
                className="flex flex-col items-center space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-700 transition hover:bg-slate-100"
              >
                <ShoppingCart className="h-8 w-8" />
                <span className="font-medium">New Sale</span>
              </button>
            )}
            <button
              onClick={() => onQuickAction?.("products")}
              className="flex flex-col items-center space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-700 transition hover:bg-slate-100"
            >
              <Package className="h-8 w-8" />
              <span className="font-medium">Add Product</span>
            </button>
            <button
              onClick={() => onQuickAction?.("customers")}
              className="flex flex-col items-center space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-700 transition hover:bg-slate-100"
            >
              <Users className="h-8 w-8" />
              <span className="font-medium">Add Customer</span>
            </button>
            <button
              onClick={() =>
                onQuickAction?.(isManager ? "reports" : "inventory")
              }
              className="flex flex-col items-center space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-700 transition hover:bg-slate-100"
            >
              <DollarSign className="h-8 w-8" />
              <span className="font-medium">
                {isManager ? "View Reports" : "Check Inventory"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {stats.lowStockProducts > 0 && (
        <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4">
          <div className="flex items-start">
            <AlertTriangle className="mr-3 mt-0.5 h-5 w-5 text-rose-600" />
            <div>
              <h3 className="mb-1 font-semibold text-rose-800">
                Low Stock Alert
              </h3>
              <p className="text-sm text-rose-700">
                {stats.lowStockProducts} product
                {stats.lowStockProducts > 1 ? "s are" : " is"} running low on
                stock. Please check inventory management.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
