import { useAuthController } from "./useAuthController";
import { useInventoryController } from "./useInventoryController";

/** Coordinates authentication, inventory state, and the active application screen. */
export function useAppController() {
  const auth = useAuthController();
  const inventory = useInventoryController(auth.user);

  return {
    auth,
    inventory,
    screen: auth.isAuthLoading ? "loading" : auth.user ? "inventory" : "sign-in"
  };
}
