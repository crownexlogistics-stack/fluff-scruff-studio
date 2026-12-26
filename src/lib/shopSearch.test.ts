import { describe, it, expect } from "vitest";
import { closestProducts, productSlug, searchProducts } from "./shopSearch";

const p = (short_name: string, name: string, department: string | null, keywords = "", description = "", in_stock = true) =>
  ({ short_name, name, department, keywords, description, in_stock });

const shop = [
  p("Dematting Comb", "Double-Sided Dematting Comb", "Dematting", "matted fur, tangles, knots"),
  p("Dematting Rake", "Dematting Rake Comb", "Dematting", "undercoat, shedding", "", false),
  p("Metal Comb", "Stainless Steel Dog Comb", "Brushes and Combs"),
  p("Slicker Brush", "Self-Cleaning Slicker Brush", "Brushes and Combs", "shedding, fluffy coat"),
  p("Paw Cup", "Silicone Paw Cleaner Cup", "Paw and Home", "muddy paws", "Washes mud off after walks."),
];
const names = (list: { short_name: string }[]) => list.map((x) => x.short_name);

describe("customer shop search", () => {
  it("returns everything for an empty search", () => {
    expect(searchProducts(shop, "  ")).toEqual(shop);
  });

  it("ignores capitals and plurals", () => {
    expect(names(searchProducts(shop, "COMBS"))).toEqual(["Dematting Comb", "Metal Comb", "Dematting Rake", "Slicker Brush"]);
    expect(names(searchProducts(shop, "brushes"))[0]).toBe("Slicker Brush");
  });

  it("forgives typos", () => {
    expect(names(searchProducts(shop, "demating"))).toEqual(["Dematting Comb", "Dematting Rake"]);
    expect(names(searchProducts(shop, "bruch"))[0]).toBe("Slicker Brush");
  });

  it("finds products by keywords, department and description", () => {
    expect(names(searchProducts(shop, "knots"))).toEqual(["Dematting Comb"]);
    expect(names(searchProducts(shop, "paw and home"))).toEqual(["Paw Cup"]);
    expect(names(searchProducts(shop, "mud"))).toEqual(["Paw Cup"]);
  });

  it("shows results while a word is still being typed", () => {
    expect(names(searchProducts(shop, "sli"))).toEqual(["Slicker Brush"]);
  });

  it("matches one letter at the start of name, department and keyword words", () => {
    expect(names(searchProducts(shop, "d"))).toEqual(["Dematting Comb", "Dematting Rake", "Metal Comb"]);
    expect(names(searchProducts(shop, "u"))).toEqual(["Dematting Rake"]);
    expect(names(searchProducts(shop, "b"))).toEqual(["Slicker Brush", "Metal Comb"]);
  });

  it("does not use descriptions for one-letter searches", () => {
    expect(searchProducts(shop, "w")).toEqual([]);
  });

  it("puts in-stock products first when equally good", () => {
    expect(names(searchProducts(shop, "shedding"))).toEqual(["Slicker Brush", "Dematting Rake"]);
  });

  it("finds nothing for an item the shop does not stock", () => {
    expect(searchProducts(shop, "shampoo")).toEqual([]);
  });

  it("never dead-ends: offers the nearest products, or what is in stock", () => {
    expect(names(closestProducts(shop, "shampoo comb"))).toContain("Metal Comb");
    const fallback = closestProducts(shop, "shampoo");
    expect(fallback.length).toBeGreaterThan(0);
    expect(fallback.every((x) => x.in_stock)).toBe(true);
  });

  it("makes a tidy address name", () => {
    expect(productSlug("Paw & Cup  2")).toBe("paw-cup-2");
  });
});
