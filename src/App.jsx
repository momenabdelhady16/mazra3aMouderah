import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "./contexts/AuthContext";
import PermissionsProvider, { RequireActiveAccess } from "./contexts/PermissionsContext";
import { ToastProvider } from "./components/ui/Toast";
import AppShell from "./components/layout/AppShell";
import HomePage from "./pages/HomePage";
import CategoryPage from "./pages/CategoryPage";
import ActivityPage from "./pages/ActivityPage";
import ReportsPage from "./pages/ReportsPage";
import LoginPage from "./pages/LoginPage";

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
                <Route path="activity" element={<ActivityPage />} />
                <Route path="reports" element={<ReportsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </ToastProvider>
        </PermissionsProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
