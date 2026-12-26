import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { GroomerStorefront } from "./GroomerStorefront";

const { rpc, from, products } = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(),
  products: [{ id: "brush", name: "Full brush name", short_name: "Brush", shelf_price: 5.49, stock: 0, photo_url: "/brush.jpg", photo_path: null }],
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from } }));
vi.mock("./groomerShopData", () => ({ useGroomerProducts: () => ({ data: products, isLoading: false }) }));
vi.mock("./GroomerRecentSales", () => ({ GroomerRecentSales: () => null }));
vi.mock("./shopData", () => ({ shopError: (e: Error) => e.message, useRefreshShop: () => vi.fn() }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function openProduct(stock: number) {
  products[0].stock = stock;
  from.mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({ data: { description: "Gently removes loose fur.", shop_departments: { name: "Brushes and Combs" } }, error: null }) }) }) });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GroomerStorefront /></QueryClientProvider>);
  fireEvent.click(screen.getByTestId("groomer-product-brush"));
}

it("opens out-of-stock details but cannot submit a sale", async () => {
  openProduct(0);
  expect(screen.getByRole("heading", { name: "Product details" })).toBeVisible();
  expect(await screen.findByText("Gently removes loose fur.")).toBeVisible();
  expect(screen.getByText("Brushes and Combs")).toBeVisible();
  expect(screen.getByText("£5.49")).toBeVisible();
  expect(screen.getAllByText("Out of stock")).toHaveLength(2);
  const blocked = screen.getByRole("button", { name: "Out of stock, can't be sold" });
  expect(blocked).toBeDisabled();
  expect(screen.queryByRole("combobox", { name: "Quantity" })).not.toBeInTheDocument();
  fireEvent.click(blocked);
  fireEvent.submit(blocked.closest("form")!);
  expect(rpc).not.toHaveBeenCalled();
  expect(from).toHaveBeenCalledWith("shop_products");
});

it("keeps an in-stock product sellable with the existing quantity and sale call", async () => {
  rpc.mockResolvedValue({ error: null });
  openProduct(3);
  expect(screen.getByRole("heading", { name: "Record a sale" })).toBeVisible();
  expect(await screen.findByText("Gently removes loose fur.")).toBeVisible();
  expect(screen.getByRole("combobox", { name: "Quantity" })).toBeVisible();
  const confirm = screen.getByRole("button", { name: "Confirm sale" });
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("shop_record_sale", { _product: "brush", _quantity: 1 }));
});