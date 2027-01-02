import { describe, expect, it } from "vitest";
import { buildRescheduleLogs, moveBooking, needsDeposit } from "../../supabase/functions/phone-booking/rescheduleBooking";

const old = {
  id: "b1", status: "Confirmed", booking_date: "2027-01-08", booking_time: "08:00:00",
  customer_name: "Test Customer", customer_phone: "+447700900000", customer_email: "test@example.com",
  dog_name: "Rex", service_id: "service", staff_id: "staff", duration_minutes: 120, booking_source: "online",
  total_price: 57, deposit_paid: 34.2, stripe_payment_id: "pi_1", extra_stripe_payment_ids: ["pi_2"],
  notes: "Nervous around dryers", sms_24h_sent: true, sms_2h_sent: true,
};
const slot = { date: "2027-01-11", time: "08:30", staffId: "staff2" };

/** In-memory bookings table that only supports updates: an insert or delete would throw. */
function fakeDb(rows: any[], error: { message: string } | null = null) {
  return {
    from: (table: string) => {
      expect(table).toBe("bookings");
      let payload: any;
      const filters: [string, any][] = [];
      const q: any = {
        update: (p: any) => ((payload = p), q),
        eq: (k: string, v: any) => (filters.push([k, v]), q),
        select: async () => {
          if (error) return { data: null, error };
          const hit = rows.filter((r) => filters.every(([k, v]) => r[k] === v));
          hit.forEach((r) => Object.assign(r, payload));
          return { data: hit, error: null };
        },
      };
      return q;
    },
  };
}

describe("phone reschedule", () => {
  it("moves the same booking, resets reminders and leaves everything else untouched", async () => {
    const rows = [{ ...old }];
    await moveBooking(fakeDb(rows), old, slot);
    expect(rows).toEqual([{
      ...old, booking_date: "2027-01-11", booking_time: "08:30", staff_id: "staff2",
      sms_24h_sent: false, sms_2h_sent: false,
    }]);
  });

  it("leaves the original appointment unchanged when the move is refused", async () => {
    const rows = [{ ...old }];
    await expect(moveBooking(fakeDb(rows, { message: "slot held" }), old, slot)).rejects.toThrow("slot held");
    expect(rows).toEqual([old]);
  });

  it("does not move a booking that was cancelled during the call", async () => {
    const rows = [{ ...old, status: "Cancelled" }];
    await expect(moveBooking(fakeDb(rows), old, slot)).rejects.toThrow("changed while");
    expect(rows[0].booking_date).toBe("2027-01-08");
  });

  it("records the move as an AI call in the staff history format and the activity log", () => {
    const { history, activity } = buildRescheduleLogs(old, slot);
    expect(history).toEqual({
      booking_id: "b1", event_type: "rescheduled", performed_by: "AI call",
      old_date: "2027-01-08", old_time: "08:00", new_date: "2027-01-11", new_time: "08:30",
      note: "Rescheduled from 2027-01-08 08:00 to 2027-01-11 08:30",
    });
    expect(activity).toMatchObject({
      booking_id: "b1", staff_id: "staff2", action_type: "reschedule",
      action_summary: "AI call: Rescheduled Test Customer from 2027-01-08 08:00 to 2027-01-11 08:30",
    });
  });

  it("only asks for a deposit when nothing is paid and the booking is not confirmed", () => {
    expect(needsDeposit({ status: "Pending", deposit_paid: 0 })).toBe(true);
    expect(needsDeposit({ status: "Pending", deposit_paid: 10 })).toBe(false);
    expect(needsDeposit({ status: "Confirmed", deposit_paid: 0 })).toBe(false);
  });
});
