import { ReactNode } from "react";
import { useAuth } from "../contexts/AuthContext";
import {
  ShoppingCart,
  Package,
  Users,
  BarChart3,
  Settings,
  LogOut,
  Home,
  Box,
  UserCog,
} from "lucide-react";
import { AppTab, cashierTabs, managerTabs } from "../lib/rbac";

interface LayoutProps {
  children: ReactNode;
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
}

export default function Layout({
  children,
  activeTab,
  onTabChange,
}: LayoutProps) {
  const { signOut, user, role } = useAuth();

  const menuLabels: Record<AppTab, { label: string; icon: typeof Home }> = {
    dashboard: { label: "Dashboard", icon: Home },
    pos: { label: "Point of Sale", icon: ShoppingCart },
    products: { label: "Products", icon: Package },
    inventory: { label: "Inventory", icon: Box },
    customers: { label: "Customers", icon: Users },
    reports: { label: "Reports", icon: BarChart3 },
    users: { label: "Cashiers", icon: UserCog },
    settings: { label: "Settings", icon: Settings },
  };

  const activeTabs = role === "manager" ? managerTabs : cashierTabs;
  const menuItems = activeTabs.map((id) => ({ id, ...menuLabels[id] }));

  return (
    <div className="relative flex min-h-screen bg-[radial-gradient(circle_at_top_left,#fef2f2_0%,transparent_32%),radial-gradient(circle_at_bottom_right,#e0f2fe_0%,transparent_36%),#f8fafc]">
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(120deg,rgba(15,23,42,0.02),rgba(8,145,178,0.04),rgba(15,23,42,0.02))]" />

      <aside className="relative z-10 m-3 flex w-20 shrink-0 flex-col rounded-3xl border border-slate-200/80 bg-white/80 p-3 shadow-xl backdrop-blur-xl md:m-5 md:w-72 md:p-4">
        <div className="rounded-2xl bg-slate-950 p-4 text-white md:p-5">
          <div className="flex items-center justify-center md:justify-start md:space-x-3">
            <div className="rounded-xl bg-white/10 p-2 text-cyan-200">
              <ShoppingCart className="h-5 w-5 md:h-6 md:w-6" />
            </div>
            <div className="hidden md:block">
              <h1 className="text-xl font-bold tracking-tight">Nova POS</h1>
              <p className="max-w-[170px] truncate text-xs text-slate-300">
                {user?.email}
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-cyan-200/90">
                {role === "manager" ? "Manager Console" : "Cashier Console"}
              </p>
            </div>
          </div>
        </div>

        <nav className="mt-4 space-y-2">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`w-full rounded-xl px-3 py-3 transition md:px-4 ${
                  activeTab === item.id
                    ? "bg-slate-900 text-white shadow-lg shadow-slate-300/30"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <span className="flex items-center justify-center space-x-0 md:justify-start md:space-x-3">
                  <Icon className="h-5 w-5" />
                  <span className="hidden font-medium md:inline">
                    {item.label}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto pt-4">
          <button
            onClick={signOut}
            className="flex w-full items-center justify-center space-x-0 rounded-xl border border-slate-200 bg-white px-3 py-3 text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 md:justify-start md:space-x-3 md:px-4"
          >
            <LogOut className="h-5 w-5" />
            <span className="hidden font-medium md:inline">Sign Out</span>
          </button>
        </div>
      </aside>

      <main className="relative z-10 flex-1 overflow-auto p-3 md:p-6 md:pl-1">
        {children}
      </main>
    </div>
  );
}
