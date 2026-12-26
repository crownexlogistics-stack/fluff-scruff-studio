/** Class that carries the customer website look (colours, heading font, soft shadows). */
export const CUSTOMER_SITE_CLASS = "customer-site";

const EXACT = new Set([
  "/", "/book", "/terms", "/salon-shop", "/vouchers", "/vouchers/success", "/booking-success",
  "/welcome", "/academy", "/unsubscribe", "/packages", "/book-package", "/package-booking-confirmed",
  "/auth", "/reset-password",
]);
const PREFIXES = ["/v/"];

/** True only for public customer pages; staff, groomer and admin pages keep the original look. */
export function isCustomerSitePath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return EXACT.has(path) || PREFIXES.some((prefix) => path.startsWith(prefix));
}
