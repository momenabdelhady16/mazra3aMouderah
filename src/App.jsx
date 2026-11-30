import AuthLoadingScreen from "./components/auth/AuthLoadingScreen";
import { useAuthController } from "./controllers/useAuthController";
import { useInventoryController } from "./controllers/useInventoryController";
import AuthView from "./views/AuthView";
import InventoryDashboard from "./views/InventoryDashboard";
export default function App() {
  const auth = useAuthController();
  if (auth.isAuthLoading) return <AuthLoadingScreen />;
  if (!auth.user) {
    return <AuthView error={auth.error} isSubmitting={auth.isSubmitting} onUsernamePasswordSignIn={auth.onUsernamePasswordSignIn} />;
  }
  return <AuthenticatedApp user={auth.user} onSignOut={auth.onSignOut} />;
}

/**
 * Owns the inventory controller only after Firebase confirms an authenticated user.
 * User identity and sign-out action come from App's auth controller.
 * Output is the authenticated inventory dashboard for that Firebase user.
 */
function AuthenticatedApp({
  user,
  onSignOut
}) {
  const inventoryController = useInventoryController(user);
  return <InventoryDashboard {...inventoryController} user={user} onSignOut={onSignOut} />;
}
