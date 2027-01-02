// Moves a booking to a new date/time for the phone receptionist.
// The new row is created first and the old one is cancelled last, so a failure
// part-way never leaves the customer without an appointment.
// No Deno or network imports here so the rules can be unit-tested from src/.

const hhmm = (t: unknown) => String(t || "").slice(0, 5);

/** Confirmed if the old booking was Confirmed or money was already paid. */
export function rescheduledStatus(old: any): "Confirmed" | "Pending" {
  return old.status === "Confirmed" || Number(old.deposit_paid || 0) > 0 ? "Confirmed" : "Pending";
}

export function rescheduledNotes(old: any): string {
  const line = `Rescheduled from ${old.booking_date} ${hhmm(old.booking_time)} via AI phone receptionist`;
  const kept = String(old.notes || "").trim();
  return kept ? `${kept}\n${line}` : line;
}

export interface NewSlot {
  date: string;
  time: string;
  staffId: string;
  serviceId: string | null;
  duration: number;
}

/** The new booking row: everything from the old one except the slot. */
export function buildRescheduledBooking(old: any, slot: NewSlot) {
  const paid = Number(old.deposit_paid || 0);
  return {
    customer_name: old.customer_name,
    customer_phone: old.customer_phone,
    customer_email: old.customer_email ?? null,
    dog_name: old.dog_name,
    breed_id: old.breed_id ?? null,
    service_id: old.service_id ?? slot.serviceId,
    staff_id: slot.staffId,
    booking_date: slot.date,
    booking_time: slot.time,
    duration_minutes: slot.duration,
    total_price: old.total_price,
    deposit_paid: paid,
    stripe_payment_id: old.stripe_payment_id ?? null,
    extra_stripe_payment_ids: old.extra_stripe_payment_ids ?? [],
    // A voucher only counts once paid; an unpaid hold is released with the old booking.
    voucher_code: paid > 0 ? old.voucher_code ?? null : null,
    voucher_amount: paid > 0 ? Number(old.voucher_amount || 0) : 0,
    is_groomers_own_customer: old.is_groomers_own_customer ?? false,
    referral_source: old.referral_source ?? null,
    campaign_id: old.campaign_id ?? null,
    status: rescheduledStatus(old),
    booking_source: "phone_ai",
    created_by_staff: "AI Receptionist",
    notes: rescheduledNotes(old),
  };
}

/**
 * What the old row becomes. Its money is cleared because it now lives on the
 * new row: refund matching expects one booking per stripe_payment_id. The ids
 * stay in extra_stripe_payment_ids so a replayed Stripe event or the payment
 * reconciler sees them as already recorded and never credits this row again.
 */
export function buildCancelledOriginal(old: any) {
  return {
    status: "Cancelled",
    deposit_paid: 0,
    stripe_payment_id: null,
    extra_stripe_payment_ids: [
      ...new Set([old.stripe_payment_id, ...(old.extra_stripe_payment_ids ?? [])].filter(Boolean)),
    ],
    voucher_code: null,
    voucher_amount: 0,
  };
}

// Records tied to the booking that must follow it. Moved before the old row is
// cancelled, so the cancel triggers find no voucher to forfeit and no package
// session to cancel.
const LINKS = [
  ["gift_vouchers", "redeemed_booking_id"],
  ["coupon_usages", "booking_id"],
  ["package_sessions", "booking_id"],
] as const;

async function moveLinks(supabase: any, fromId: string, toId: string) {
  for (const [table, column] of LINKS) {
    const { error } = await supabase.from(table).update({ [column]: toId }).eq(column, fromId);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

/** Creates the new booking, moves what belongs to it, then cancels the old one. */
export async function moveBooking(supabase: any, old: any, slot: NewSlot): Promise<{ id: string; status: string }> {
  const row = buildRescheduledBooking(old, slot);
  const { data: created, error: insertErr } = await supabase.from("bookings").insert(row).select("id").single();
  if (insertErr || !created) throw new Error(insertErr?.message || "Could not create the new booking");

  try {
    const { data: addons, error: addonErr } = await supabase
      .from("booking_addons").select("addon_id, added_by_staff").eq("booking_id", old.id);
    if (addonErr) throw new Error(addonErr.message);
    if (addons?.length) {
      const { error } = await supabase
        .from("booking_addons").insert(addons.map((a: any) => ({ ...a, booking_id: created.id })));
      if (error) throw new Error(error.message);
    }

    await moveLinks(supabase, old.id, created.id);

    // Only cancel the row we copied: if it was paid, cancelled or moved meanwhile, back out.
    const { data: cancelled, error: cancelErr } = await supabase
      .from("bookings").update(buildCancelledOriginal(old))
      .eq("id", old.id).eq("status", old.status).eq("deposit_paid", old.deposit_paid)
      .select("id");
    if (cancelErr) throw new Error(cancelErr.message);
    if (!cancelled?.length) throw new Error("The original booking changed while it was being moved");
  } catch (e) {
    try {
      await moveLinks(supabase, created.id, old.id);
      const { error } = await supabase.from("bookings").delete().eq("id", created.id);
      if (error) throw new Error(error.message);
    } catch (undoErr) {
      console.error("[reschedule_booking] undo failed, new booking left behind:", created.id, undoErr);
    }
    throw e;
  }

  const { error: sessionErr } = await supabase
    .from("package_sessions")
    .update({ scheduled_date: slot.date, scheduled_time: slot.time, status: "rescheduled" })
    .eq("booking_id", created.id);
  if (sessionErr) console.error("[reschedule_booking] package session date update failed", sessionErr);

  return { id: created.id, status: row.status };
}
