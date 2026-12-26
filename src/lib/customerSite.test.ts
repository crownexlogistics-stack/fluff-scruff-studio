import { describe, expect, it } from "vitest";
import { isCustomerSitePath } from "./customerSite";

describe("customer website look scope", () => {
  it("covers the public customer pages", () => {
    for (const path of ["/", "/packages", "/salon-shop", "/vouchers", "/academy", "/terms", "/book", "/book/", "/booking-success", "/v/abc123"]) {
      expect(isCustomerSitePath(path), path).toBe(true);
    }
  });

  it("never covers staff, groomer or admin pages", () => {
    for (const path of ["/admin", "/admin/users", "/portal", "/portal/bookings", "/shop", "/staff", "/bookings", "/finance", "/gift-vouchers", "/my-pets", "/placements", "/vouchers-admin"]) {
      expect(isCustomerSitePath(path), path).toBe(false);
    }
  });
});
