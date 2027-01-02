// Moves a booking to a new date/time for the phone receptionist, the way a staff
// edit in the calendar does: the same row is updated, never copied or cancelled.
// No Deno or network imports here so the rules can be unit-tested from src/.

const hhmm = (t: unknown) => String(t || "").slice(0, 5);

export interface NewSlot {
  date: string;
  time: string;
  staffId: string;
}

/** Only the slot changes; reminder flags reset so the new date gets its texts. */
export function buildMove(slot: NewSlot) {
  return {
    booking_date: slot.date,
    booking_time: slot.time,
    staff_id: slot.staffId,
    sms_24h_sent: false,
    sms_2h_sent: false,
  };
}

/** A deposit is only asked for when nothing is paid and the booking isn't confirmed. */
export function needsDeposit(booking: any): boolean {
  return booking.status !== "Confirmed" && !(Number(booking.deposit_paid || 0) > 0);
}

/** The same history and activity entries a staff reschedule writes, as "AI call". */
export function buildRescheduleLogs(old: any, slot: NewSlot) {
  const span = `from ${old.booking_date} ${hhmm(old.booking_time)} to ${slot.date} ${hhmm(slot.time)}`;
  return {
    history: {
      booking_id: old.id,
      event_type: "rescheduled",
      performed_by: "AI call",
      old_date: old.booking_date,
      old_time: hhmm(old.booking_time),
      new_date: slot.date,
      new_time: hhmm(slot.time),
      note: `Rescheduled ${span}`,
    },
    activity: {
      staff_id: slot.staffId,
      action_type: "reschedule",
      // The log shows the assigned groomer's name beside this, so say who really did it.
      action_summary: `AI call: Rescheduled ${old.customer_name} ${span}`,
      booking_id: old.id,
      customer_name: old.customer_name,
      dog_name: old.dog_name,
      booking_date: slot.date,
      booking_time: hhmm(slot.time),
      extra_details: { source: "phone_ai", performed_by: "AI call" },
    },
  };
}

/** Moves the booking, unless it was moved or changed status since it was read. */
export async function moveBooking(supabase: any, old: any, slot: NewSlot): Promise<void> {
  const { data, error } = await supabase
    .from("bookings")
    .update(buildMove(slot))
    .eq("id", old.id)
    .eq("status", old.status)
    .eq("booking_date", old.booking_date)
    .eq("booking_time", old.booking_time)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("The booking changed while it was being moved");
}
