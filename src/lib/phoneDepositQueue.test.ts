import { beforeEach, describe, expect, it, vi } from "vitest";
import { UncertainSendError, processQueue } from "../../supabase/functions/process-phone-booking-deposit-queue/processQueue";

const MIN = 60_000;
const START = Date.parse("2027-01-02T15:00:00.000Z");
let now: number;
let queue: any[];
let bookings: any[];
let sendSms: any;
let sendAlert: any;
let buildSms: any;

const TEXTED = ["sending", "sent", "unconfirmed"];

/** In-memory tables with the same two one-per-booking rules as the database. */
function fakeDb() {
  return {
    from(table: string) {
      const rows = table === "bookings" ? bookings : queue;
      const filters: ((r: any) => boolean)[] = [];
      let patch: any;
      const run = () => {
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (!patch) return { data: hit.map((r) => ({ ...r })), error: null };
        for (const r of hit) {
          const next = { ...r, ...patch };
          const clash = rows.some((o) => o !== r && o.booking_id === r.booking_id && (
            (TEXTED.includes(next.status) && TEXTED.includes(o.status)) || (next.alerted_at && o.alerted_at)));
          if (clash) return { data: null, error: { code: "23505", message: "duplicate" } };
          Object.assign(r, patch);
        }
        return { data: hit, error: null };
      };
      const q: any = {
        select: () => q, order: () => q, limit: () => q,
        update: (p: any) => ((patch = p), q),
        eq: (k: string, v: any) => (filters.push((r) => r[k] === v), q),
        is: (k: string, v: any) => (filters.push((r) => r[k] === v), q),
        in: (k: string, v: any[]) => (filters.push((r) => v.includes(r[k])), q),
        lte: (k: string, v: any) => (filters.push((r) => r[k] != null && r[k] <= v), q),
        gte: (k: string, v: any) => (filters.push((r) => r[k] >= v), q),
        or: (s: string) => {
          const at = s.split("next_attempt_at.lte.")[1];
          return filters.push((r) => r.next_attempt_at === null || r.next_attempt_at <= at), q;
        },
        maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
        then: (ok: any, bad: any) => Promise.resolve(run()).then(ok, bad),
      };
      return q;
    },
  };
}

const row = (id = "q1") => ({
  id, booking_id: "b1", customer_phone: "+447700900000", customer_name: "Test Customer", status: "pending",
  created_at: new Date(START).toISOString(), attempts: 0, next_attempt_at: null, alerted_at: null, sent_at: null, last_error: null,
});
const runAt = (minutes: number) => {
  now = START + minutes * MIN;
  return processQueue(fakeDb(), { now: () => now, buildSms, sendSms, sendAlert });
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  queue = [row()];
  bookings = [{ id: "b1", status: "Pending", deposit_paid: 0, customer_name: "Test Customer", dog_name: "Rex", booking_date: "2027-01-05", booking_time: "13:00:00" }];
  buildSms = vi.fn(async () => "text");
  sendSms = vi.fn(async () => {});
  sendAlert = vi.fn(async () => {});
});

describe("phone deposit text queue", () => {
  it("waits 3 minutes, then sends once and never again", async () => {
    await runAt(2);
    expect(sendSms).not.toHaveBeenCalled();
    for (const m of [3, 4, 10, 60]) await runAt(m);
    expect(sendSms).toHaveBeenCalledTimes(1);
    expect(queue[0].status).toBe("sent");
    expect(sendAlert).not.toHaveBeenCalled();
  });

  it("tries 3 times about 5 minutes apart, then emails staff once", async () => {
    sendSms.mockRejectedValue(new Error("Twilio: number <blocked>"));
    const tries: number[] = [];
    for (let m = 3; m <= 60; m++) {
      const before = sendSms.mock.calls.length;
      await runAt(m);
      if (sendSms.mock.calls.length > before) tries.push(m);
      if (m < 13) expect(sendAlert).not.toHaveBeenCalled();
    }
    expect(tries).toEqual([3, 8, 13]);
    expect(queue[0]).toMatchObject({ status: "failed", attempts: 3, last_error: "Twilio: number <blocked>" });
    expect(sendAlert).toHaveBeenCalledTimes(1);
    const html = sendAlert.mock.calls[0][2];
    for (const s of ["Test Customer", "+447700900000", "Rex", "2027-01-05 at 13:00", "number &#60;blocked&#62;"]) expect(html).toContain(s);
  });

  it("recovers when a retry works, without alerting staff", async () => {
    sendSms.mockRejectedValueOnce(new Error("busy"));
    for (const m of [3, 8, 13]) await runAt(m);
    expect(sendSms).toHaveBeenCalledTimes(2);
    expect(queue[0]).toMatchObject({ status: "sent", last_error: null });
    expect(sendAlert).not.toHaveBeenCalled();
  });

  it.each([
    ["a deposit is paid", { deposit_paid: 31.2 }],
    ["it is Confirmed", { status: "Confirmed" }],
    ["it was cancelled", { status: "Cancelled" }],
  ])("sends nothing when %s", async (_name, change) => {
    Object.assign(bookings[0], change);
    for (const m of [3, 8]) await runAt(m);
    expect(buildSms).not.toHaveBeenCalled();
    expect(sendSms).not.toHaveBeenCalled();
    expect(sendAlert).not.toHaveBeenCalled();
    expect(queue[0].status).toBe("skipped");
  });

  it("sends nothing when the deposit is paid before a retry or while the link is made", async () => {
    sendSms.mockRejectedValueOnce(new Error("busy"));
    await runAt(3);
    buildSms.mockImplementation(async () => ((bookings[0].deposit_paid = 31.2), "text"));
    await runAt(8);
    expect(sendSms).toHaveBeenCalledTimes(1);
    expect(queue[0].status).toBe("skipped");
  });

  it("does not text twice when runs overlap or a booking is queued twice", async () => {
    queue.push(row("q2"));
    await Promise.all([runAt(3), runAt(3)]);
    await runAt(4);
    expect(sendSms).toHaveBeenCalledTimes(1);
    expect(queue.map((r) => r.status).sort()).toEqual(["sent", "skipped"]);
  });

  it("does not retry when the text may have gone out, but alerts staff", async () => {
    sendSms.mockRejectedValue(new UncertainSendError("timeout"));
    for (const m of [3, 8, 13]) await runAt(m);
    expect(sendSms).toHaveBeenCalledTimes(1);
    expect(sendAlert).toHaveBeenCalledTimes(1);
  });

  it("alerts staff about a send that was cut off, without texting again", async () => {
    Object.assign(queue[0], { status: "sending", attempts: 1, next_attempt_at: new Date(START + 13 * MIN).toISOString() });
    await runAt(12);
    expect(sendAlert).not.toHaveBeenCalled();
    await runAt(13);
    expect(sendSms).not.toHaveBeenCalled();
    expect(sendAlert).toHaveBeenCalledTimes(1);
  });

  it("alerts once per booking, trying again only if the email itself failed", async () => {
    Object.assign(queue[0], { status: "failed", attempts: 3 });
    queue.push({ ...row("q2"), status: "failed", attempts: 3 });
    sendAlert.mockRejectedValue(new Error("email down"));
    await runAt(20);
    expect(queue.every((r) => r.alerted_at === null)).toBe(true);
    sendAlert.mockReset().mockResolvedValue(undefined);
    for (const m of [21, 22]) await runAt(m);
    expect(sendAlert).toHaveBeenCalledTimes(1);
  });
});
