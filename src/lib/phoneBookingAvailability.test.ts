import { describe, expect, it } from "vitest";
import {
  findSlotsForGroomer,
  OPEN_DOW,
  SALON_CLOSE,
  SALON_OPEN,
  SLOT_STEP,
} from "../../supabase/functions/phone-booking/availabilityHours";

describe("phone receptionist salon hours", () => {
  it("checks Monday and keeps Sunday closed", () => {
    expect(OPEN_DOW).toEqual([1, 2, 3, 4, 5, 6]);
    expect(OPEN_DOW).toContain(1);
    expect(OPEN_DOW).not.toContain(0);
  });

  it("uses 08:00-17:00 with 30-minute steps and appointments ending by closing", () => {
    expect(SALON_OPEN).toBe(8 * 60);
    expect(SALON_CLOSE).toBe(17 * 60);
    expect(SLOT_STEP).toBe(30);

    const slots = findSlotsForGroomer([{ start: 7 * 60, end: 18 * 60 }], [], 60);
    expect(slots[0]).toBe(8 * 60);
    expect(slots[1] - slots[0]).toBe(30);
    expect(slots[slots.length - 1]).toBe(16 * 60);
    expect(slots).not.toContain(16 * 60 + 30);
  });

  it("keeps slots inside the groomer's real rota window", () => {
    const slots = findSlotsForGroomer([{ start: 10 * 60, end: 12 * 60 }], [], 60);
    expect(slots).toEqual([10 * 60, 10 * 60 + 30, 11 * 60]);
  });
});
