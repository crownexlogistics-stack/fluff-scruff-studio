// Pure free-time calculation shared by every check-availability mode.
// No Deno or network imports here so the rule can be unit-tested from src/.
//
// Rule: a time is free for a groomer only when it sits fully inside their
// working hours for that date (rota + overtime − blocks) and does not overlap
// any active booking, old-system booking or phone-intake hold.

export interface SlotGroomer {
  id: string;
  name: string | null;
  employment_end_date?: string | null;
}
export interface SlotOverride {
  staff_id: string;
  start_time: string | null;
  end_time: string | null;
  is_working: boolean;
}
export interface SlotBase {
  staff_id: string;
  start_time: string;
  end_time: string;
}
export interface SlotBusy {
  staff_id: string;
  start_time: string;
  duration_minutes: number;
}
export interface SlotMigrated {
  staff_name: string | null;
  booking_time: string | null;
  duration_minutes: number | null;
}

export interface DaySlotsInput {
  date: string; // YYYY-MM-DD
  durationMinutes: number;
  groomers: SlotGroomer[];
  overrides: SlotOverride[]; // for this date only
  base: SlotBase[]; // rota rows for this date's weekday only
  busy: SlotBusy[]; // active bookings + holds for this date
  migrated: SlotMigrated[]; // old-system bookings for this date
  minStartMinutes?: number; // earliest allowed start (used for "today")
  granularity?: number;
}

type Win = { start: number; end: number };

export function timeToMinutes(time: string): number {
  const [h, m] = (time || "00:00").split(":");
  return parseInt(h || "0", 10) * 60 + parseInt(m || "0", 10);
}

export function minutesToHHMM(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

function workingWindows(groomerId: string, overrides: SlotOverride[], base: SlotBase[]): Win[] {
  const ovs = overrides.filter((o) => o.staff_id === groomerId);
  if (ovs.some((o) => !o.is_working && !o.start_time && !o.end_time)) return [];

  const blocks = ovs.filter((o) => !o.is_working && o.start_time && o.end_time);
  const openings = ovs.filter((o) => o.is_working && o.start_time && o.end_time);
  const rota = base.filter((b) => b.staff_id === groomerId);

  let windows: Win[] = [];
  for (const o of openings) windows.push({ start: timeToMinutes(o.start_time!), end: timeToMinutes(o.end_time!) });
  for (const b of rota) windows.push({ start: timeToMinutes(b.start_time), end: timeToMinutes(b.end_time) });

  if (openings.length > 0 && windows.length > 1) {
    windows.sort((a, b) => a.start - b.start);
    const merged: Win[] = [windows[0]];
    for (let k = 1; k < windows.length; k++) {
      const last = merged[merged.length - 1];
      if (windows[k].start <= last.end) last.end = Math.max(last.end, windows[k].end);
      else merged.push(windows[k]);
    }
    windows = merged;
  }

  for (const block of blocks) {
    const bStart = timeToMinutes(block.start_time!);
    const bEnd = timeToMinutes(block.end_time!);
    const next: Win[] = [];
    for (const w of windows) {
      if (bEnd <= w.start || bStart >= w.end) next.push(w);
      else {
        if (w.start < bStart) next.push({ start: w.start, end: bStart });
        if (w.end > bEnd) next.push({ start: bEnd, end: w.end });
      }
    }
    windows = next;
  }
  return windows;
}

/** Sorted "HH:MM" start times on which at least one groomer is genuinely free. */
export function freeSlotsForDay(input: DaySlotsInput): string[] {
  const granularity = input.granularity ?? 30;
  const duration = input.durationMinutes;
  const minStart = input.minStartMinutes ?? 0;
  const free = new Set<string>();

  for (const g of input.groomers) {
    if (g.employment_end_date && g.employment_end_date < input.date) continue;
    const windows = workingWindows(g.id, input.overrides, input.base);
    if (!windows.length) continue;

    const taken: Win[] = [];
    for (const b of input.busy) {
      if (b.staff_id !== g.id) continue;
      const start = timeToMinutes(b.start_time);
      taken.push({ start, end: start + b.duration_minutes });
    }
    const firstName = (g.name || "").split(" ")[0]?.toLowerCase() || "";
    for (const mb of input.migrated) {
      if (!mb.booking_time) continue;
      const mbFirst = (mb.staff_name || "").split(" ")[0]?.toLowerCase() || "";
      if (mbFirst !== firstName) continue;
      const start = timeToMinutes(mb.booking_time);
      taken.push({ start, end: start + Number(mb.duration_minutes || 90) });
    }

    for (const w of windows) {
      const startAt = Math.max(w.start, Math.ceil(minStart / granularity) * granularity);
      for (let t = startAt; t + duration <= w.end; t += granularity) {
        const end = t + duration;
        if (!taken.some((iv) => t < iv.end && end > iv.start)) free.add(minutesToHHMM(t));
      }
    }
  }
  return Array.from(free).sort();
}
