import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { AppSidebar } from "./AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";

const state = vi.hoisted(() => ({
  role: "director" as string | null,
  hasCustomerBookings: false,
  totalUnread: 4,
  aiInboxUnread: 2,
  urgentPurchaseCount: 3,
  newErrorCount: 5,
  newAcademyCount: 6,
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "fixture", email: "fixture@example.com" }, signOut: vi.fn() }) }));
vi.mock("@/hooks/useUserRole", () => ({ useUserRole: () => ({ role: state.role }) }));
vi.mock("@/hooks/useStaffIsCustomer", () => ({ useStaffIsCustomer: () => ({ hasCustomerBookings: state.hasCustomerBookings }) }));
vi.mock("@/hooks/useUnreadSmsCount", () => ({ useUnreadSmsCount: () => ({ totalUnread: state.totalUnread }) }));
vi.mock("@/hooks/useUnassignedInboxCount", () => ({ useUnassignedInboxCount: () => state.aiInboxUnread }));
vi.mock("@/hooks/useUrgentPurchaseRequests", () => ({ useUrgentPurchaseRequests: () => state.urgentPurchaseCount }));
vi.mock("@/hooks/useNewErrorReportsCount", () => ({ useNewErrorReportsCount: () => state.newErrorCount }));
vi.mock("@/hooks/useNewAcademyEnquiriesCount", () => ({ useNewAcademyEnquiriesCount: () => state.newAcademyCount }));

afterEach(() => {
  cleanup();
  state.role = "director";
  state.hasCustomerBookings = false;
  state.totalUnread = 4;
  state.aiInboxUnread = 2;
  state.urgentPurchaseCount = 3;
  state.newErrorCount = 5;
  state.newAcademyCount = 6;
});

const groups = [
  ["TODAY", [
    ["Dashboard", "/admin"], ["Bookings", "/bookings"], ["Messages", "/messages"],
    ["Shared Inbox", "/admin/inbox"], ["AI Inbox", "/ai-inbox"], ["Phone Intakes", "/phone-intakes"],
    ["Specialty Grooming", "/specialty-grooming"],
  ]],
  ["SALES & MONEY", [
    ["Finance", "/finance"], ["Services", "/services"], ["Add-Ons", "/add-ons"],
    ["Package Deals", "/admin/packages"], ["Package Health", "/admin/packages/health"],
    ["Gift Vouchers", "/gift-vouchers"], ["Shop", "/shop"], ["Breeds", "/breeds"],
  ]],
  ["MARKETING & CUSTOMERS", [
    ["Customers", "/marketing/customers"], ["Blacklist", "/blacklist"], ["Coupons", "/admin/coupons"],
    ["Email Marketing", "/marketing/email"], ["SMS Marketing", "/marketing/sms"],
    ["Booking Analytics", "/marketing/analytics"], ["Enquiries", "/admin/academy"],
  ]],
  ["TEAM", [
    ["Manage Staff", "/staff"], ["Booking Priority", "/staff/priority"], ["Work Schedule", "/staff/schedule"],
    ["Placements", "/placements"], ["Purchase Orders", "/purchase-orders"], ["Incident Reports", "/staff/incidents"],
    ["Risk Assessments", "/staff/risk-assessments"], ["Room Rules", "/staff/rules"],
  ]],
  ["AI", [
    ["Conversations", "/admin/scruff/conversations"], ["Handoffs", "/admin/scruff/handoffs"],
    ["Settings", "/admin/scruff/settings"], ["Control Panel", "/admin/ai-receptionist"],
    ["Director Assistant", "/admin/director-assistant"],
  ]],
  ["SYSTEM", [
    ["Users", "/admin/users"], ["Terms & Conditions", "/admin/terms"], ["Activity Log", "/admin/activity-log"],
    ["Duplicate Report", "/admin/duplicate-report"], ["Error Reports", "/admin/error-reports"],
    ["System Health", "/admin/health"], ["Tests", "/admin/tests"], ["Wix Migration", "/admin/migration"],
    ["Historical Data", "/admin/historical"],
  ]],
] as const;

function renderSidebar(defaultOpen = true) {
  return render(
    <MemoryRouter initialEntries={["/admin"]}>
      <SidebarProvider defaultOpen={defaultOpen}><AppSidebar /></SidebarProvider>
    </MemoryRouter>,
  );
}

function sidebarElement() {
  return document.querySelector('[data-sidebar="sidebar"]') as HTMLElement;
}

it("keeps every existing item exactly once in the requested groups and order", () => {
  renderSidebar();
  const sidebar = sidebarElement();
  const links = within(sidebar).getAllByRole("link");
  expect(links).toHaveLength(44);

  for (const [label, expectedItems] of groups) {
    const group = within(sidebar).getByText(label, { exact: true }).closest('[data-sidebar="group"]') as HTMLElement;
    const groupLinks = within(group).getAllByRole("link");
    expect(groupLinks.map((link) => [link.querySelector("span.flex-1")?.textContent, link.getAttribute("href")])).toEqual(expectedItems);
  }

  expect(new Set(links.map((link) => link.getAttribute("href"))).size).toBe(44);
  expect(within(sidebar).getByRole("link", { name: "Dashboard" })).toHaveClass("bg-sidebar-accent");
  expect(sidebar).not.toHaveTextContent("🤖");
  expect(sidebar).not.toHaveTextContent("🐾");
});

it("preserves every badge hook and its red presentation", () => {
  renderSidebar();
  const sidebar = sidebarElement();
  const badges = [
    ["Messages 4", "4"], ["AI Inbox 2", "2"], ["Enquiries 6", "6"],
    ["Purchase Orders 3", "3"], ["Error Reports 5", "5"],
  ];
  for (const [name, count] of badges) {
    expect(within(within(sidebar).getByRole("link", { name })).getByText(count)).toHaveClass("bg-destructive");
  }
});

it.each([
  ["director", 44, true, true],
  ["manager", 32, false, true],
  ["groomer", 31, false, false],
] as const)("shows only the existing role-appropriate groups and items for %s", (role, count, system, academy) => {
  state.role = role;
  renderSidebar();
  const sidebar = sidebarElement();
  expect(within(sidebar).getAllByRole("link")).toHaveLength(count);
  expect(within(sidebar).queryByText("SYSTEM", { exact: true }) !== null).toBe(system);
  expect(within(sidebar).queryByText("Enquiries", { exact: true }) !== null).toBe(academy);
  expect(within(sidebar).queryByText("Breeds", { exact: true }) !== null).toBe(role === "director");
  expect(within(sidebar).queryByText("Control Panel", { exact: true }) !== null).toBe(role === "director");
  expect(within(sidebar).queryByText("Director Assistant", { exact: true }) !== null).toBe(role === "director");
});

it("keeps collapsed icon mode and the conditional footer link", () => {
  state.role = "groomer";
  state.hasCustomerBookings = true;
  renderSidebar(false);
  const sidebar = sidebarElement();
  expect(document.querySelector('[data-state="collapsed"]')).not.toBeNull();
  expect(within(sidebar).getAllByRole("link")).toHaveLength(32);
  expect(within(sidebar).queryByText("Dashboard", { exact: true })).not.toBeInTheDocument();
  expect(sidebar.querySelector('a[href="/my-pets"]')).not.toBeNull();
  expect(sidebar.querySelector('[data-sidebar="footer"] button')).not.toBeNull();
  expect(sidebar).not.toHaveTextContent("My Dog's Bookings 🐾");
});
