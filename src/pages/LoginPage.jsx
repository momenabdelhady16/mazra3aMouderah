import { useEffect } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuth } from "../contexts/AuthContext";
import AuthLoadingScreen from "../components/auth/AuthLoadingScreen";
import AuthHeader from "../components/auth/AuthHeader";
import AuthPageFooter from "../components/auth/AuthPageFooter";
import FarmStoryPanel from "../components/auth/FarmStoryPanel";
import LoginPanel from "../components/auth/LoginPanel";

function resolveSafeRedirect(from) {
  if (typeof from !== "string") return "/";
  if (!from.startsWith("/") || from.startsWith("//")) return "/";
  if (from === "/login" || from.startsWith("/login?") || from.startsWith("/login/")) {
    return "/";
  }
  return from;
}

/** Public sign-in route. Redirects already-authenticated users to their deep link. */
export default function LoginPage() {
  const { user, isAuthLoading, signIn, sendPasswordReset } = useAuth();
  const location = useLocation();

  useEffect(() => {
    document.title = "Sign In — Farm Manager's Inventory";
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";
  }, []);

  if (isAuthLoading) {
    return <AuthLoadingScreen />;
  }

  if (user) {
    return <Navigate to={resolveSafeRedirect(location.state?.from)} replace />;
  }

  return (
    <div className="relative isolate min-h-screen bg-greenDeep bg-[image:url('/farm-courtyard.jpg')] bg-cover bg-center p-[20px_clamp(16px,4vw,56px)_18px] before:absolute before:inset-0 before:bg-greenDeep/65 before:content-[''] reduce-transparency:before:bg-greenDeep sm:bg-fixed">
      <div className="relative z-10 mx-auto w-[min(100%,1320px)]">
        <AuthHeader />
        <main className="grid grid-cols-1 overflow-hidden rounded-[14px] border border-emerald-900 bg-white/20 shadow-[0_22px_64px_#0b261e55] backdrop-blur-[28px] reduce-transparency:bg-surface-raised sm:min-h-[min(740px,calc(100vh-154px))] sm:grid-cols-[minmax(0,0.94fr)_minmax(0,1.06fr)] sm:rounded-[19px]">
          <LoginPanel onSignIn={signIn} onSendPasswordReset={sendPasswordReset} />
          <FarmStoryPanel />
        </main>
        <AuthPageFooter />
      </div>
    </div>
  );
}
