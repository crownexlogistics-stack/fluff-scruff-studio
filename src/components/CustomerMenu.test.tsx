import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { CustomerMenu } from "./CustomerMenu";
import { CustomerHeader } from "./customer-portal/CustomerHeader";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null, signOut: vi.fn() }) }));
vi.mock("@/hooks/useUserRole", () => ({ useUserRole: () => ({ role: null }) }));
vi.mock("@/components/shop/publicShopData", () => ({ usePublicShop: () => ({ data: { products: [{ in_stock: false }] } }) }));

afterEach(cleanup);
function Location() { const location = useLocation(); return <output data-testid="destination">{location.pathname}{location.hash}</output>; }
function setup() { return render(<MemoryRouter initialEntries={["/salon-shop"]}><div data-testid="header"><CustomerMenu /></div><Location /></MemoryRouter>); }

describe("shared customer menu", () => {
  it("opens outside its header and Escape closes it and releases the background", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    const dialog = await screen.findByRole("dialog");
    expect(screen.getByTestId("header").contains(dialog)).toBe(false);
    expect(document.body).toHaveAttribute("data-scroll-locked");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.body).not.toHaveAttribute("data-scroll-locked");
  });
  it("an inner-page section link returns to the homepage anchor and closes", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    fireEvent.click(await screen.findByRole("link", { name: "Services" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("destination")).toHaveTextContent("/#services");
    expect(document.body).not.toHaveAttribute("data-scroll-locked");
  });
  it("X closes and restores scrolling even when the shop contains only out-of-stock products", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    expect(await screen.findByRole("link", { name: "Shop" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Close menu" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.body).not.toHaveAttribute("data-scroll-locked");
  });
  it("tapping the dim area closes the menu and releases scrolling", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    fireEvent.click(await screen.findByTestId("customer-menu-overlay"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.body).not.toHaveAttribute("data-scroll-locked");
  });
  it("the customer account header uses the same menu and closes when navigating", async () => {
    render(<MemoryRouter initialEntries={["/my-pets"]}><CustomerHeader user={null} signOut={vi.fn()} /><Location /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    fireEvent.click(await screen.findByRole("link", { name: "Package Deals" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("destination")).toHaveTextContent("/packages");
    expect(document.body).not.toHaveAttribute("data-scroll-locked");
  });
});
