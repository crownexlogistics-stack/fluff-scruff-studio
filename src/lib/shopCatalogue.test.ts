import { describe, it, expect } from "vitest";
import { toPublicProducts } from "../../supabase/functions/_shared/shopCatalogue";

describe("public shop catalogue", () => {
  it("sends only short name, name, price, in stock yes/no and a photo link", () => {
    const leaky = {
      id: "p1", short_name: "Dog Comb", name: "Stainless Steel Dog Comb", shelf_price: "10.00",
      in_stock: true, photo_path: "p1/a.jpg", cost_price: 4, stock: 7, low_stock_threshold: 2,
    };
    const [product] = toPublicProducts([leaky as never], new Map([["p1/a.jpg", "https://signed/a"]]));
    expect(Object.keys(product).sort()).toEqual(["in_stock", "name", "photo_url", "price", "short_name"]);
    expect(product).toEqual({
      short_name: "Dog Comb", name: "Stainless Steel Dog Comb", price: 10, in_stock: true, photo_url: "https://signed/a",
    });
  });

  it("shows out of stock as a plain no and a missing photo as none", () => {
    const [product] = toPublicProducts(
      [{ short_name: "Shampoo", name: "Puppy Shampoo", shelf_price: 8.5, in_stock: false, photo_path: null }],
      new Map(),
    );
    expect(product.in_stock).toBe(false);
    expect(product.photo_url).toBeNull();
  });
});
