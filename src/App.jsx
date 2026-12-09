import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "./contexts/AuthContext";
import PermissionsProvider, { RequireActiveAccess } from "./contexts/PermissionsContext";
import { ToastProvider } from "./components/ui/Toast";
import AppShell, { useWorkspace } from "./components/layout/AppShell";
import HomePage from "./pages/HomePage";
import CategoryPage from "./pages/CategoryPage";
import LoginPage from "./pages/LoginPage";

function ActivityPlaceholder() {
  const { refreshToken, finishRefresh } = useWorkspace();

  useEffect(() => {
    document.title = "Activity Log — Farm Manager's Inventory";
  }, []);

  useEffect(() => {
    finishRefresh();
  }, [refreshToken, finishRefresh]);

  return (
    <section aria-labelledby="activity-placeholder-title" className="rounded-[14px] border border-line bg-surface-raised p-6">
      <h1
        id="activity-placeholder-title"
        className="text-[22px] font-extrabold tracking-[-0.03em] text-greenDeep"
      >
        Activity Log
      </h1>
      <p className="mt-2 text-[14px] text-muted">
        Your per-user activity log will appear here.
      </p>
    </section>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <PermissionsProvider>
          <ToastProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                element={
                  <RequireActiveAccess>
                    <AppShell />
                  </RequireActiveAccess>
                }
              >
                <Route index element={<HomePage />} />
                <Route path="category/:categoryId" element={<CategoryPage />} />
                <Route path="activity" element={<ActivityPlaceholder />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </ToastProvider>
        </PermissionsProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
