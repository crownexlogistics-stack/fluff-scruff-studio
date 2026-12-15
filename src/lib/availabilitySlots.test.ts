import { describe, it, expect } from "vitest";
import { freeSlotsForDay } from "../../supabase/functions/_shared/availabilitySlots";

const oksana = { id: "ok", name: "Oksana", employment_end_date: null };
const brylee = { id: "br", name: "Brylee", employment_end_date: null };
const day = {
  date: "2026-12-06",
  durationMinutes: 90,
  groomers: [oksana],
  overrides: [],
  base: [],
  busy: [],
  migrated: [],
};

describe("freeSlotsForDay", () => {
  it("offers no times on a day nobody works", () => {
    expect(freeSlotsForDay(day)).toEqual([]);
  });

  it("offers no times when an overtime shift is already full of bookings", () => {
    // The Sunday 6 December case: shift exists, every hour is taken.
    const slots = freeSlotsForDay({
      ...day,
      overrides: [{ staff_id: "ok", start_time: "10:00", end_time: "16:00", is_working: true }],
      busy: [
        { staff_id: "ok", start_time: "10:00", duration_minutes: 90 },
        { staff_id: "ok", start_time: "11:30", duration_minutes: 90 },
        { staff_id: "ok", start_time: "13:00", duration_minutes: 90 },
        { staff_id: "ok", start_time: "14:30", duration_minutes: 90 },
      ],
    });
    expect(slots).toEqual([]);
  });

  it("offers only the gap that fits the whole appointment", () => {
    const slots = freeSlotsForDay({
      ...day,
      base: [{ staff_id: "ok", start_time: "08:00", end_time: "17:00" }],
      busy: [
        { staff_id: "ok", start_time: "08:00", duration_minutes: 180 },
        { staff_id: "ok", start_time: "13:00", duration_minutes: 240 },
      ],
    });
    expect(slots).toEqual(["11:00", "11:30"]);
  });

  it("treats a phone-hold or old-system booking as taken", () => {
    const slots = freeSlotsForDay({
      ...day,
      durationMinutes: 60,
      base: [{ staff_id: "ok", start_time: "09:00", end_time: "11:00" }],
      migrated: [{ staff_name: "Oksana K", booking_time: "09:00", duration_minutes: 60 }],
    });
    expect(slots).toEqual(["10:00"]);
  });

  it("keeps a time open when a second groomer is free", () => {
    const slots = freeSlotsForDay({
      ...day,
      groomers: [oksana, brylee],
      base: [
        { staff_id: "ok", start_time: "09:00", end_time: "10:30" },
        { staff_id: "br", start_time: "09:00", end_time: "10:30" },
      ],
      busy: [{ staff_id: "ok", start_time: "09:00", duration_minutes: 90 }],
    });
    expect(slots).toEqual(["09:00"]);
  });

  it("respects a full day off and a groomer who has left", () => {
    expect(
      freeSlotsForDay({
        ...day,
        groomers: [oksana, { ...brylee, employment_end_date: "2026-12-01" }],
        base: [
          { staff_id: "ok", start_time: "09:00", end_time: "17:00" },
          { staff_id: "br", start_time: "09:00", end_time: "17:00" },
        ],
        overrides: [{ staff_id: "ok", start_time: null, end_time: null, is_working: false }],
      }),
    ).toEqual([]);
  });
});
