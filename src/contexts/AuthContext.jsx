import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import {
  observeAuthState,
  sendPasswordReset as sendPasswordResetEmail,
  signInWithEmail,
  signOutUser
} from "../services/authService";

const AuthContext = createContext(null);

function clearSessionCache() {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.clear();
    }
  } catch {
    /* sessionStorage can be unavailable (private mode / SSR); ignore. */
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = observeAuthState((nextUser) => {
      setUser(nextUser ?? null);
      setIsAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  const signIn = useCallback(async (email, password) => {
    const signedInUser = await signInWithEmail(email, password);
    setUser(signedInUser ?? null);
    return signedInUser;
  }, []);

  const sendPasswordReset = useCallback((email) => sendPasswordResetEmail(email), []);

  const signOut = useCallback(async () => {
    try {
      await signOutUser();
    } catch {
      /* signOutUser already swallows Firebase errors; keep the app signed out. */
    } finally {
      clearSessionCache();
      setUser(null);
      setIsAuthLoading(false);
    }
  }, []);

  const value = useMemo(
    () => ({ user, isAuthLoading, signIn, sendPasswordReset, signOut }),
    [user, isAuthLoading, signIn, sendPasswordReset, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export { AuthContext };
export default AuthProvider;
