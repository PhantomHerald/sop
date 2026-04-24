import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";
import { getScopedCashierIds } from "../lib/storeScope";
import {
  DollarSign,
  ShoppingBag,
  TrendingUp,
  Package,
  Calendar,
} from "lucide-react";

interface SalesSummary {
  totalSales: number;
  totalRevenue: number;
  totalProfit: number;
  totalItems: number;
}

interface Sale {
  id: string;
  sale_number: string;
  customer_id: string | null;
  customer_name: string | null;
  total_amount: number;
  payment_method: string;
  created_at: string;
}

interface TopProduct {
  product_name: string;
  total_quantity: number;
  total_revenue: number;
}

export default function SalesReports() {
  const [summary, setSummary] = useState<SalesSummary>({
    totalSales: 0,
    totalRevenue: 0,
    totalProfit: 0,
    totalItems: 0,
  });
  const [recentSales, setRecentSales] = useState<Sale[]>([]);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [dateRange, setDateRange] = useState("today");

  useEffect(() => {
    fetchReports();
  }, [dateRange]);

  const getDateFilter = () => {
    const now = new Date();
    let startDate = new Date();

    switch (dateRange) {
      case "today":
        startDate.setHours(0, 0, 0, 0);
        break;
      case "week":
        startDate.setDate(now.getDate() - 7);
        break;
      case "month":
        startDate.setMonth(now.getMonth() - 1);
        break;
      case "year":
        startDate.setFullYear(now.getFullYear() - 1);
        break;
    }

    return startDate.toISOString();
  };

  const fetchReports = async () => {
    const startDate = getDateFilter();
    const scopedCashierIds = await getScopedCashierIds();

    if (scopedCashierIds.length === 0) {
      setRecentSales([]);
      setTopProducts([]);
      setSummary({
        totalSales: 0,
        totalRevenue: 0,
        totalProfit: 0,
        totalItems: 0,
      });
      return;
    }

    const { data: salesData, error: salesError } = await supabase
      .from("sales")
      .select(
        "id, sale_number, customer_id, total_amount, payment_method, created_at",
      )
      .in("cashier_id", scopedCashierIds)
      .gte("created_at", startDate)
      .order("created_at", { ascending: false });

    if (!salesError && salesData) {
      const customerIds = Array.from(
        new Set(
          salesData
            .map((sale) => sale.customer_id)
            .filter((customerId): customerId is string => customerId !== null),
        ),
      );

      const { data: customersData } = await supabase
        .from("customers")
        .select("id, name")
        .in("id", customerIds);

      const customerNameById = new Map<string, string>(
        (customersData || []).map((customer) => [customer.id, customer.name]),
      );

      const mappedSales: Sale[] = salesData.map((sale) => ({
        ...sale,
        customer_name: sale.customer_id
          ? customerNameById.get(sale.customer_id) || null
          : null,
      }));

      setRecentSales(mappedSales.slice(0, 10));

      const totalSales = salesData.length;
      const totalRevenue = salesData.reduce(
        (sum, sale) => sum + sale.total_amount,
        0,
      );

      setSummary((prev) => ({
        ...prev,
        totalSales,
        totalRevenue,
      }));
    }

    const saleIds = salesData?.map((sale) => sale.id) || [];

    if (saleIds.length === 0) {
      setTopProducts([]);
      setSummary((prev) => ({ ...prev, totalItems: 0 }));
      return;
    }

    const { data: itemsData, error: itemsError } = await supabase
      .from("sales_items")
      .select("sale_id, product_name, quantity, subtotal")
      .in("sale_id", saleIds);

    if (!itemsError && itemsData && saleIds.length > 0) {
      const totalItems = itemsData.reduce(
        (sum, item) => sum + item.quantity,
        0,
      );

      const productSales = itemsData.reduce(
        (acc: Record<string, TopProduct>, item) => {
          if (!acc[item.product_name]) {
            acc[item.product_name] = {
              product_name: item.product_name,
              total_quantity: 0,
              total_revenue: 0,
            };
          }
          acc[item.product_name].total_quantity += item.quantity;
          acc[item.product_name].total_revenue += item.subtotal;
          return acc;
        },
        {},
      );

      const sortedProducts = Object.values(productSales)
        .sort((a, b) => b.total_revenue - a.total_revenue)
        .slice(0, 5);

      setTopProducts(sortedProducts);
      setSummary((prev) => ({ ...prev, totalItems }));
    }
  };

  return (
    <div className="ui-page">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="ui-title">Sales Reports & Analytics</h1>
          <p className="ui-subtitle mt-1">
            Track trends, revenue, and top performers.
          </p>
        </div>
        <select
          value={dateRange}
          onChange={(e) => setDateRange(e.target.value)}
          className="ui-select max-w-[180px]"
        >
          <option value="today">Today</option>
          <option value="week">Last 7 Days</option>
          <option value="month">Last 30 Days</option>
          <option value="year">Last Year</option>
        </select>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="ui-stat">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-500">Total Sales</h3>
            <ShoppingBag className="h-7 w-7 text-cyan-700" />
          </div>
          <p className="text-3xl font-bold text-slate-900">
            {summary.totalSales}
          </p>
          <p className="mt-1 text-sm text-slate-500">Transactions</p>
        </div>

        <div className="ui-stat">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-500">
              Total Revenue
            </h3>
            <DollarSign className="h-7 w-7 text-emerald-700" />
          </div>
          <p className="text-3xl font-bold text-slate-900">
            GH₵{summary.totalRevenue.toFixed(2)}
          </p>
          <p className="mt-1 text-sm text-slate-500">Gross sales</p>
        </div>

        <div className="ui-stat">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-500">Items Sold</h3>
            <Package className="h-7 w-7 text-amber-700" />
          </div>
          <p className="text-3xl font-bold text-slate-900">
            {summary.totalItems}
          </p>
          <p className="mt-1 text-sm text-slate-500">Total units</p>
        </div>

        <div className="ui-stat">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-medium text-slate-500">Avg. Sale</h3>
            <TrendingUp className="h-7 w-7 text-violet-700" />
          </div>
          <p className="text-3xl font-bold text-slate-900">
            GH₵
            {summary.totalSales > 0
              ? (summary.totalRevenue / summary.totalSales).toFixed(2)
              : "0.00"}
          </p>
          <p className="mt-1 text-sm text-slate-500">Per transaction</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="ui-card">
          <h2 className="mb-4 text-xl font-bold text-slate-900">
            Recent Sales
          </h2>
          <div className="space-y-3">
            {recentSales.map((sale) => (
              <div
                key={sale.id}
                className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 p-3"
              >
                <div className="flex-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-semibold text-slate-800">
                      {sale.sale_number}
                    </span>
                    <span className="text-xs text-slate-500">
                      {sale.customer_name || "Walk-in"}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center space-x-2 text-xs text-slate-500">
                    <Calendar className="h-3 w-3" />
                    <span>{new Date(sale.created_at).toLocaleString()}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-emerald-700">
                    GH₵{sale.total_amount.toFixed(2)}
                  </div>
                  <div className="text-xs text-slate-500">
                    {sale.payment_method}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="ui-card">
          <h2 className="mb-4 text-xl font-bold text-slate-900">
            Top Products
          </h2>
          <div className="space-y-3">
            {topProducts.map((product, index) => (
              <div
                key={product.product_name}
                className="rounded-xl border border-slate-200/80 bg-slate-50 p-3"
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 font-bold text-white">
                      {index + 1}
                    </div>
                    <span className="font-semibold text-slate-800">
                      {product.product_name}
                    </span>
                  </div>
                  <span className="font-bold text-emerald-700">
                    GH₵{product.total_revenue.toFixed(2)}
                  </span>
                </div>
                <div className="ml-11 text-sm text-slate-600">
                  {product.total_quantity} units sold
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
