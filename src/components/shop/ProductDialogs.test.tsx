import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { ProductDialog } from "./ProductDialogs";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("./shopData", () => ({
  PHOTO_BUCKET: "shop-products", shopError: (e: Error) => e.message,
  useRefreshShop: () => vi.fn(), useShopGroomers: () => ({ data: [] }),
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("preserves a typed decimal point and saves £3.03 rather than £303 for both prices", async () => {
  rpc.mockResolvedValue({ data: "test-product", error: null });
  render(<QueryClientProvider client={new QueryClient()}><ProductDialog product={null} onClose={vi.fn()} /></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Test brush" } });
  fireEvent.change(screen.getByLabelText("Short name"), { target: { value: "Brush" } });
  for (const label of ["Shelf price (£)", "Cost price (£)"]) {
    const input = screen.getByLabelText(label);
    for (const value of ["", "3", "3.", "3.0", "3.03"]) {
      fireEvent.change(input, { target: { value } });
      expect(input).toHaveValue(value);
    }
  }
  fireEvent.click(screen.getByRole("button", { name: /^Add product$/ }));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("shop_save_product", expect.objectContaining({ _shelf_price: 3.03, _cost_price: 3.03 })));
});