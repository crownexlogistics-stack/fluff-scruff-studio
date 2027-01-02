import { describe, expect, it } from "vitest";
import { buildRescheduledBooking, moveBooking } from "../../supabase/functions/phone-booking/rescheduleBooking";

const old = {
  id: "old", status: "Confirmed", booking_date: "2027-01-08", booking_time: "08:00:00",
  customer_name: "Test Customer", customer_phone: "+447700900000", customer_email: "test@example.com",
  dog_name: "Rex", breed_id: "breed", service_id: "service", staff_id: "staff", duration_minutes: 120,
  total_price: 57, deposit_paid: 34.2, stripe_payment_id: "pi_1", extra_stripe_payment_ids: ["pi_2"],
  notes: "Nervous around dryers", voucher_code: "FS-1", voucher_amount: 10,
};
const slot = { date: "2027-01-11", time: "08:30", staffId: "staff2", serviceId: "service", duration: 120 };

/** Small in-memory stand-in for the database client. */
function fakeDb(tables: Record<string, any[]>, opts: { failCancel?: boolean } = {}) {
  // Mirrors the database trigger: a voucher still linked when its booking is cancelled is forfeited.
  const forfeited: string[] = [];
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const filters: [string, any][] = [];
    let op = "select";
    let payload: any;
    const run = () => {
      const hit = rows.filter((r) => filters.every(([k, v]) => r[k] === v));
      if (op === "insert") {
        const added = [payload].flat().map((p) => ({ id: "new", ...p }));
        rows.push(...added);
        return { data: added, error: null };
      }
      if (op === "delete") tables[table] = rows.filter((r) => !hit.includes(r));
      if (op === "update") {
        if (table === "bookings" && opts.failCancel) return { data: null, error: { message: "boom" } };
        for (const r of hit) {
          Object.assign(r, payload);
          if (table === "bookings" && payload.status === "Cancelled") {
            for (const v of tables.gift_vouchers ?? []) if (v.redeemed_booking_id === r.id) forfeited.push(v.id);
          }
        }
      }
      return { data: hit, error: null };
    };
    const q: any = {
      select: () => q,
      insert: (p: any) => ((op = "insert"), (payload = p), q),
      update: (p: any) => ((op = "update"), (payload = p), q),
      delete: () => ((op = "delete"), q),
      eq: (k: string, v: any) => (filters.push([k, v]), q),
      single: async () => { const r = run(); return { data: r.data?.[0], error: r.error }; },
      then: (ok: any, bad: any) => Promise.resolve(run()).then(ok, bad),
    };
    return q;
  };
  return { client: { from }, forfeited };
}

const seed = () => ({
  bookings: [{ ...old }],
  booking_addons: [{ id: "a", booking_id: "old", addon_id: "extra", added_by_staff: false }],
  gift_vouchers: [{ id: "v", redeemed_booking_id: "old" }],
  coupon_usages: [{ id: "c", booking_id: "old" }],
  package_sessions: [],
} as Record<string, any[]>);

describe("phone reschedule", () => {
  it("copies payment, contact, service, price and notes to the new slot", () => {
    expect(buildRescheduledBooking(old, slot)).toMatchObject({
      deposit_paid: 34.2, stripe_payment_id: "pi_1", extra_stripe_payment_ids: ["pi_2"],
      customer_email: "test@example.com", customer_name: "Test Customer", dog_name: "Rex",
      breed_id: "breed", service_id: "service", total_price: 57, status: "Confirmed",
      booking_date: "2027-01-11", booking_time: "08:30", staff_id: "staff2",
      notes: "Nervous around dryers\nRescheduled from 2027-01-08 08:00 via AI phone receptionist",
    });
  });

  it("confirms when the old booking was Confirmed or had a deposit, otherwise stays Pending", () => {
    const status = (o: any) => buildRescheduledBooking({ ...old, ...o }, slot).status;
    expect(status({ status: "Pending", deposit_paid: 10 })).toBe("Confirmed");
    expect(status({ status: "Confirmed", deposit_paid: 0 })).toBe("Confirmed");
    expect(status({ status: "Pending", deposit_paid: 0 })).toBe("Pending");
  });

  it("moves the deposit once, with the voucher, coupon and extras, and cancels without forfeiting", async () => {
    const tables = seed();
    const db = fakeDb(tables);
    await moveBooking(db.client, old, slot);
    const before = tables.bookings.find((b) => b.id === "old");
    expect(before).toMatchObject({ status: "Cancelled", deposit_paid: 0, stripe_payment_id: null });
    // Still recognised as recorded, so payment matching never credits the cancelled booking again.
    expect(before.extra_stripe_payment_ids).toEqual(["pi_1", "pi_2"]);
    expect(tables.bookings.filter((b) => b.stripe_payment_id === "pi_1").map((b) => b.id)).toEqual(["new"]);
    expect(tables.gift_vouchers[0].redeemed_booking_id).toBe("new");
    expect(tables.coupon_usages[0].booking_id).toBe("new");
    expect(tables.booking_addons.some((a) => a.booking_id === "new" && a.addon_id === "extra")).toBe(true);
    expect(db.forfeited).toEqual([]);
  });

  it("leaves the original appointment intact when the move fails", async () => {
    const tables = seed();
    await expect(moveBooking(fakeDb(tables, { failCancel: true }).client, old, slot)).rejects.toThrow("boom");
    expect(tables.bookings).toEqual([old]);
    expect(tables.gift_vouchers[0].redeemed_booking_id).toBe("old");
  });
});
