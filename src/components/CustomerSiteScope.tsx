import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { CUSTOMER_SITE_CLASS, isCustomerSitePath } from "@/lib/customerSite";

/** Puts the customer look on <html> for customer pages only, so dialogs and menus drawn at the page root get it too. */
export function CustomerSiteScope() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle(CUSTOMER_SITE_CLASS, isCustomerSitePath(pathname));
    return () => root.classList.remove(CUSTOMER_SITE_CLASS);
  }, [pathname]);
  return null;
}
