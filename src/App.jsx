import AuthLoadingScreen from "./components/auth/AuthLoadingScreen";
import { useAppController } from "./controllers/useAppController";
import AuthView from "./views/AuthView";
import InventoryDashboard from "./views/InventoryDashboard";
export default function App() {
  const controller = useAppController();
  if (controller.screen === "loading") return <AuthLoadingScreen />;
  if (controller.screen === "sign-in") {
    const { auth } = controller;
    return <AuthView error={auth.error} isSubmitting={auth.isSubmitting} onUsernamePasswordSignIn={auth.onUsernamePasswordSignIn} />;
  }
  const { auth, inventory } = controller;
  return <InventoryDashboard {...inventory} user={auth.user} onSignOut={auth.onSignOut} />;
}
