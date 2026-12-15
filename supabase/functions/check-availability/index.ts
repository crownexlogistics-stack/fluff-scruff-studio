import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { freeSlotsForDay, type SlotGroomer } from "../_shared/availabilitySlots.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

function parseTimeToMinutes(time: string): number {
  const [h, m] = (time || "00:00").split(":");
  return parseInt(h || "0", 10) * 60 + parseInt(m || "0", 10);
}

function minutesToTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function addDaysISO(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const ISO_DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const DaysSchema = z.object({
  mode: z.literal("days"),
  dates: z.array(ISO_DATE).min(1).max(14),
  duration_minutes: z.coerce.number().int().min(15).max(600),
  service_id: z.string().uuid(),
  groomer_id: z.string().uuid().nullish(),
  extra: z.object({
    service_id: z.string().uuid(),
    duration_minutes: z.coerce.number().int().min(15).max(600),
  }).nullish(),
});

/**
 * Groomers who can take this service. `strict` (online calendar) also requires a
 * named groomer to be accepting bookings; the "find next date" scan keeps its
 * original behaviour for a named groomer.
 */
async function eligibleGroomers(supabase: any, groomerId: string | null | undefined, serviceId: string | null | undefined, strict: boolean) {
  let groomerIds: string[] = [];
  if (groomerId && !strict) {
    groomerIds = [groomerId];
  } else {
    let q = supabase.from("staff").select("id").eq("is_accepting_bookings", true).eq("block_new_bookings", false);
    if (strict) q = q.ilike("role", "%groomer%");
    if (groomerId) q = q.eq("id", groomerId);
    const { data: gs, error } = await q;
    if (error) throw error;
    groomerIds = (gs || []).map((g: any) => g.id);
  }

  if (serviceId && groomerIds.length) {
    const { data: ssRows, error } = await supabase.from("staff_services").select("staff_id, service_id").in("staff_id", groomerIds);
    if (error) throw error;
    const byStaff = new Map<string, Set<string>>();
    for (const r of ssRows || []) {
      if (!byStaff.has(r.staff_id)) byStaff.set(r.staff_id, new Set());
      byStaff.get(r.staff_id)!.add(r.service_id);
    }
    groomerIds = groomerIds.filter((gid) => {
      const set = byStaff.get(gid);
      return !set || set.has(serviceId);
    });
  }

  const staffById = new Map<string, SlotGroomer>();
  if (groomerIds.length) {
    const { data: staffRows, error } = await supabase.from("staff").select("id, name, employment_end_date").in("id", groomerIds);
    if (error) throw error;
    for (const s of staffRows || []) staffById.set(s.id, s);
  }
  return { groomerIds, staffById };
}

/** Free start times per date, from one set of lookups covering all the dates. */
async function slotsForDates(supabase: any, dates: string[], groomerIds: string[], staffById: Map<string, SlotGroomer>, duration: number): Promise<Record<string, string[]>> {
  const [overridesRes, baseRes, bookingsRes, migratedRes, holdsRes] = await Promise.all([
    supabase.from("staff_schedule_overrides").select("staff_id, override_date, start_time, end_time, is_working").in("override_date", dates).in("staff_id", groomerIds),
    supabase.from("staff_availability").select("staff_id, day_of_week, start_time, end_time, is_available").eq("is_available", true).in("staff_id", groomerIds),
    supabase.from("bookings").select("staff_id, booking_date, booking_time, duration_minutes, services(duration_minutes), breeds(duration_minutes)").in("booking_date", dates).in("staff_id", groomerIds).not("status", "in", "(Cancelled,No Show,Refunded)").limit(5000),
    supabase.from("migrated_bookings").select("booking_date, booking_time, duration_minutes, staff_name").in("booking_date", dates).eq("is_future_booking", true).limit(5000),
    supabase.from("phone_intakes").select("staff_id, slot_date, slot_time, duration_minutes").in("slot_date", dates).in("staff_id", groomerIds).in("status", ["awaiting", "submitted"]).is("hold_released_at", null).gt("hold_expires_at", new Date().toISOString()),
  ]);
  // Never guess: if any lookup fails, fail the request rather than show times that may be taken.
  for (const r of [overridesRes, baseRes, bookingsRes, migratedRes, holdsRes]) if (r.error) throw r.error;

  const groomers = groomerIds.map((id) => staffById.get(id)).filter(Boolean) as SlotGroomer[];
  const today0 = todayISO();
  const out: Record<string, string[]> = {};

  for (const d of dates) {
    const dbDayOfWeek = (new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7;
    let minStartMinutes = 0;
    if (d === today0) {
      const now = new Date();
      minStartMinutes = now.getHours() * 60 + now.getMinutes() + 30;
    }
    const busy = [
      ...(bookingsRes.data || []).filter((b: any) => b.booking_date === d).map((b: any) => ({
        staff_id: b.staff_id,
        start_time: b.booking_time,
        duration_minutes: Number(b.duration_minutes ?? b.services?.duration_minutes ?? b.breeds?.duration_minutes ?? 90),
      })),
      ...(holdsRes.data || []).filter((h: any) => h.slot_date === d).map((h: any) => ({
        staff_id: h.staff_id,
        start_time: h.slot_time,
        duration_minutes: Number(h.duration_minutes),
      })),
    ];
    out[d] = freeSlotsForDay({
      date: d,
      durationMinutes: duration,
      groomers,
      overrides: (overridesRes.data || []).filter((o: any) => o.override_date === d),
      base: (baseRes.data || []).filter((b: any) => b.day_of_week === dbDayOfWeek),
      busy,
      migrated: (migratedRes.data || []).filter((m: any) => m.booking_date === d),
      minStartMinutes,
    });
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { groomer_id, date, start_time, service_id, booking_source, start_from } = body;
    let { duration_minutes } = body;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // ───────────────────────────────────────────────────────────────
    // ASAP MODE — scan forward for first day with at least one slot
    // ───────────────────────────────────────────────────────────────
    if (typeof date === "string" && date.toLowerCase() === "asap") {
      if (!duration_minutes && service_id) {
        const { data: svc } = await supabase
          .from("services")
          .select("duration_minutes")
          .eq("id", service_id)
          .maybeSingle();
        if (svc?.duration_minutes) duration_minutes = svc.duration_minutes;
      }
      if (!duration_minutes) duration_minutes = 90;

      if ((booking_source ?? "online") === "online" && !service_id) {
        return new Response(
          JSON.stringify({ available: false, reason: "Service not resolved — please re-select your service and try again." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const { groomerIds, staffById } = await eligibleGroomers(supabase, groomer_id, service_id, false);

      if (!groomerIds.length) {
        return new Response(
          JSON.stringify({ available: false, asap: true, next_available_date: null, next_available_slots: [], reason: "No groomers available for this service" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const scanStart = (typeof start_from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(start_from)) ? start_from : todayISO();
      const today0 = todayISO();
      const SCAN_DAYS = 60;

      console.log(`[check-availability:asap] from=${scanStart} days=${SCAN_DAYS} groomers=${groomerIds.length} duration=${duration_minutes}`);

      // Scan a week at a time: one set of lookups per week instead of per day.
      for (let i = 0; i < SCAN_DAYS; i += 7) {
        const chunk: string[] = [];
        for (let j = i; j < Math.min(i + 7, SCAN_DAYS); j++) {
          const d = addDaysISO(scanStart, j);
          if (d >= today0) chunk.push(d);
        }
        if (!chunk.length) continue;
        const byDate = await slotsForDates(supabase, chunk, groomerIds, staffById, Number(duration_minutes));
        for (const d of chunk) {
          const sorted = byDate[d] || [];
          if (sorted.length > 0) {
            console.log(`[check-availability:asap] Found ${sorted.length} slots on ${d}`);
            return new Response(
              JSON.stringify({ available: false, asap: true, next_available_date: d, next_available_slots: sorted }),
              { headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
          }
        }
      }

      return new Response(
        JSON.stringify({ available: false, asap: true, next_available_date: null, next_available_slots: [], reason: "No availability in the next 60 days" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ───────────────────────────────────────────────────────────────
    // DAYS MODE — every free time for a list of dates in ONE request.
    // Used by the online calendar so a date only shows as available
    // when a real free time exists.
    // ───────────────────────────────────────────────────────────────
    if (body?.mode === "days") {
      const parsed = DaysSchema.safeParse(body);
      if (!parsed.success) {
        return new Response(
          JSON.stringify({ error: parsed.error.flatten().fieldErrors }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const req = parsed.data;
      const today0 = todayISO();
      const dates = Array.from(new Set(req.dates));
      const futureDates = dates.filter((d) => d >= today0);

      const compute = async (serviceId: string, duration: number) => {
        const out: Record<string, string[]> = {};
        for (const d of dates) out[d] = [];
        if (!futureDates.length) return out;
        const { groomerIds, staffById } = await eligibleGroomers(supabase, req.groomer_id, serviceId, true);
        if (!groomerIds.length) return out;
        return { ...out, ...(await slotsForDates(supabase, futureDates, groomerIds, staffById, duration)) };
      };

      const [days, extraDays] = await Promise.all([
        compute(req.service_id, req.duration_minutes),
        req.extra ? compute(req.extra.service_id, req.extra.duration_minutes) : Promise.resolve(null),
      ]);
      console.log(`[check-availability:days] dates=${dates.length} duration=${req.duration_minutes} open=${Object.values(days).filter((s) => s.length).length}`);
      return new Response(
        JSON.stringify({ days, extra_days: extraDays }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }


    if (!groomer_id || !date || !start_time || !duration_minutes) {
      return new Response(
        JSON.stringify({ available: false, reason: "Missing required fields: groomer_id, date, start_time, duration_minutes" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Online bookings MUST include a resolved service_id. Without it the
    // staff_services restriction can be silently bypassed (see Mollie/Bohdan
    // incident). Staff-initiated bookings may still be checked without one.
    if ((booking_source ?? "online") === "online" && !service_id) {
      console.log("[check-availability] BLOCKED: online booking without service_id");
      return new Response(
        JSON.stringify({ available: false, reason: "Service not resolved — please re-select your service and try again." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const slotStart = parseTimeToMinutes(start_time);
    const slotEnd = slotStart + Number(duration_minutes);

    const { data: holds, error: holdsError } = await supabase.from("phone_intakes")
      .select("slot_time,duration_minutes").eq("staff_id", groomer_id).eq("slot_date", date)
      .in("status", ["awaiting", "submitted"]).is("hold_released_at", null).gt("hold_expires_at", new Date().toISOString());
    if (holdsError) throw holdsError;
    if ((holds || []).some(h => { const start = parseTimeToMinutes(h.slot_time); return slotStart < start + h.duration_minutes && slotEnd > start; })) {
      return new Response(JSON.stringify({ available: false, reason: "This time is temporarily reserved. Please choose another time." }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    console.log(`[check-availability] Checking groomer=${groomer_id} date=${date} time=${start_time} duration=${duration_minutes}min slot=${slotStart}-${slotEnd}`);

    // ── 1. Check groomer exists and is accepting bookings ──
    const { data: staff, error: staffErr } = await supabase
      .from("staff")
      .select("id, name, is_accepting_bookings, block_new_bookings, employment_end_date")
      .eq("id", groomer_id)
      .single();

    if (staffErr || !staff) {
      return new Response(
        JSON.stringify({ available: false, reason: "Groomer not found" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (staff.block_new_bookings) {
      console.log(`[check-availability] BLOCKED: groomer ${staff.name} has block_new_bookings=true`);
      return new Response(
        JSON.stringify({ available: false, reason: "This groomer is not currently accepting new bookings" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!staff.is_accepting_bookings) {
      console.log(`[check-availability] BLOCKED: groomer ${staff.name} is_accepting_bookings=false`);
      return new Response(
        JSON.stringify({ available: false, reason: "This groomer is not currently accepting bookings" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (staff.employment_end_date && staff.employment_end_date < date) {
      console.log(`[check-availability] BLOCKED: groomer ${staff.name} employment ended ${staff.employment_end_date}`);
      return new Response(
        JSON.stringify({ available: false, reason: "This groomer is no longer available" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── 1b. Check staff_services restriction ──
    // Rule: a groomer with NO rows in staff_services is treated as able to do
    // ALL services (safe fallback for legacy groomers). A groomer with at least
    // one row is restricted to those service_ids only.
    if (service_id) {
      const { data: assigned } = await supabase
        .from("staff_services")
        .select("service_id")
        .eq("staff_id", groomer_id);
      const rows = assigned || [];
      if (rows.length > 0) {
        const allowed = rows.some((r: any) => r.service_id === service_id);
        if (!allowed) {
          console.log(`[check-availability] BLOCKED: groomer ${staff.name} not assigned to service ${service_id}`);
          return new Response(
            JSON.stringify({ available: false, reason: "This groomer does not perform this service" }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }
    }

    // ── 2. Check schedule overrides (blocks / days off) ──
    const { data: overrides } = await supabase
      .from("staff_schedule_overrides")
      .select("start_time, end_time, is_working")
      .eq("staff_id", groomer_id)
      .eq("override_date", date);

    const overrideList = overrides || [];

    // Full day off: is_working=false with null times
    const fullDayOff = overrideList.some(
      (o: any) => !o.is_working && !o.start_time && !o.end_time
    );
    if (fullDayOff) {
      console.log(`[check-availability] BLOCKED: groomer has full day off override on ${date}`);
      return new Response(
        JSON.stringify({ available: false, reason: "This groomer is not working on this date" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Partial blocks: is_working=false WITH specific times
    const partialBlocks = overrideList.filter(
      (o: any) => !o.is_working && o.start_time && o.end_time
    );
    for (const block of partialBlocks) {
      const blockStart = parseTimeToMinutes(block.start_time);
      const blockEnd = parseTimeToMinutes(block.end_time);
      if (slotStart < blockEnd && slotEnd > blockStart) {
        console.log(`[check-availability] BLOCKED: slot overlaps with block ${block.start_time}-${block.end_time}`);
        return new Response(
          JSON.stringify({ available: false, reason: "This time slot overlaps with a blocked period" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // ── 3. Check working hours ──
    // Manual openings (overtime) for this date
    const manualOpenings = overrideList.filter(
      (o: any) => o.is_working && o.start_time && o.end_time
    );

    // Convert date to day_of_week (DB format: 0=Mon ... 6=Sun)
    const dateObj = new Date(date + "T00:00:00Z");
    const jsDay = dateObj.getUTCDay(); // 0=Sun
    const dbDayOfWeek = (jsDay + 6) % 7; // 0=Mon

    const { data: baseSchedule } = await supabase
      .from("staff_availability")
      .select("start_time, end_time, is_available")
      .eq("staff_id", groomer_id)
      .eq("day_of_week", dbDayOfWeek)
      .eq("is_available", true);

    // Build working windows
    interface TimeWindow { start: number; end: number }
    let windows: TimeWindow[] = [];

    if (manualOpenings.length > 0) {
      // Manual openings + base schedule merged
      for (const mo of manualOpenings) {
        windows.push({ start: parseTimeToMinutes(mo.start_time), end: parseTimeToMinutes(mo.end_time) });
      }
      for (const bs of (baseSchedule || [])) {
        windows.push({ start: parseTimeToMinutes(bs.start_time), end: parseTimeToMinutes(bs.end_time) });
      }
      // Merge overlapping
      windows.sort((a, b) => a.start - b.start);
      const merged: TimeWindow[] = [windows[0]];
      for (let i = 1; i < windows.length; i++) {
        const last = merged[merged.length - 1];
        if (windows[i].start <= last.end) {
          last.end = Math.max(last.end, windows[i].end);
        } else {
          merged.push(windows[i]);
        }
      }
      windows = merged;
    } else if (baseSchedule && baseSchedule.length > 0) {
      for (const bs of baseSchedule) {
        windows.push({ start: parseTimeToMinutes(bs.start_time), end: parseTimeToMinutes(bs.end_time) });
      }
    }

    // Subtract partial blocks from windows
    for (const block of partialBlocks) {
      const bStart = parseTimeToMinutes(block.start_time);
      const bEnd = parseTimeToMinutes(block.end_time);
      const newWindows: TimeWindow[] = [];
      for (const w of windows) {
        if (bEnd <= w.start || bStart >= w.end) {
          newWindows.push(w);
        } else {
          if (w.start < bStart) newWindows.push({ start: w.start, end: bStart });
          if (w.end > bEnd) newWindows.push({ start: bEnd, end: w.end });
        }
      }
      windows = newWindows;
    }

    if (windows.length === 0) {
      console.log(`[check-availability] BLOCKED: no working windows for groomer on ${date} (day=${dbDayOfWeek})`);
      return new Response(
        JSON.stringify({ available: false, reason: "This groomer is not scheduled to work on this day" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const fitsInWindow = windows.some(w => slotStart >= w.start && slotEnd <= w.end);
    if (!fitsInWindow) {
      console.log(`[check-availability] BLOCKED: slot ${slotStart}-${slotEnd} doesn't fit any window: ${JSON.stringify(windows)}`);
      return new Response(
        JSON.stringify({ available: false, reason: "This time is outside the groomer's working hours" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── 4. Check existing bookings for conflicts ──
    const { data: existingBookings } = await supabase
      .from("bookings")
      .select("id, booking_time, duration_minutes, staff_id, status, services(duration_minutes), breeds(duration_minutes)")
      .eq("booking_date", date)
      .eq("staff_id", groomer_id)
      .not("status", "in", "(Cancelled,No Show,Refunded)");

    console.log(`[check-availability] Found ${(existingBookings || []).length} active bookings for ${staff.name} on ${date}`);
    for (const b of (existingBookings || [])) {
      const bStart = parseTimeToMinutes(b.booking_time);
      const bDuration = Number(
        b.duration_minutes ??
        (b as any).services?.duration_minutes ??
        (b as any).breeds?.duration_minutes ??
        90
      );
      const bEnd = bStart + bDuration;
      console.log(`[check-availability] Existing booking id=${b.id} status=${b.status} time=${b.booking_time} duration=${bDuration}min range=${bStart}-${bEnd}`);
      if (slotStart < bEnd && slotEnd > bStart) {
        console.log(`[check-availability] BLOCKED: overlaps existing booking ${b.booking_time} duration=${bDuration}min`);
        return new Response(
          JSON.stringify({ available: false, reason: "This groomer already has a booking at this time" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // ── 5. Check migrated bookings for conflicts ──
    const staffFullName = staff.name;
    const staffFirstName = staffFullName.split(" ")[0] || staffFullName;

    const { data: migratedBookings } = await supabase
      .from("migrated_bookings")
      .select("id, booking_time, duration_minutes, staff_name")
      .eq("booking_date", date)
      .eq("is_future_booking", true)
      .or(`staff_name.eq.${staffFullName},staff_name.ilike.${staffFullName},staff_name.ilike.${staffFirstName}%`);

    console.log(`[check-availability] Found ${(migratedBookings || []).length} migrated bookings for "${staffFullName}" on ${date}`);
    for (const mb of (migratedBookings || [])) {
      if (!mb.booking_time) continue;

      let mbDuration = Number(mb.duration_minutes || 0);
      if (!mbDuration || mbDuration <= 0) {
        mbDuration = 90;
      }

      const mbStart = parseTimeToMinutes(mb.booking_time);
      const mbEnd = mbStart + mbDuration;
      console.log(`[check-availability] Migrated booking id=${mb.id} staff_name="${mb.staff_name}" time=${mb.booking_time} duration=${mbDuration}min range=${mbStart}-${mbEnd}`);

      if (slotStart < mbEnd && slotEnd > mbStart) {
        console.log(`[check-availability] BLOCKED: overlaps migrated booking ${mb.booking_time} duration=${mbDuration}min`);
        return new Response(
          JSON.stringify({ available: false, reason: "This groomer already has a booking at this time" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // ── All checks passed ──
    console.log(`[check-availability] AVAILABLE: groomer ${staff.name} is free at ${start_time} on ${date}`);
    return new Response(
      JSON.stringify({ available: true }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (err) {
    console.error("[check-availability] Error:", err);
    return new Response(
      JSON.stringify({ available: false, reason: "Server error checking availability" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
