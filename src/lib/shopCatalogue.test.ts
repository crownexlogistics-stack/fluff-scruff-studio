import { describe, it, expect } from "vitest";
import { publicDepartments, toPublicProducts } from "../../supabase/functions/_shared/shopCatalogue";

describe("public shop catalogue", () => {
  it("sends only the fields the page needs, never cost, stock numbers or ids", () => {
    const leaky = {
      id: "p1", short_name: "Dog Comb", name: "Stainless Steel Dog Comb", shelf_price: "10.00",
      description: "A sturdy comb.", keywords: "tangles, knots", department: "Brushes and Combs", department_order: 1,
      in_stock: true, photo_path: "p1/a.jpg", cost_price: 4, stock: 7, low_stock_threshold: 2, department_id: "d1",
    };
    const [product] = toPublicProducts([leaky as never], new Map([["p1/a.jpg", "https://signed/a"]]));
    expect(Object.keys(product).sort()).toEqual(
      ["department", "description", "in_stock", "keywords", "name", "photo_url", "price", "short_name"],
    );
    expect(product).toEqual({
      short_name: "Dog Comb", name: "Stainless Steel Dog Comb", description: "A sturdy comb.", keywords: "tangles, knots",
      department: "Brushes and Combs", price: 10, in_stock: true, photo_url: "https://signed/a",
    });
  });

  it("shows out of stock as a plain no and missing details as empty", () => {
    const [product] = toPublicProducts(
      [{ short_name: "Shampoo", name: "Puppy Shampoo", shelf_price: 8.5, in_stock: false, photo_path: null }],
      new Map(),
    );
    expect(product.in_stock).toBe(false);
    expect(product.photo_url).toBeNull();
    expect(product.department).toBeNull();
    expect(product.description).toBe("");
  });

  it("lists only departments that have a public product, in the owner's order", () => {
    const row = (department: string | null, department_order: number | null) =>
      ({ short_name: "x", name: "x", shelf_price: 1, in_stock: true, photo_path: null, department, department_order });
    expect(publicDepartments([row("Dematting", 2), row(null, null), row("Brushes and Combs", 1), row("Dematting", 2)]))
      .toEqual(["Brushes and Combs", "Dematting"]);
  });
});
