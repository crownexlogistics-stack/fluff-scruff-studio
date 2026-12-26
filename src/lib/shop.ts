// Shop maths and small helpers. Stock and sales are changed only by the shop_* database functions.

export type ShopSaleAmounts = { quantity: number; unit_price: number; unit_cost: number; voided_at: string | null };

const pennies = (n: number) => Math.round(n * 100) / 100;

export const gbp = (n: number) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(Number(n) || 0);

/** Homepage teaser: up to two website products, available ones first, then out of stock. */
export function homepageShopProducts<T extends { in_stock: boolean }>(products: T[], limit = 2): T[] {
  return [...products.filter((product) => product.in_stock), ...products.filter((product) => !product.in_stock)].slice(0, limit);
}

/** Units, revenue and profit, using the price and cost stored at the moment of each sale. Undone sales count for nothing. */
export function saleTotals(sales: ShopSaleAmounts[]) {
  let units = 0, revenue = 0, profit = 0;
  for (const s of sales) {
    if (s.voided_at) continue;
    units += s.quantity;
    revenue += s.quantity * Number(s.unit_price);
    profit += s.quantity * (Number(s.unit_price) - Number(s.unit_cost));
  }
  return { units, revenue: pennies(revenue), profit: pennies(profit) };
}

/** Stock = deliveries + adjustments (up or down) - sales that were not undone. */
export function stockLevel(restocks: number[], adjustments: number[], sales: Pick<ShopSaleAmounts, "quantity" | "voided_at">[]) {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  return sum(restocks) + sum(adjustments) - sum(sales.filter((s) => !s.voided_at).map((s) => s.quantity));
}

/** Admin "Low stock" badge: at or below the product's own threshold. */
export const isLowStock = (stock: number, threshold: number) => stock <= threshold;

/** Storefront card rule: 0 is out of stock, 1 or 2 is low, 3 or more is normal. */
export type CardStockState = "ok" | "low" | "out";
export const cardStockState = (stock: number): CardStockState => (stock <= 0 ? "out" : stock <= 2 ? "low" : "ok");

export const ADJUST_REASONS = [
  { value: "breakage", label: "Breakage" },
  { value: "damaged", label: "Damaged" },
  { value: "stocktake", label: "Stocktake" },
  { value: "other", label: "Other" },
] as const;
export const reasonLabel = (v: string) => ADJUST_REASONS.find((r) => r.value === v)?.label ?? v;

/** Calendar date in the salon's time zone, as YYYY-MM-DD. */
export const londonDate = (d: Date | string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));

/** First and last day of a month given as YYYY-MM. */
export function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

/** The current month and the ones before it, newest first. */
export function recentMonths(count: number, now: Date = new Date()) {
  const [y, m] = londonDate(now).split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const value = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    return { value, label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) };
  });
}
