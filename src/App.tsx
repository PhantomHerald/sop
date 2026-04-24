import { useEffect, useState } from "react";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import Login from "./components/Login";
import Layout from "./components/Layout";
import Dashboard from "./components/Dashboard";
import POSCheckout from "./components/POSCheckout";
import ProductManagement from "./components/ProductManagement";
import InventoryManagement from "./components/InventoryManagement";
import CustomerManagement from "./components/CustomerManagement";
import SalesReports from "./components/SalesReports";
import Settings from "./components/Settings";
import UserManagement from "./components/UserManagement";
import { AppTab, canAccessTab, defaultTabForRole } from "./lib/rbac";

function AppContent() {
  const { user, role, loading, authIssue, resetStaleSession } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>("dashboard");

  useEffect(() => {
    if (!role) return;

    if (!canAccessTab(role, activeTab)) {
      setActiveTab(defaultTabForRole(role));
    }
  }, [activeTab, role]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[linear-gradient(120deg,#f5f7ff_0%,#fff7f0_52%,#ebfbf9_100%)]">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-b-2 border-slate-900"></div>
          <p className="mt-4 text-slate-600">Loading your workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Login />;
  }

  if (!role) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[linear-gradient(120deg,#f5f7ff_0%,#fff7f0_52%,#ebfbf9_100%)]">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-b-2 border-slate-900"></div>
          <p className="mt-4 text-slate-600">Preparing role permissions...</p>
          {authIssue && (
            <div className="mx-auto mt-4 max-w-md rounded-xl border border-amber-200 bg-amber-50 p-4 text-left">
              <p className="text-sm text-amber-800">{authIssue}</p>
              <button
                onClick={() => void resetStaleSession()}
                className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
              >
                Return To Login
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const renderContent = () => {
    if (!canAccessTab(role, activeTab)) {
      return (
        <div className="ui-page">
          <div className="ui-card p-8 text-center">
            <h1 className="text-2xl font-bold text-slate-900">
              This area is restricted
            </h1>
            <p className="mt-2 text-slate-600">
              Your account role does not have permission to open this screen.
            </p>
          </div>
        </div>
      );
    }

    switch (activeTab) {
      case "dashboard":
        return <Dashboard onQuickAction={setActiveTab} />;
      case "pos":
        return <POSCheckout />;
      case "products":
        return <ProductManagement />;
      case "inventory":
        return <InventoryManagement />;
      case "customers":
        return <CustomerManagement />;
      case "reports":
        return <SalesReports />;
      case "users":
        return <UserManagement />;
      case "settings":
        return <Settings />;
      default:
        return <Dashboard onQuickAction={setActiveTab} />;
    }
  };

  return (
    <Layout activeTab={activeTab} onTabChange={setActiveTab}>
      {renderContent()}
    </Layout>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
