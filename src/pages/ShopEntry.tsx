import { useAuth } from "@/hooks/useAuth";
import { useUserRole } from "@/hooks/useUserRole";
import ShopPage from "./ShopPage";
import GroomerShopPage from "./GroomerShopPage";

/** Keep the admin Shop untouched while giving groomers their own storefront. */
export default function ShopEntry() {
  const { user } = useAuth();
  const { role } = useUserRole(user?.id);

  return role === "groomer" ? <GroomerShopPage /> : <ShopPage />;
}
