// Salon-wide limits for the phone receptionist. Real availability still comes
// from each groomer's rota, overrides and existing bookings.
export const SALON_OPEN = 8 * 60;   // 08:00
export const SALON_CLOSE = 17 * 60; // 17:00
export const SLOT_STEP = 30;        // minutes
export const OPEN_DOW = [1, 2, 3, 4, 5, 6]; // Mon-Sat; Sunday stays closed

export interface AvailabilityWindow {
  start: number;
  end: number;
}

export function findSlotsForGroomer(
  windows: AvailabilityWindow[],
  busy: AvailabilityWindow[],
  duration: number,
): number[] {
  const slots: number[] = [];
  for (const w of windows) {
    let t = Math.max(w.start, SALON_OPEN);
    // align to next SLOT_STEP boundary
    if (t % SLOT_STEP !== 0) t += SLOT_STEP - (t % SLOT_STEP);
    while (t + duration <= w.end && t + duration <= SALON_CLOSE) {
      const slotEnd = t + duration;
      const conflict = busy.some((b) => t < b.end && slotEnd > b.start);
      if (!conflict) slots.push(t);
      t += SLOT_STEP;
    }
  }
  return slots;
}
