import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { getUserProfile } from "../services/userService";
import { useAuth } from "./AuthContext";
import AuthLoadingScreen from "../components/auth/AuthLoadingScreen";
import Button from "../components/ui/Button";
import { AlertIcon, LockIcon } from "../components/ui/Icons";

const PermissionsContext = createContext(null);

const ACCESS_RESTRICTED_MESSAGE =
  "Your account does not have active access to this inventory. Contact the administrator.";

const IDLE_HYDRATION = { uid: null, status: "idle", profile: null, error: null };

function PermissionShell({ children }) {
  return (
    <main className="grid min-h-screen place-items-center bg-page p-6 text-ink">
      <section
        role="alert"
        className="w-full max-w-lg rounded-[14px] border border-line bg-surface-raised p-6 text-center shadow-[0_18px_54px_#18392a16] sm:p-8"
      >
        {children}
      </section>
    </main>
  );
}

export function AccessRestrictedScreen({ message = ACCESS_RESTRICTED_MESSAGE, onSignOut }) {
  const { signOut } = useAuth();
  const handleSignOut = onSignOut ?? signOut;

  return (
    <PermissionShell>
      <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-dangerSoft text-danger">
        <LockIcon className="h-7 w-7" />
      </div>
      <h1 className="text-[22px] font-extrabold text-ink">Access Restricted</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-muted">{message}</p>
      <Button variant="secondary" className="mt-6 w-full sm:w-auto" onClick={handleSignOut}>
        Sign Out
      </Button>
    </PermissionShell>
  );
}

function PermissionsErrorScreen({ onRetry, onSignOut }) {
  return (
    <PermissionShell>
      <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-honeySoft text-honey">
        <AlertIcon className="h-7 w-7" />
      </div>
      <h1 className="text-[22px] font-extrabold text-ink">Unable to load your access</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-muted">
        We could not verify your account permissions. Check your connection, then try again.
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button onClick={onRetry}>Retry</Button>
        <Button variant="secondary" onClick={onSignOut}>
          Sign Out
        </Button>
      </div>
    </PermissionShell>
  );
}

export function PermissionsProvider({ children }) {
  const { user, isAuthLoading } = useAuth();
  const [hydration, setHydration] = useState(IDLE_HYDRATION);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (isAuthLoading) return undefined;

    if (!user) {
      setHydration(IDLE_HYDRATION);
      return undefined;
    }

    const uid = user.uid;
    let isActive = true;
    setHydration({ uid, status: "loading", profile: null, error: null });

    getUserProfile(uid)
      .then((profile) => {
        if (!isActive) return;
        setHydration({ uid, status: "ready", profile: profile ?? null, error: null });
      })
      .catch((error) => {
        if (!isActive) return;
        setHydration({ uid, status: "error", profile: null, error });
      });

    return () => {
      isActive = false;
    };
  }, [user, isAuthLoading, reloadToken]);

  const isCurrentUser = Boolean(user) && hydration.uid === user.uid;
  let profile = null;
  let error = null;
  let isLoading = false;

  if (isAuthLoading) {
    isLoading = true;
  } else if (user) {
    if (!isCurrentUser || hydration.status === "idle" || hydration.status === "loading") {
      isLoading = true;
    } else if (hydration.status === "error") {
      error = hydration.error;
    } else if (hydration.status === "ready") {
      profile = hydration.profile;
    }
  }

  const can = useCallback(
    (op) => {
      if (typeof op !== "string" || op.length === 0) return false;
      if (!profile) return false;
      if (profile.disabled !== false) return false;
      const displayName =
        typeof profile.displayName === "string" ? profile.displayName.trim() : "";
      if (!displayName) return false;
      if (profile.isRoot === true) return true;
      const permissions = Array.isArray(profile.permissions) ? profile.permissions : [];
      if (!permissions.includes("read")) return false;
      return permissions.includes(op);
    },
    [profile]
  );

  const isAuthorized = can("read");
  const isRoot = isAuthorized && profile?.isRoot === true;

  const retry = useCallback(() => {
    setReloadToken((token) => token + 1);
  }, []);

  const value = useMemo(
    () => ({
      profile,
      isLoading,
      error,
      isAuthorized,
      isRoot,
      can,
      retry
    }),
    [profile, isLoading, error, isAuthorized, isRoot, can, retry]
  );

  return <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>;
}

export function usePermissions() {
  const context = useContext(PermissionsContext);
  if (!context) {
    throw new Error("usePermissions must be used within a PermissionsProvider");
  }
  return context;
}

export function RequireActiveAccess({ children }) {
  const { user, isAuthLoading, signOut } = useAuth();
  const { isLoading, error, isAuthorized, retry } = usePermissions();
  const location = useLocation();

  if (isAuthLoading || isLoading) {
    return <AuthLoadingScreen />;
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  if (error) {
    return <PermissionsErrorScreen onRetry={retry} onSignOut={signOut} />;
  }

  if (!isAuthorized) {
    return <AccessRestrictedScreen onSignOut={signOut} />;
  }

  return children != null ? children : <Outlet />;
}

export { PermissionsContext, ACCESS_RESTRICTED_MESSAGE };
export default PermissionsProvider;
