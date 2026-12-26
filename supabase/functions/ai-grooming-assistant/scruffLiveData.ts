// Live lookups for the Scruff chat helper. Read-only: nothing here creates or
// changes a booking, a hold or any shop data.
import { freeSlotsForDay, type SlotGroomer } from "../_shared/availabilitySlots.ts";
import { toPublicProducts, type CatalogueRow } from "../_shared/shopCatalogue.ts";
import {
  addDays, appointmentMinutes, closuresFrom, closureText, formatDate, formatTime, shopText,
  type ChatService, type Closure,
} from "./scruffHelpers.ts";

const BOOKING_URL = "fluffandscruff.co.uk/book";
const SALON_PHONE = "01708 606655";
const CLOSURE_SCAN_DAYS = 75;
const WINDOW_DAYS = 14; // most dates check-availability accepts in one request

export const AVAILABILITY_FAILED =
  `\n\nAVAILABILITY DATA: The availability check could NOT be completed right now. Say you could not check availability at the moment, and point the customer to the booking page at ${BOOKING_URL} or the salon phone number ${SALON_PHONE} (this is the one case where giving the phone number is correct). Do NOT state or guess any free times or dates.`;

/** Asks the same check-availability function the online booking calendar uses. */
async function askBookingCalendar(body: Record<string, unknown>): Promise<any> {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/check-availability`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`check-availability answered ${res.status}`);
  return await res.json();
}

/** Days from today on which at least one bookable groomer is working, and the closures that follow from them. */
export async function loadClosures(supabase: any, today: string): Promise<{ closures: Closure[]; text: string; closedDates: Set<string> }> {
  const dates = Array.from({ length: CLOSURE_SCAN_DAYS }, (_, i) => addDays(today, i));
  const { data: staff, error: staffError } = await supabase
    .from("staff").select("id, name, employment_end_date")
    .eq("is_accepting_bookings", true).eq("block_new_bookings", false).ilike("role", "%groomer%");
  if (staffError) throw staffError;
  const groomers = (staff || []) as SlotGroomer[];
  const ids = groomers.map((g) => g.id);
  if (!ids.length) throw new Error("no bookable groomers found");

  const [rota, overrides] = await Promise.all([
    supabase.from("staff_availability").select("staff_id, day_of_week, start_time, end_time").eq("is_available", true).in("staff_id", ids),
    supabase.from("staff_schedule_overrides").select("staff_id, override_date, start_time, end_time, is_working")
      .in("staff_id", ids).gte("override_date", today).lte("override_date", dates[dates.length - 1]).limit(5000),
  ]);
  if (rota.error) throw rota.error;
  if (overrides.error) throw overrides.error;

  const days = dates.map((date) => {
    const dbDay = (new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7; // rota uses 0 = Monday
    const working = freeSlotsForDay({
      date,
      durationMinutes: 15,
      groomers,
      overrides: (overrides.data || []).filter((o: any) => o.override_date === date),
      base: (rota.data || []).filter((b: any) => b.day_of_week === dbDay),
      busy: [],
      migrated: [],
    }).length > 0;
    return { date, working };
  });
  const closures = closuresFrom(days);
  return { closures, text: closureText(closures, today), closedDates: new Set(days.filter((d) => !d.working).map((d) => d.date)) };
}

/** Real free times for the dates asked about, from the booking calendar's own check. Never names a groomer. */
export async function availabilityContext(opts: {
  supabase: any; today: string; dates: string[]; service: ChatService; breedName: string | null; closedDates: Set<string> | null; closures: Closure[];
}): Promise<string> {
  const { supabase, today, service, breedName } = opts;
  const asked = opts.dates.filter((d) => d >= today);
  if (!asked.length) {
    return `\n\nAVAILABILITY DATA: The date the customer mentioned (${opts.dates.map(formatDate).join(", ")}) is already in the past (today is ${formatDate(today)}). Ask which upcoming day they would like.`;
  }

  const [svcRes, breedRes] = await Promise.all([
    supabase.from("services").select("id, name, duration_minutes").eq("is_active", true).eq("name", service).maybeSingle(),
    breedName
      ? supabase.from("breeds").select("name, duration_minutes").ilike("name", `%${breedName}%`).order("name").limit(1)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (svcRes.error || !svcRes.data) throw new Error("service not found for availability check");
  const breed = (breedRes.data || [])[0] ?? null;
  const minutes = appointmentMinutes(service, svcRes.data.duration_minutes, breed?.duration_minutes);

  // The asked dates first, then the days after them, in one request.
  const window = [...asked];
  for (let d = addDays(asked[asked.length - 1], 1); window.length < WINDOW_DAYS; d = addDays(d, 1)) window.push(d);
  const result = await askBookingCalendar({ mode: "days", dates: window, service_id: svcRes.data.id, duration_minutes: minutes });
  if (!result?.days) throw new Error("check-availability returned no days");
  const freeOn = (d: string): string[] => result.days[d] || [];

  const lines: string[] = [];
  for (const d of asked) {
    const times = freeOn(d);
    if (times.length) lines.push(`${formatDate(d)}: free start times ${times.map(formatTime).join(", ")}`);
    else {
      const closure = opts.closures.find((c) => d <= c.to && (!c.from || d >= c.from));
      if (closure) lines.push(`${formatDate(d)}: the salon is CLOSED on this date${closure.reopens ? ` (it reopens on ${formatDate(closure.reopens)})` : ""}. Tell the customer about the closure.`);
      else if (opts.closedDates?.has(d)) lines.push(`${formatDate(d)}: the salon is closed on this day.`);
      else lines.push(`${formatDate(d)}: fully booked, no free times.`);
    }
  }

  if (!asked.some((d) => freeOn(d).length)) {
    const later = window.filter((d) => !asked.includes(d) && freeOn(d).length).slice(0, 3);
    if (later.length) {
      lines.push("Next dates with free times: " + later.map((d) => `${formatDate(d)} (${freeOn(d).slice(0, 6).map(formatTime).join(", ")})`).join("; "));
    } else {
      const next = await askBookingCalendar({ date: "asap", start_from: addDays(window[window.length - 1], 1), service_id: svcRes.data.id, duration_minutes: minutes });
      if (next?.next_available_date) {
        lines.push(`Next date with free times: ${formatDate(next.next_available_date)} (${(next.next_available_slots || []).slice(0, 6).map(formatTime).join(", ")})`);
      } else lines.push("No free times were found in the coming weeks.");
    }
  }

  const assumed = breed ? `${service} for a ${breed.name}` : `${service} (breed not known, so times assume a ${minutes}-minute appointment and may differ once the breed is chosen)`;
  return `\n\nAVAILABILITY DATA (live from the online booking calendar, for a ${assumed}, ${minutes} minutes):\n${lines.join("\n")}\n\nUse ONLY these dates and times; never invent others. Always say the full date. If there are many free times, give the earliest and latest and a few in between rather than all of them. These times are not reserved: you cannot book, hold or change anything, so tell the customer to book online at ${BOOKING_URL}. NEVER name a groomer and never promise a particular groomer.`;
}

/** The public shop list the website already shows: short name, department, price, in stock or not, description. */
export async function loadShopText(supabase: any): Promise<string> {
  const { data, error } = await supabase.rpc("shop_public_catalogue_v2");
  if (error) throw error;
  return shopText(toPublicProducts((data ?? []) as CatalogueRow[], new Map()));
}
