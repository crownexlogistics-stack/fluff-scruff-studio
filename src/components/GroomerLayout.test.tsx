import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { GroomerLayout } from "./GroomerLayout";

const state = vi.hoisted(() => ({ customer: false, ai: 7, sms: 3 }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { email: "fixture" }, signOut: vi.fn() }) }));
vi.mock("@/hooks/useIdleLogout", () => ({ useIdleLogout: vi.fn() }));
vi.mock("@/hooks/useStaffIsCustomer", () => ({ useStaffIsCustomer: () => ({ hasCustomerBookings: state.customer }) }));
vi.mock("@/hooks/useUnassignedInboxCount", () => ({ useUnassignedInboxCount: () => state.ai }));
vi.mock("@/hooks/useUnreadSmsCount", () => ({ useUnreadSmsCount: () => ({ totalUnread: state.sms }) }));
vi.mock("@/components/ai-inbox/InboxBellButton", () => ({ InboxBellButton: () => null }));
vi.mock("@/components/SystemStatusBanner", () => ({ SystemStatusBanner: () => null }));
afterEach(() => { cleanup(); state.customer = false; state.ai = 7; state.sms = 3; });

const groups = [
  ["Today", ["My Day", "Assistant", "My Bookings", "Needs Me"]],
  ["Salon floor", ["Shop", "Packages", "Requests", "My Earnings"]],
  ["Customers", ["Customer Messages", "Email Inbox", "Phone Intakes", "Specialty Grooming"]],
  ["Reference", ["Breeds", "Documents", "Placements", "Blocked Customers"]],
] as const;
const targets = ["/portal", "/portal/assistant", "/portal/bookings", "/ai-inbox", "/shop", "/admin/packages", "/portal/purchases", "/portal/finance", "/portal/messages", "/portal/inbox", "/phone-intakes", "/specialty-grooming", "/portal/breeds", "/portal/documents", "/placements", "/blacklist"];

it("keeps all 16 existing links exactly once, grouped in journey order with their original destinations", () => {
  render(<MemoryRouter initialEntries={["/shop"]}><GroomerLayout>Content</GroomerLayout></MemoryRouter>);
  const nav = screen.getByRole("navigation");
  const links = within(nav).getAllByRole("link");
  expect(links).toHaveLength(16);
  expect(links.map(link => link.getAttribute("href"))).toEqual(targets);
  for (const [heading, names] of groups) {
    const group = within(nav).getByText(heading, { exact: true }).parentElement!;
    expect(within(group).getAllByRole("link").map(link => link.querySelector("span.flex-1")?.textContent)).toEqual([...names]);
    for (const name of names) expect(within(nav).getAllByText(name, { exact: true })).toHaveLength(1);
  }
  expect(within(nav).getByRole("link", { name: "Shop" })).toHaveClass("bg-primary/25");
  expect(within(within(nav).getByRole("link", { name: "Needs Me 7" })).getByText("7")).toHaveClass("bg-destructive");
  expect(within(within(nav).getByRole("link", { name: "Customer Messages 3" })).getByText("3")).not.toHaveClass("bg-destructive");
  expect(within(nav).queryByText("New")).not.toBeInTheDocument();
  expect(within(nav).queryByText("My dog's bookings")).not.toBeInTheDocument();
});

it("preserves the conditional personal-bookings link and hides zero-count badges", () => {
  state.customer = true; state.ai = 0; state.sms = 0;
  render(<MemoryRouter><GroomerLayout>Content</GroomerLayout></MemoryRouter>);
  const nav = screen.getByRole("navigation");
  expect(within(nav).getAllByRole("link")).toHaveLength(17);
  expect(within(nav).getByRole("link", { name: "My dog's bookings" })).toHaveAttribute("href", "/my-pets");
  expect(within(nav).getByRole("link", { name: /^Needs Me$/ })).toHaveTextContent(/^Needs Me$/);
  expect(within(nav).getByRole("link", { name: /^Customer Messages$/ })).toHaveTextContent(/^Customer Messages$/);
});