import { describe, it, expect } from "vitest";
import { saleTotals, stockLevel, isLowStock, cardStockState, monthRange } from "./shop";

describe("shop money", () => {
  it("profit is shelf price minus cost price, per unit sold", () => {
    expect(saleTotals([{ quantity: 2, unit_price: 12, unit_cost: 4, voided_at: null }])).toEqual({ units: 2, revenue: 24, profit: 16 });
  });
  it("uses the price at the time of each sale", () => {
    const t = saleTotals([
      { quantity: 1, unit_price: 12, unit_cost: 4, voided_at: null },
      { quantity: 1, unit_price: 15, unit_cost: 5, voided_at: null },
    ]);
    expect(t).toEqual({ units: 2, revenue: 27, profit: 18 });
  });
  it("an undone sale counts for nothing", () => {
    expect(saleTotals([{ quantity: 2, unit_price: 12, unit_cost: 4, voided_at: "2026-12-26T10:00:00Z" }])).toEqual({ units: 0, revenue: 0, profit: 0 });
  });
});

describe("shop stock", () => {
  it("is deliveries plus adjustments minus sales", () => {
    expect(stockLevel([5, 3], [-1], [{ quantity: 2, voided_at: null }])).toBe(5);
  });
  it("gets the stock back when a sale is undone", () => {
    expect(stockLevel([5, 3], [-1], [{ quantity: 2, voided_at: "2026-12-26T10:00:00Z" }])).toBe(7);
  });
  it("flags low stock at or below the product's threshold", () => {
    expect(isLowStock(2, 2)).toBe(true);
    expect(isLowStock(3, 2)).toBe(false);
  });
  it("card rule: 0 out, 1 or 2 low, 3 or more normal", () => {
    expect([0, 1, 2, 3].map(cardStockState)).toEqual(["out", "low", "low", "ok"]);
  });
  it("month range covers the whole month", () => {
    expect(monthRange("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
  });
});
