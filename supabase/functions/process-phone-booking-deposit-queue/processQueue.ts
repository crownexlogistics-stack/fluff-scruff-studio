// Rules for the phone deposit text: when to send, retry, skip and alert staff.
// No Deno or network imports here so the rules can be unit-tested from src/.

export const MAX_ATTEMPTS = 3;
const WAIT_MS = 3 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const STUCK_MS = 10 * 60 * 1000;
const ALERT_WINDOW_MS = 24 * 60 * 60 * 1000;
const UNIQUE_VIOLATION = "23505";
const TABLE = "phone_booking_deposit_queue";

/** The text may have gone out, so trying again could send it twice. */
export class UncertainSendError extends Error {}
/** Trying again cannot help. */
export class PermanentError extends Error {}

export interface Deps {
  now: () => number;
  /** Creates the payment link and returns the finished text. */
  buildSms: (row: any, booking: any) => Promise<string>;
  sendSms: (phone: string, body: string) => Promise<void>;
  sendAlert: (bookingId: string, subject: string, html: string) => Promise<void>;
}

const iso = (ms: number) => new Date(ms).toISOString();
const message = (e: any) => String(e?.message || e).slice(0, 1000);
const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Why this booking must not be asked for a deposit, or null when it should be. */
export function skipReason(booking: any): string | null {
  if (Number(booking.deposit_paid || 0) > 0) return "Deposit already paid";
  if (booking.status !== "Pending") return `Booking is already ${booking.status}`;
  return null;
}

export function buildAlert(row: any, booking: any) {
  const name = row.customer_name || booking.customer_name || "Customer";
  const time = String(booking.booking_time || "").slice(0, 5);
  const unsure = row.status === "unconfirmed";
  const lines: [string, unknown][] = [
    ["Customer", name],
    ["Phone", row.customer_phone],
    ["Dog", booking.dog_name || "not given"],
    ["Booking", `${booking.booking_date} at ${time}`],
    ["Reason", row.last_error || "Unknown"],
  ];
  return {
    subject: `Deposit text ${unsure ? "may not have been" : "not"} sent — please call ${name}`,
    html:
      `<h2>Please call this customer about their deposit</h2><p>${
        unsure
          ? "We could not confirm whether the deposit text for this phone booking was sent. It was not tried again, to avoid texting them twice."
          : "The deposit text for this phone booking could not be sent."
      }</p>` + lines.map(([k, v]) => `<p><strong>${k}:</strong> ${esc(v)}</p>`).join(""),
  };
}

async function sendDueTexts(db: any, deps: Deps) {
  const { data: queue, error } = await db.from(TABLE)
    .select("id, booking_id, customer_phone, customer_name, attempts, next_attempt_at")
    .eq("status", "pending")
    .lte("created_at", iso(deps.now() - WAIT_MS))
    .or(`next_attempt_at.is.null,next_attempt_at.lte.${iso(deps.now())}`)
    .order("created_at", { ascending: true })
    .limit(20);
  if (error) throw new Error(error.message);

  const results: { id: string; status: string }[] = [];
  for (const row of queue || []) {
    const attempts = row.attempts + 1;
    // Claim the row first: an overlapping run, or a second request for the same
    // booking, then finds nothing to claim and cannot text the customer again.
    const { data: claimed, error: claimError } = await db.from(TABLE)
      .update({ status: "sending", attempts, next_attempt_at: iso(deps.now() + STUCK_MS) })
      .eq("id", row.id).eq("status", "pending").eq("attempts", row.attempts)
      .select("id");

    const finish = async (values: Record<string, unknown>) => {
      const { error: saveError } = await db.from(TABLE).update(values).eq("id", row.id);
      if (saveError) console.error("[deposit-queue] could not save result", row.id, saveError);
      results.push({ id: row.id, status: String(values.status) });
    };

    if (claimError?.code === UNIQUE_VIOLATION) {
      await finish({ status: "skipped", last_error: "Deposit text already sent for this booking" });
      continue;
    }
    if (claimError) {
      console.error("[deposit-queue] claim failed", row.id, claimError);
      continue;
    }
    if (!claimed?.length) continue;

    try {
      const readBooking = async () => {
        const { data, error: readError } = await db.from("bookings")
          .select("id, status, deposit_paid, total_price, dog_name, customer_name, customer_email, services(name)")
          .eq("id", row.booking_id).maybeSingle();
        if (readError) throw new Error(readError.message);
        if (!data) throw new PermanentError("Booking not found");
        return data;
      };
      const booking = await readBooking();
      let skip = skipReason(booking);
      let body = "";
      if (!skip) {
        body = await deps.buildSms(row, booking);
        // Creating the link takes a moment, so check again right before texting.
        skip = skipReason(await readBooking());
      }
      if (skip) {
        await finish({ status: "skipped", last_error: skip });
        continue;
      }
      await deps.sendSms(row.customer_phone, body);
      await finish({ status: "sent", sent_at: iso(deps.now()), last_error: null });
    } catch (e) {
      console.error("[deposit-queue] failed", row.id, "attempt", attempts, e);
      const last_error = message(e);
      if (e instanceof UncertainSendError) await finish({ status: "unconfirmed", last_error });
      else if (e instanceof PermanentError || attempts >= MAX_ATTEMPTS) await finish({ status: "failed", last_error });
      else await finish({ status: "pending", last_error, next_attempt_at: iso(deps.now() + RETRY_MS) });
    }
  }
  return results;
}

/** A run that died mid-send leaves its row on "sending"; staff must hear about it. */
async function releaseStuck(db: any, deps: Deps) {
  const { error } = await db.from(TABLE)
    .update({ status: "unconfirmed", last_error: "Sending was interrupted" })
    .eq("status", "sending").lte("next_attempt_at", iso(deps.now()));
  if (error) console.error("[deposit-queue] could not release stuck rows", error);
}

async function alertStaff(db: any, deps: Deps) {
  const { data: rows, error } = await db.from(TABLE)
    .select("id, booking_id, customer_phone, customer_name, status, last_error")
    .in("status", ["failed", "unconfirmed"])
    .is("alerted_at", null)
    .gte("created_at", iso(deps.now() - ALERT_WINDOW_MS))
    .order("created_at", { ascending: true })
    .limit(20);
  if (error) {
    console.error("[deposit-queue] could not read failures", error);
    return 0;
  }

  let alerts = 0;
  for (const row of rows || []) {
    const { data: booking, error: readError } = await db.from("bookings")
      .select("customer_name, dog_name, booking_date, booking_time")
      .eq("id", row.booking_id).maybeSingle();
    if (readError || !booking) continue;
    // A duplicate-key error here means this booking has already been alerted.
    const { data: claimed, error: claimError } = await db.from(TABLE)
      .update({ alerted_at: iso(deps.now()) })
      .eq("id", row.id).is("alerted_at", null).select("id");
    if (claimError || !claimed?.length) continue;
    try {
      const { subject, html } = buildAlert(row, booking);
      await deps.sendAlert(row.booking_id, subject, html);
      alerts++;
    } catch (e) {
      console.error("[deposit-queue] alert email failed, will try again", row.id, e);
      await db.from(TABLE).update({ alerted_at: null }).eq("id", row.id);
    }
  }
  return alerts;
}

export async function processQueue(db: any, deps: Deps) {
  await releaseStuck(db, deps);
  const results = await sendDueTexts(db, deps);
  const alerts = await alertStaff(db, deps);
  return { processed: results.length, results, alerts };
}
