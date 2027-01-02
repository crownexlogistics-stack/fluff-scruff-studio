import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { OPEN_DOW, findSlotsForGroomer } from "./availabilityHours.ts";
import { moveBooking } from "./rescheduleBooking.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function parseTime(t: string): number {
  const [h, m] = (t || "00:00").split(":");
  return parseInt(h || "0", 10) * 60 + parseInt(m || "0", 10);
}

function fmtTime(mins: number): string {
  const h = Math.floor(mins / 60).toString().padStart(2, "0");
  const m = (mins % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

function dayOfWeekDb(dateStr: string): number {
  const d = new Date(dateStr + "T00:00:00Z");
  return (d.getUTCDay() + 6) % 7; // 0=Mon
}

function nextDate(dateStr: string, addDays: number): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + addDays);
  return d.toISOString().slice(0, 10);
}

function normalizePhone(raw: string): string {
  let p = (raw || "").trim().replace(/[\s\-\(\)]/g, "");
  if (p.startsWith("0")) p = "+44" + p.slice(1);
  else if (!p.startsWith("+")) p = "+44" + p;
  return p;
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function humanReadableFromIso(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayName = DAY_NAMES[dt.getUTCDay()];
  return `${dayName} ${dt.getUTCDate()} ${MONTH_NAMES[dt.getUTCMonth()]}`;
}

function dayEntry(iso: string) {
  const dow = dowFromIso(iso);
  return {
    day: DAY_NAMES[dow],
    date: iso,
    human_readable: humanReadableFromIso(iso),
  };
}

function londonTodayIso(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function dowFromIso(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function buildDateResponse() {
  const today = londonTodayIso();
  const todayDow = dowFromIso(today);
  const tomorrow = addDaysIso(today, 1);
  const tomorrowDow = dowFromIso(tomorrow);

  const this_week: { day: string; date: string; human_readable: string }[] = [];
  for (let offset = 1; offset <= 6 - todayDow; offset++) {
    const iso = addDaysIso(today, offset);
    const dow = (todayDow + offset) % 7;
    if (OPEN_DOW.includes(dow)) {
      this_week.push(dayEntry(iso));
    }
  }

  const next_week: { day: string; date: string; human_readable: string }[] = [];
  const daysToNextSunday = 7 - todayDow;
  for (let offset = 1; offset <= 6; offset++) {
    const iso = addDaysIso(today, daysToNextSunday + offset);
    next_week.push(dayEntry(iso));
  }

  // Rolling list of the next 7 open days (Mon-Sat only) starting from tomorrow.
  const next_open_days: { day: string; date: string; human_readable: string }[] = [];
  let offset = 1;
  while (next_open_days.length < 7 && offset < 30) {
    const iso = addDaysIso(today, offset);
    if (OPEN_DOW.includes(dowFromIso(iso))) {
      next_open_days.push(dayEntry(iso));
    }
    offset++;
  }

  return {
    today,
    today_name: DAY_NAMES[todayDow],
    today_human_readable: humanReadableFromIso(today),
    tomorrow: {
      date: tomorrow,
      day: DAY_NAMES[tomorrowDow],
      human_readable: humanReadableFromIso(tomorrow),
      is_open: OPEN_DOW.includes(tomorrowDow),
    },
    this_week,
    next_week,
    next_open_days,
    timezone: "Europe/London",
  };
}

const SERVICE_FUZZY: { keywords: string[]; canonical: string }[] = [
  { keywords: ["full groom"], canonical: "Full Groom" },
  { keywords: ["bath and brush", "bath brush", "bath & brush"], canonical: "Bath & Brush" },
  { keywords: ["nail trim", "nail"], canonical: "Nail Trim & Filing" },
  { keywords: ["teeth", "ultrasonic"], canonical: "Ultrasonic Teeth Cleaning" },
  { keywords: ["puppy"], canonical: "Puppy Special" },
];

function fuzzyServiceName(input: string): string {
  const s = (input || "").toLowerCase().trim();
  for (const m of SERVICE_FUZZY) {
    if (m.keywords.some((k) => s.includes(k))) return m.canonical;
  }
  return input;
}

function resolveDate(input: string): string {
  // Get today in London timezone
  const now = new Date();
  const londonFormatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  });
  const londonParts = londonFormatter.formatToParts(now);
  const todayYear = parseInt(londonParts.find(p => p.type === 'year')!.value);
  const todayMonth = parseInt(londonParts.find(p => p.type === 'month')!.value) - 1;
  const todayDay = parseInt(londonParts.find(p => p.type === 'day')!.value);
  const today = new Date(todayYear, todayMonth, todayDay);
  const todayDow = today.getDay();

  const lower = (input || "").toLowerCase().trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(lower)) return lower;

  // Vague "earliest available" inputs — caller wants the first open slot.
  const ASAP_INPUTS = new Set([
    "asap",
    "as soon as possible",
    "earliest",
    "earliest available",
    "next available",
    "any",
    "anytime",
    "any time",
    "whenever",
    "soon",
    "first available",
    "as early as possible",
    "any day",
  ]);
  if (ASAP_INPUTS.has(lower)) return "asap";

  if (lower === 'today') {
    return today.toISOString().split('T')[0];
  }
  if (lower === 'tomorrow') {
    const d = new Date(today);
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  }

  const dayMap: Record<string, number> = {
    sunday: 0, sun: 0,
    monday: 1, mon: 1,
    tuesday: 2, tue: 2,
    wednesday: 3, wed: 3,
    thursday: 4, thu: 4,
    friday: 5, fri: 5,
    saturday: 6, sat: 6
  };

  const isNext = lower.startsWith('next ');
  const dayWord = lower.replace(/^(next |this )/, '').trim();
  const targetDow = dayMap[dayWord];
  if (targetDow !== undefined) {
    let daysAhead = targetDow - todayDow;
    if (daysAhead <= 0) daysAhead += 7;
    if (isNext) daysAhead += 7;
    const d = new Date(today);
    d.setDate(d.getDate() + daysAhead);
    return d.toISOString().split('T')[0];
  }

  const dmyMatch = lower.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1]);
    const month = parseInt(dmyMatch[2]) - 1;
    const year = dmyMatch[3]
      ? (dmyMatch[3].length === 2 ? 2000 + parseInt(dmyMatch[3]) : parseInt(dmyMatch[3]))
      : todayYear;
    const d = new Date(year, month, day);
    return d.toISOString().split('T')[0];
  }

  const months: Record<string, number> = {
    jan: 0, january: 0, feb: 1, february: 1,
    mar: 2, march: 2, apr: 3, april: 3,
    may: 4, jun: 5, june: 5, jul: 6, july: 6,
    aug: 7, august: 7, sep: 8, september: 8,
    oct: 9, october: 9, nov: 10, november: 10,
    dec: 11, december: 11
  };

  const ordinalMatch = lower.match(/(\d{1,2})(?:st|nd|rd|th)?[\s,]+([a-z]+)/);
  if (ordinalMatch) {
    const day = parseInt(ordinalMatch[1]);
    const monthKey = ordinalMatch[2];
    const month = months[monthKey];
    if (month !== undefined) {
      const year = todayYear;
      const d = new Date(year, month, day);
      if (d < today) d.setFullYear(year + 1);
      return d.toISOString().split('T')[0];
    }
  }

  const monthFirstMatch = lower.match(/([a-z]+)[\s,]+(\d{1,2})/);
  if (monthFirstMatch) {
    const monthKey = monthFirstMatch[1];
    const day = parseInt(monthFirstMatch[2]);
    const month = months[monthKey];
    if (month !== undefined) {
      const year = todayYear;
      const d = new Date(year, month, day);
      if (d < today) d.setFullYear(year + 1);
      return d.toISOString().split('T')[0];
    }
  }

  const fallback = new Date(today);
  fallback.setDate(fallback.getDate() + 1);
  console.error("Could not parse date:", input, "falling back to tomorrow:", fallback.toISOString().split('T')[0]);
  return fallback.toISOString().split('T')[0];
}

function parseDateInput(input: string): string {
  return resolveDate(input);
}

interface Window { start: number; end: number }

// How many days ahead the availability search looks (asap and next-available).
const SEARCH_DAYS_AHEAD = 30;

// Opening windows for one groomer on one day, from that day's overrides and
// the groomer's weekly rota rows for that weekday.
function getGroomerWindows(overrides: any[], baseSchedule: any[]): Window[] {
  const list = overrides || [];
  const fullDayOff = list.some(
    (o: any) => !o.is_working && !o.start_time && !o.end_time,
  );
  if (fullDayOff) return [];

  const partialBlocks = list.filter(
    (o: any) => !o.is_working && o.start_time && o.end_time,
  );
  const manualOpenings = list.filter(
    (o: any) => o.is_working && o.start_time && o.end_time,
  );

  let windows: Window[] = [];
  if (manualOpenings.length > 0) {
    for (const mo of manualOpenings) {
      windows.push({ start: parseTime(mo.start_time), end: parseTime(mo.end_time) });
    }
    for (const bs of baseSchedule || []) {
      windows.push({ start: parseTime(bs.start_time), end: parseTime(bs.end_time) });
    }
  } else if (baseSchedule && baseSchedule.length > 0) {
    for (const bs of baseSchedule) {
      windows.push({ start: parseTime(bs.start_time), end: parseTime(bs.end_time) });
    }
  }

  if (windows.length === 0) return [];

  // Merge overlapping
  windows.sort((a, b) => a.start - b.start);
  const merged: Window[] = [windows[0]];
  for (let i = 1; i < windows.length; i++) {
    const last = merged[merged.length - 1];
    if (windows[i].start <= last.end) last.end = Math.max(last.end, windows[i].end);
    else merged.push(windows[i]);
  }
  windows = merged;

  // Subtract partial blocks
  for (const block of partialBlocks) {
    const bStart = parseTime(block.start_time);
    const bEnd = parseTime(block.end_time);
    const next: Window[] = [];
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

// Taken times for one groomer on one day. `bookings` are already that
// groomer's rows for the day; `migratedForDay` is every old-system booking on
// the day and is matched to the groomer by name (exact, any case, or
// first-name prefix).
function getGroomerBusy(
  staffName: string,
  bookings: any[],
  migratedForDay: any[],
): Window[] {
  const busy: Window[] = [];

  for (const b of bookings || []) {
    const start = parseTime(b.booking_time);
    const dur = Number(
      b.duration_minutes ??
        (b as any).services?.duration_minutes ??
        (b as any).breeds?.duration_minutes ??
        90,
    );
    busy.push({ start, end: start + dur });
  }

  const fullLower = staffName.toLowerCase();
  const firstLower = (staffName.split(" ")[0] || staffName).toLowerCase();
  for (const mb of migratedForDay || []) {
    if (!mb.booking_time) continue;
    const name = String(mb.staff_name || "").toLowerCase();
    if (!name) continue;
    if (name !== fullLower && !name.startsWith(firstLower)) continue;
    const start = parseTime(mb.booking_time);
    const dur = Number(mb.duration_minutes || 0) || 90;
    busy.push({ start, end: start + dur });
  }

  return busy;
}


// Reads every matching row, a page at a time, and throws on a failed read so
// the caller answers with its fallback instead of guessing from partial data.
async function fetchAllRows(build: () => any): Promise<any[]> {
  const PAGE = 1000;
  const out: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().order("id").range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

interface AvailabilityData {
  staff: any[];
  servicesByStaff: Map<string, Set<string>>;
  overrides: Map<string, any[]>; // staffId|date
  rota: Map<string, any[]>; // staffId|dayOfWeek
  bookings: Map<string, any[]>; // staffId|date
  migrated: Map<string, any[]>; // date
}

function pushTo(map: Map<string, any[]>, key: string, row: any) {
  const arr = map.get(key);
  if (arr) arr.push(row);
  else map.set(key, [row]);
}

// Loads everything the availability search needs for a whole date range in
// six queries (staff, then five in parallel), instead of ~10 queries per day.
async function loadAvailabilityData(
  supabase: any,
  fromDate: string,
  toDate: string,
): Promise<AvailabilityData> {
  const data: AvailabilityData = {
    staff: [],
    servicesByStaff: new Map(),
    overrides: new Map(),
    rota: new Map(),
    bookings: new Map(),
    migrated: new Map(),
  };

  const { data: allStaff, error: staffErr } = await supabase
    .from("staff")
    .select("id, name, is_accepting_bookings, block_new_bookings, employment_end_date")
    .eq("is_accepting_bookings", true)
    .or("block_new_bookings.is.null,block_new_bookings.eq.false");
  if (staffErr) throw new Error(staffErr.message);
  data.staff = allStaff || [];
  if (data.staff.length === 0) return data;

  const staffIds = data.staff.map((s: any) => s.id);
  const [assignments, overrides, rota, bookings, migrated] = await Promise.all([
    fetchAllRows(() =>
      supabase.from("staff_services").select("staff_id, service_id").in("staff_id", staffIds)
    ),
    fetchAllRows(() =>
      supabase
        .from("staff_schedule_overrides")
        .select("staff_id, override_date, start_time, end_time, is_working")
        .in("staff_id", staffIds)
        .gte("override_date", fromDate)
        .lte("override_date", toDate)
    ),
    fetchAllRows(() =>
      supabase
        .from("staff_availability")
        .select("staff_id, day_of_week, start_time, end_time, is_available")
        .in("staff_id", staffIds)
        .eq("is_available", true)
    ),
    fetchAllRows(() =>
      supabase
        .from("bookings")
        .select(
          "staff_id, booking_date, booking_time, duration_minutes, services(duration_minutes), breeds(duration_minutes), status",
        )
        .in("staff_id", staffIds)
        .gte("booking_date", fromDate)
        .lte("booking_date", toDate)
        .not("status", "in", '("Cancelled","No Show","Refunded")')
    ),
    fetchAllRows(() =>
      supabase
        .from("migrated_bookings")
        .select("booking_date, booking_time, duration_minutes, staff_name, payment_status")
        .gte("booking_date", fromDate)
        .lte("booking_date", toDate)
        .not("payment_status", "in", '("Cancelled","Refunded")')
    ),
  ]);

  for (const a of assignments) {
    if (!data.servicesByStaff.has(a.staff_id)) data.servicesByStaff.set(a.staff_id, new Set());
    data.servicesByStaff.get(a.staff_id)!.add(a.service_id);
  }
  for (const o of overrides) pushTo(data.overrides, `${o.staff_id}|${o.override_date}`, o);
  for (const r of rota) pushTo(data.rota, `${r.staff_id}|${r.day_of_week}`, r);
  for (const b of bookings) pushTo(data.bookings, `${b.staff_id}|${b.booking_date}`, b);
  for (const m of migrated) pushTo(data.migrated, String(m.booking_date), m);

  console.log(
    `[loadAvailabilityData] ${fromDate}..${toDate}: staff=${data.staff.length} overrides=${overrides.length} rota=${rota.length} bookings=${bookings.length} migrated=${migrated.length}`,
  );
  return data;
}

// Free slots for one day, worked out in memory from the preloaded data.
function findAvailableSlots(
  data: AvailabilityData,
  date: string,
  duration: number,
  serviceId: string,
): { time: string; groomer: string; staff_id: string }[] {
  // The salon only opens Monday to Saturday.
  if (!OPEN_DOW.includes(dowFromIso(date))) return [];

  // Rule (mirrors check-availability): if a groomer has rows in staff_services,
  // they're restricted to those services. If they have NO rows, they can do all.
  const eligible = data.staff.filter((s: any) => {
    if (s.employment_end_date && String(s.employment_end_date) < date) return false;
    const set = data.servicesByStaff.get(s.id);
    if (!set || set.size === 0) return true; // legacy: can do all
    return set.has(serviceId);
  });

  const dbDow = dayOfWeekDb(date);
  const result: { time: string; groomer: string; staff_id: string }[] = [];
  const summary: string[] = [];
  for (const g of eligible) {
    const windows = getGroomerWindows(
      data.overrides.get(`${g.id}|${date}`) || [],
      data.rota.get(`${g.id}|${dbDow}`) || [],
    );
    if (windows.length === 0) {
      summary.push(`${g.name}: off`);
      continue;
    }
    const busy = getGroomerBusy(
      g.name,
      data.bookings.get(`${g.id}|${date}`) || [],
      data.migrated.get(date) || [],
    );
    const slots = findSlotsForGroomer(windows, busy, duration);
    summary.push(`${g.name}: ${busy.length} busy, ${slots.length} slots`);
    for (const s of slots) {
      result.push({ time: fmtTime(s), groomer: g.name.split(" ")[0], staff_id: g.id });
    }
  }
  console.log(`[findAvailableSlots] ${date} → ${summary.join("; ") || "no eligible groomers"}`);

  result.sort((a, b) => parseTime(a.time) - parseTime(b.time));
  return result;
}

async function sendSms(phone: string, body: string) {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  if (!sid || !token) {
    console.error("[phone-booking] Twilio creds missing");
    return;
  }
  const MESSAGING_SERVICE_SID = "MG3c95c22cb05574f545cc1b32d9db4600";
  const params = new URLSearchParams();
  params.append("To", phone);
  params.append("MessagingServiceSid", MESSAGING_SERVICE_SID);
  params.append("Body", body);
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
      },
      body: params.toString(),
    },
  );
  if (!res.ok) {
    console.error("[phone-booking] Twilio error", await res.text());
  }
}

async function sendEmail(subject: string, htmlBody: string) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) {
    console.error("[phone-booking] RESEND_API_KEY missing");
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "Fluff & Scruff Studio <bookings@fluffandscruff.co.uk>",
      to: ["info@fluffandscruff.co.uk"],
      subject,
      html: htmlBody,
    }),
  });
  if (!res.ok) {
    console.error("[phone-booking] Resend error", await res.text());
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const action = body?.action;
  console.log(`[phone-booking] action=${action}`, body);

  try {
    // ─────────────────────────── get_services ───────────────────────────
    if (action === "get_services") {
      const FALLBACK_SERVICES = [
        "Full Groom",
        "Bath & Brush",
        "Nail Trim & Filing",
        "Ultrasonic Teeth Cleaning",
        "Puppy Special",
      ];

      // Date calculation — hardcoded/independent, never relies on DB.
      let dateInfo: any;
      let todayStr = "";
      let todayName = "";
      try {
        dateInfo = buildDateResponse();
        todayStr = dateInfo.today;
        todayName = dateInfo.today_name;
      } catch (e) {
        console.error("buildDateResponse failed, using manual fallback:", e);
        try {
          const fmt = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Europe/London",
            year: "numeric", month: "2-digit", day: "2-digit",
          });
          todayStr = fmt.format(new Date());
        } catch {
          todayStr = new Date().toISOString().slice(0, 10);
        }
        const [yy, mm, dd] = todayStr.split("-").map(Number);
        const dow = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay();
        todayName = DAY_NAMES[dow];
        const tomorrowIso = (() => {
          const dt = new Date(Date.UTC(yy, mm - 1, dd));
          dt.setUTCDate(dt.getUTCDate() + 1);
          return dt.toISOString().slice(0, 10);
        })();
        const tomorrowDow = dowFromIso(tomorrowIso);
        const this_week: { day: string; date: string; human_readable: string }[] = [];
        for (let off = 1; off <= 6 - dow; off++) {
          const dt = new Date(Date.UTC(yy, mm - 1, dd));
          dt.setUTCDate(dt.getUTCDate() + off);
          const d2 = (dow + off) % 7;
          if (OPEN_DOW.includes(d2)) {
            const iso = dt.toISOString().slice(0, 10);
            this_week.push({ day: DAY_NAMES[d2], date: iso, human_readable: humanReadableFromIso(iso) });
          }
        }
        const next_week: { day: string; date: string; human_readable: string }[] = [];
        const toNextSun = 7 - dow;
        for (let off = 1; off <= 6; off++) {
          const dt = new Date(Date.UTC(yy, mm - 1, dd));
          dt.setUTCDate(dt.getUTCDate() + toNextSun + off);
          const iso = dt.toISOString().slice(0, 10);
          next_week.push({ day: DAY_NAMES[off], date: iso, human_readable: humanReadableFromIso(iso) });
        }
        const next_open_days: { day: string; date: string; human_readable: string }[] = [];
        let ndOff = 1;
        while (next_open_days.length < 7 && ndOff < 30) {
          const dt = new Date(Date.UTC(yy, mm - 1, dd));
          dt.setUTCDate(dt.getUTCDate() + ndOff);
          const iso = dt.toISOString().slice(0, 10);
          const d2 = dowFromIso(iso);
          if (OPEN_DOW.includes(d2)) {
            next_open_days.push({ day: DAY_NAMES[d2], date: iso, human_readable: humanReadableFromIso(iso) });
          }
          ndOff++;
        }
        dateInfo = {
          today: todayStr,
          today_name: todayName,
          today_human_readable: humanReadableFromIso(todayStr),
          tomorrow: {
            date: tomorrowIso,
            day: DAY_NAMES[tomorrowDow],
            human_readable: humanReadableFromIso(tomorrowIso),
            is_open: OPEN_DOW.includes(tomorrowDow),
          },
          this_week,
          next_week,
          next_open_days,
          timezone: "Europe/London",
        };
      }

      console.log("get_services called, today is:", todayStr, "day:", todayName);

      // Try DB; on ANY failure, use fallback list. Never throw.
      let services: string[] = FALLBACK_SERVICES;
      try {
        const { data, error } = await supabase
          .from("services")
          .select("name")
          .eq("is_active", true)
          .order("name");
        if (error) {
          console.error("get_services db error, using fallback:", error.message);
        } else if (Array.isArray(data) && data.length > 0) {
          services = data.map((s: any) => s?.name).filter((n: any) => typeof n === "string" && n.length > 0);
          if (services.length === 0) services = FALLBACK_SERVICES;
        }
      } catch (e) {
        console.error("get_services threw, using fallback services:", e);
        services = FALLBACK_SERVICES;
      }

      console.log("get_services returning successfully");
      return json({ services, ...dateInfo });
    }

    // ─────────────────────────── check_availability ───────────────────────────
    if (action === "check_availability") {
      const FALLBACK = {
        available: false,
        slots: [],
        message: "Unable to check availability for that date. Please try another date or call us on 01708 606655.",
        error: false,
      };
      try {
        console.log("[check_availability] incoming body:", body);
        const { date: rawDate, service_name: rawServiceName, breed_name } = body;
        console.log("check_availability called with:",
          JSON.stringify({ action, date: rawDate, service_name: rawServiceName, breed_name }),
          "today in London is:", resolveDate("today"));
        if (!rawDate || !rawServiceName) {
          console.log("[check_availability] missing date or service_name");
          return json(FALLBACK);
        }

        const date = parseDateInput(String(rawDate));
        const serviceName = fuzzyServiceName(String(rawServiceName));
        console.log("[check_availability] resolved date:", date, "serviceName:", serviceName);

        if (date !== "asap" && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          console.log("[check_availability] could not parse date:", rawDate);
          return json(FALLBACK);
        }

        const { data: service, error: svcErr } = await supabase
          .from("services")
          .select("id, duration_minutes, name")
          .ilike("name", serviceName)
          .eq("is_active", true)
          .maybeSingle();
        console.log("[check_availability] service lookup:", { service, svcErr });
        if (!service) return json(FALLBACK);

        let duration = Number(service.duration_minutes || 0);
        if (breed_name) {
          const { data: breed, error: breedErr } = await supabase
            .from("breeds")
            .select("name, duration_minutes")
            .ilike("name", `%${String(breed_name).trim()}%`)
            .order("duration_minutes", { ascending: false })
            .limit(1);
          const breedRow = Array.isArray(breed) ? breed[0] : breed;
          console.log("[check_availability] breed lookup:", { breed_name, breedRow, breedErr });
          if (breedRow?.duration_minutes) duration = Number(breedRow.duration_minutes);
        } else {
          console.log("[check_availability] no breed_name provided; using default duration");
        }
        if (!duration || duration <= 0) duration = 90;
        console.log("[check_availability] final duration:", duration);

        const formatSlots = (arr: { time: string; groomer: string }[]) =>
          arr.slice(0, 10).map((s) => ({ time: s.time, groomerName: s.groomer }));

        // ── ASAP: scan today → today+30, Mon–Sat only, return first day with slots ──
        if (date === "asap") {
          const todayIso = londonTodayIso();
          const data = await loadAvailabilityData(
            supabase,
            todayIso,
            addDaysIso(todayIso, SEARCH_DAYS_AHEAD),
          );
          for (let i = 0; i <= SEARCH_DAYS_AHEAD; i++) {
            const candidate = addDaysIso(todayIso, i);
            if (!OPEN_DOW.includes(dowFromIso(candidate))) continue;
            const s = findAvailableSlots(data, candidate, duration, service.id);
            if (s.length > 0) {
              console.log("[check_availability] ASAP match:", candidate, s.length, "slots");
              return json({
                available: true,
                date: candidate,
                date_human: humanReadableFromIso(candidate),
                searched_from: "asap",
                slots: formatSlots(s),
              });
            }
          }
          console.log(`[check_availability] ASAP: no slots in next ${SEARCH_DAYS_AHEAD} days`);
          return json({
            available: false,
            searched_from: "asap",
            message: `No availability in the next ${SEARCH_DAYS_AHEAD} days. Please call 01708 606655.`,
          });
        }

        // One bulk load covers the requested day and the next-available search.
        const data = await loadAvailabilityData(
          supabase,
          date,
          nextDate(date, SEARCH_DAYS_AHEAD),
        );
        const slots = findAvailableSlots(data, date, duration, service.id);
        console.log("[check_availability] final slots found:", slots.length, slots.slice(0, 5));

        if (slots.length > 0) {
          return json({
            available: true,
            date,
            date_human: humanReadableFromIso(date),
            slots: formatSlots(slots),
          });
        }

        // No slots on requested date — search forward for the next open day
        // with availability AND include its slots so the AI can offer them
        // in the same tool call.
        let nextAvailDate: string | null = null;
        let nextAvailSlots: { time: string; groomer: string }[] = [];
        for (let i = 1; i <= SEARCH_DAYS_AHEAD; i++) {
          const candidate = nextDate(date, i);
          if (!OPEN_DOW.includes(dowFromIso(candidate))) continue;
          const s = findAvailableSlots(data, candidate, duration, service.id);
          if (s.length > 0) {
            nextAvailDate = candidate;
            nextAvailSlots = s;
            break;
          }
        }
        console.log("[check_availability] next available:", nextAvailDate, nextAvailSlots.length, "slots");

        return json({
          available: false,
          date,
          date_human: humanReadableFromIso(date),
          slots: [],
          message: nextAvailDate
            ? `No availability on ${humanReadableFromIso(date)}. Next available: ${humanReadableFromIso(nextAvailDate)}.`
            : `No availability on ${humanReadableFromIso(date)}.`,
          next_available_date: nextAvailDate,
          next_available_human: nextAvailDate ? humanReadableFromIso(nextAvailDate) : null,
          next_available_slots: nextAvailDate ? formatSlots(nextAvailSlots) : [],
        });
      } catch (e: any) {
        console.error("[check_availability] caught error:", e?.message || e);
        return json(FALLBACK);
      }
    }

    // ─────────────────────────── create_booking ───────────────────────────
    if (action === "create_booking") {
      const {
        customer_name, customer_phone, breed_name,
        service_name, date, time, groomer_name, notes,
      } = body;
      let { dog_name } = body;

      // Fallback: ElevenLabs may not send dog_name as a separate field.
      if (!dog_name || !String(dog_name).trim()) {
        dog_name = breed_name ? String(breed_name) : "Dog";
        console.log("[create_booking] dog_name missing, falling back to:", dog_name);
      }

      console.log("[create_booking] starting", JSON.stringify({
        customer_name, customer_phone, dog_name, breed_name,
        service_name, date, time, groomer_name, notes,
      }));

      if (!customer_name || !customer_phone || !service_name ||
          !date || !time || !groomer_name) {
        const missing = {
          customer_name: !customer_name, customer_phone: !customer_phone,
          service_name: !service_name,
          date: !date, time: !time, groomer_name: !groomer_name,
        };
        console.log("[create_booking] missing fields:", JSON.stringify(missing));
        return json({
          success: false,
          error: `Missing required booking fields: ${
            Object.entries(missing).filter(([, v]) => v).map(([k]) => k).join(", ")
          }`,
        }, 400);
      }

      // Blacklisted callers: decline politely, never reveal the reason.
      try {
        const blPhone = normalizePhone(String(customer_phone));
        const { data: blHit } = await supabase
          .from("customer_blacklist")
          .select("id")
          .eq("status", "active")
          .eq("phone_normalised", blPhone)
          .limit(1);
        if (blHit && blHit.length > 0) {
          await supabase.from("blacklist_block_events").insert({
            blacklist_id: blHit[0].id,
            matched_on: "phone",
            matched_value: blPhone,
            channel: "phone",
            attempted_name: String(customer_name).slice(0, 200),
          });
          console.log("[create_booking] blocked: caller is blacklisted");
          return json({
            success: false,
            error:
              "Sorry, our booking system is having a technical issue and I can't complete that booking right now. Please try again later or call the salon.",
          }, 200);
        }
      } catch (e) {
        console.error("[create_booking] blacklist check failed (allowing booking):", e);
      }

      const fuzzyService = fuzzyServiceName(String(service_name));
      console.log("[create_booking] fuzzy service name:", service_name, "→", fuzzyService);

      let { data: service, error: svcErr } = await supabase
        .from("services")
        .select("id, name, fixed_price, duration_minutes")
        .ilike("name", fuzzyService)
        .eq("is_active", true)
        .maybeSingle();
      if (!service) {
        // Fallback: contains-match
        const { data: svc2 } = await supabase
          .from("services")
          .select("id, name, fixed_price, duration_minutes")
          .ilike("name", `%${fuzzyService}%`)
          .eq("is_active", true)
          .limit(1);
        service = (svc2 && svc2[0]) || null;
      }
      console.log("[create_booking] service lookup result:", JSON.stringify({ service, svcErr }));
      if (!service) {
        return json({
          success: false,
          error: `Service not found: ${service_name}`,
        }, 400);
      }

      let breedId: string | null = null;
      let duration = Number(service.duration_minutes || 0);
      let breedData: any = null;
      let breedRow: any = null;
      let breedMatchMethod: "original_ilike" | "reversed_words" | "per_word_match" | "not_found" = "not_found";
      if (breed_name) {
        const rawBreed = String(breed_name).trim();
        const words = rawBreed.split(/\s+/).filter(Boolean);

        // Strategy 1: original ILIKE %input%
        let { data: attempt1 } = await supabase
          .from("breeds")
          .select("id, name, duration_minutes, price_full_groom, price_bath_brush")
          .ilike("name", `%${rawBreed}%`)
          .order("duration_minutes", { ascending: false })
          .limit(1);
        breedRow = (attempt1 && attempt1[0]) || null;
        if (breedRow) breedMatchMethod = "original_ilike";

        // Strategy 2: reversed word order with %w2%w1% pattern
        // e.g. "Rough Collie" -> "%Collie%Rough%" matches "Collie (Rough)"
        if (!breedRow && words.length >= 2) {
          const reversedPattern = "%" + [...words].reverse().join("%") + "%";
          const { data: attempt2 } = await supabase
            .from("breeds")
            .select("id, name, duration_minutes, price_full_groom, price_bath_brush")
            .ilike("name", reversedPattern)
            .order("duration_minutes", { ascending: false })
            .limit(1);
          breedRow = (attempt2 && attempt2[0]) || null;
          if (breedRow) breedMatchMethod = "reversed_words";
        }

        // Strategy 3: per-word search, pick breed matching most words
        if (!breedRow && words.length >= 1) {
          const orFilter = words
            .map((w) => `name.ilike.%${w.replace(/[,()]/g, "")}%`)
            .join(",");
          const { data: attempt3 } = await supabase
            .from("breeds")
            .select("id, name, duration_minutes, price_full_groom, price_bath_brush")
            .or(orFilter)
            .limit(50);
          if (attempt3 && attempt3.length > 0) {
            const lowerWords = words.map((w) => w.toLowerCase());
            const scored = attempt3
              .map((b: any) => {
                const lname = String(b.name || "").toLowerCase();
                const score = lowerWords.filter((w) => lname.includes(w)).length;
                return { b, score };
              })
              .sort((a, b) => b.score - a.score);
            if (scored[0]?.score > 0) {
              breedRow = scored[0].b;
              breedMatchMethod = "per_word_match";
            }
          }
        }

        breedData = { breedRow };
        if (breedRow) {
          breedId = breedRow.id;
          if (breedRow.duration_minutes) duration = Number(breedRow.duration_minutes);
        }
      }
      console.log("[create_booking] breed lookup result:", JSON.stringify({ ...breedData, method: breedMatchMethod }));
      if (!duration || duration <= 0) duration = 90;

      // Find groomer (match by full name or first name)
      const { data: staffMatches, error: staffErr } = await supabase
        .from("staff")
        .select("id, name, is_accepting_bookings, block_new_bookings, employment_end_date")
        .or(`name.ilike.${groomer_name},name.ilike.${groomer_name}%`);
      const groomer = (staffMatches || []).find((s: any) =>
        s.is_accepting_bookings && !s.block_new_bookings &&
        (!s.employment_end_date || s.employment_end_date >= date),
      );
      console.log("[create_booking] staff lookup result:", JSON.stringify({ staffMatches, staffErr, picked: groomer }));
      if (!groomer) {
        return json({
          success: false,
          error: `Groomer not available: ${groomer_name}`,
        }, 400);
      }

      // Lookup price — base service price ONLY. Never add unexplained amounts (e.g. add-ons not requested by caller).
      let totalPrice = 0;
      let priceSource = "none";
      let priceData: any = null;
      if (breedId) {
        const { data: priceRow, error: priceErr } = await supabase
          .from("service_prices")
          .select("price")
          .eq("service_id", service.id)
          .eq("breed_id", breedId)
          .maybeSingle();
        priceData = { priceRow, priceErr };
        if (priceRow?.price != null && Number(priceRow.price) > 0) {
          totalPrice = Number(priceRow.price);
          priceSource = "service_prices";
        }
      }
      // Fallback: read price from the breeds table based on service kind
      if (totalPrice <= 0 && breedRow) {
        const svcLower = String(service.name || "").toLowerCase();
        let breedPrice = 0;
        if (svcLower.includes("full groom")) {
          breedPrice = Number(breedRow.price_full_groom || 0);
        } else if (svcLower.includes("bath")) {
          // matches "Bath & Brush" and "Bath and Brush"
          breedPrice = Number(breedRow.price_bath_brush || 0);
        }
        if (breedPrice > 0) {
          totalPrice = breedPrice;
          priceSource = "breeds." + (svcLower.includes("full groom") ? "price_full_groom" : "price_bath_brush");
        }
      }
      if (totalPrice <= 0 && service.fixed_price != null && Number(service.fixed_price) > 0) {
        totalPrice = Number(service.fixed_price);
        priceSource = "services.fixed_price";
      }
      console.log("[create_booking] price lookup result:", JSON.stringify({ priceData, totalPrice, priceSource }));
      if (totalPrice <= 0) {
        totalPrice = 52; // last-resort estimate fallback
        priceSource = "hardcoded_52";
      }

      // Normalised price-source tag for response/logging
      const priceSourceTag: "service_prices" | "breeds_column" | "services_fixed_price" | "hardcoded_52" =
        priceSource === "service_prices" ? "service_prices"
        : priceSource.startsWith("breeds.") ? "breeds_column"
        : priceSource === "services.fixed_price" ? "services_fixed_price"
        : "hardcoded_52";
      console.log("[create_booking] price source:", priceSourceTag, "amount:", totalPrice);

      // Re-verify availability via the existing edge function for consistency
      const verifyRes = await fetch(
        `${Deno.env.get("SUPABASE_URL")}/functions/v1/check-availability`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({
            groomer_id: groomer.id,
            date,
            start_time: time,
            duration_minutes: duration,
            service_id: service.id,
          }),
        },
      );
      const verify = await verifyRes.json();
      console.log("[create_booking] availability verify:", JSON.stringify(verify));
      if (!verify?.available) {
        return json({
          success: false,
          error: verify?.reason || "That time slot is no longer available",
        }, 409);
      }

      const phoneNorm = normalizePhone(customer_phone);

      // ─── Customer profile lookup / creation (migrated_customers) ───
      // Try to find an existing customer by phone (any common UK format).
      // If found, we re-use their email so the booking card links to their
      // profile via /admin/customers/:email (matches useCustomerProfileLink).
      // If not found, we create a new migrated_customers row so future
      // bookings, SMS clicks and profile views all flow through one record.
      let customerEmailForBooking: string | null = null;
      let resolvedCustomerId: string | null = null;
      let resolvedAuthUserId: string | null = null;
      try {
        const phoneVariants = new Set<string>([phoneNorm, customer_phone]);
        if (phoneNorm.startsWith("+44")) {
          phoneVariants.add("0" + phoneNorm.slice(3));
          phoneVariants.add(phoneNorm.slice(1)); // 44xxx
        }
        const raw = (customer_phone || "").replace(/[\s\-\(\)]/g, "");
        if (raw.startsWith("0")) {
          phoneVariants.add("+44" + raw.slice(1));
          phoneVariants.add("44" + raw.slice(1));
        }
        const variants = Array.from(phoneVariants).filter(Boolean);

        const orFilter = variants
          .flatMap((p) => [`phone.eq.${p}`, `secondary_phone.eq.${p}`])
          .join(",");
        const { data: existing, error: lookupErr } = await supabase
          .from("migrated_customers")
          .select("id, email, full_name, supabase_user_id")
          .or(orFilter)
          .order("activated_at", { ascending: false, nullsFirst: false })
          .limit(1);
        if (lookupErr) {
          console.error("[create_booking] customer lookup err", lookupErr);
        }
        const found = existing && existing[0];
        if (found) {
          resolvedCustomerId = found.id;
          resolvedAuthUserId = found.supabase_user_id || null;
          customerEmailForBooking = found.email || null;
          console.log("[create_booking] matched existing customer", {
            id: found.id, email: found.email, hasAuth: !!found.supabase_user_id,
          });
        } else {
          const { data: created, error: createErr } = await supabase
            .from("migrated_customers")
            .insert({
              full_name: customer_name,
              phone: phoneNorm,
              status: "pending",
            })
            .select("id, email, supabase_user_id")
            .single();
          if (createErr) {
            console.error("[create_booking] customer create failed", createErr);
          } else if (created) {
            resolvedCustomerId = created.id;
            customerEmailForBooking = created.email || null;
            console.log("[create_booking] created new customer", created.id);
          }
        }
      } catch (e) {
        console.error("[create_booking] customer link error", e);
      }

      console.log("[create_booking] inserting booking...");
      const { data: inserted, error: insertErr } = await supabase
        .from("bookings")
        .insert({
          customer_name,
          customer_phone: phoneNorm,
          customer_email: customerEmailForBooking,
          dog_name,
          breed_id: breedId,
          service_id: service.id,
          staff_id: groomer.id,
          booking_date: date,
          booking_time: time,
          duration_minutes: duration,
          total_price: totalPrice,
          deposit_paid: 0,
          status: "Pending",
          booking_source: "phone_ai",
          created_by_staff: "AI Receptionist",
          notes: notes || null,
        })
        .select("id")
        .single();

      if (insertErr) {
        console.error("[phone-booking] insert error", insertErr);
        return json({
          success: false,
          error: `Failed to create booking: ${insertErr.message || insertErr}`,
        }, 500);
      }
      console.log("[create_booking] booking created:", JSON.stringify(inserted));

      // Safeguard: warn if customer profile linking failed but do not fail the booking
      if (!customerEmailForBooking && !resolvedCustomerId) {
        console.error(
          "[create_booking] WARNING: booking created but customer profile not linked. booking_id:",
          inserted.id,
        );
      } else if (!customerEmailForBooking) {
        console.warn(
          "[create_booking] NOTE: booking created and linked to customer record but no email available — name click will fall back to phone lookup. booking_id:",
          inserted.id,
          "customer_id:",
          resolvedCustomerId,
        );
      }

      // ─── Pet registration ───
      // customer_pets.user_id references auth.users, so we can only add a pet
      // when the customer has activated their account (supabase_user_id set).
      if (resolvedAuthUserId && dog_name) {
        try {
          const { data: existingPets } = await supabase
            .from("customer_pets")
            .select("id, pet_name, breed_id")
            .eq("user_id", resolvedAuthUserId);
          const dogLower = String(dog_name).trim().toLowerCase();
          const alreadyExists = (existingPets || []).some((p: any) =>
            String(p.pet_name || "").trim().toLowerCase() === dogLower &&
            (breedId ? p.breed_id === breedId : true),
          );
          if (!alreadyExists) {
            const { error: petErr } = await supabase
              .from("customer_pets")
              .insert({
                user_id: resolvedAuthUserId,
                pet_name: dog_name,
                breed_id: breedId,
                notes: "Added automatically from phone booking",
              });
            if (petErr) console.error("[create_booking] pet insert failed", petErr);
            else console.log("[create_booking] dog registered to customer profile");
          }
        } catch (e) {
          console.error("[create_booking] pet register error", e);
        }
      }

      // Audit trail — booking created by AI
      supabase.from("booking_audit_log").insert({
        booking_id: inserted.id,
        event_type: "created_by_ai",
        performed_by: "AI Receptionist",
        new_date: date,
        new_time: time,
        note: "Booking created by AI phone receptionist",
      }).then(({ error }: any) => {
        if (error) console.error("[phone-booking] audit log failed", error);
      });

      // Groomer activity log
      supabase.from("groomer_activity_log").insert({
        staff_id: groomer.id,
        action_type: "booking_created",
        action_summary:
          `AI Receptionist booked ${customer_name} (${dog_name}) for ` +
          `${service_name} on ${date} at ${time} via phone call`,
        booking_id: inserted.id,
        customer_name,
        dog_name,
        booking_date: date,
        booking_time: time,
        service_name,
        extra_details: { source: "phone_ai", performed_by: "AI Receptionist" },
      }).then(({ error }: any) => {
        if (error) console.error("[phone-booking] activity log failed", error);
      });

      // Queue a deposit-link SMS for ~3 minutes from now (sender cron picks it up).
      let depositQueued = false;
      const { error: queueErr } = await supabase
        .from("phone_booking_deposit_queue")
        .insert({
          booking_id: inserted.id,
          customer_phone: phoneNorm,
          customer_name,
          status: "pending",
        });
      if (queueErr) {
        console.error("[phone-booking] deposit queue insert failed", queueErr);
      } else {
        depositQueued = true;
      }

      const groomerFirst = groomer.name.split(" ")[0] || groomer.name;
      const customerFirst = customer_name.split(" ")[0] || customer_name;
      const smsBody =
        `Hi ${customerFirst}, your grooming appointment for ${dog_name} has been ` +
        `received for ${date} at ${time} with ${groomerFirst} at Fluff & Scruff Studio. ` +
        `We will be in touch shortly to confirm. Call 01708 606655 with any questions.`;

      // Best-effort notifications — don't fail the booking on these
      sendSms(phoneNorm, smsBody).catch((e) =>
        console.error("[phone-booking] sms failed", e),
      );

      const emailHtml = `
        <h2>📞 New Phone Booking</h2>
        <p><strong>Customer:</strong> ${customer_name}</p>
        <p><strong>Phone:</strong> ${phoneNorm}</p>
        <p><strong>Dog:</strong> ${dog_name} (${breed_name || "breed not given"})</p>
        <p><strong>Service:</strong> ${service_name}</p>
        <p><strong>Date / Time:</strong> ${date} at ${time}</p>
        <p><strong>Groomer:</strong> ${groomer.name}</p>
        <p><strong>Duration:</strong> ${duration} min</p>
        <p><strong>Price:</strong> £${totalPrice}</p>
        <p><strong>Notes:</strong> ${notes || "—"}</p>
        <p><strong>Booking ID:</strong> ${inserted.id}</p>
      `;
      sendEmail(
        `📞 Phone Booking — ${customer_name} — ${dog_name} — ${date}`,
        emailHtml,
      ).catch((e) => console.error("[phone-booking] email failed", e));

      return json({
        success: true,
        booking_id: inserted.id,
        breed_match_method: breedMatchMethod,
        price_source: priceSourceTag,
        price_used: totalPrice,
        message: depositQueued
          ? "Booking created. Deposit link will be sent by SMS shortly."
          : "Booking created successfully",
        deposit_link_queued: depositQueued,
      });
    }

    // ─────────────────────────── lookup_customer ───────────────────────────
    if (action === "lookup_customer") {
      const { phone, email, customer_name } = body;
      if (!phone && !email && !customer_name) {
        return json({ error: "At least one of phone, email, or customer_name is required" }, 400);
      }

      let matches: any[] = [];

      // 1. Search by phone if provided
      if (phone) {
        const raw = String(phone).trim().replace(/[\s\-\(\)]/g, "");
        const candidates = new Set<string>([raw]);
        const normalized = normalizePhone(raw);
        candidates.add(normalized);
        if (normalized.startsWith("+44")) {
          candidates.add("0" + normalized.slice(3));
          candidates.add(normalized.slice(3));
          candidates.add(normalized.slice(1));
        }
        if (raw.startsWith("0")) candidates.add(raw.slice(1));
        const list = Array.from(candidates).filter(Boolean);
        const { data } = await supabase
          .from("bookings")
          .select("customer_name, customer_phone, dog_name, booking_date, breeds(name)")
          .in("customer_phone", list)
          .order("booking_date", { ascending: false });
        if (data && data.length > 0) matches = data;
      }

      // 2. Search by email if no phone match and email provided
      if (matches.length === 0 && email) {
        const { data } = await supabase
          .from("bookings")
          .select("customer_name, customer_phone, dog_name, booking_date, breeds(name)")
          .ilike("customer_email", String(email).trim())
          .order("booking_date", { ascending: false });
        if (data && data.length > 0) matches = data;
      }

      // 3. Search by customer_name ilike if still no match and name provided
      if (matches.length === 0 && customer_name) {
        const { data } = await supabase
          .from("bookings")
          .select("customer_name, customer_phone, dog_name, booking_date, breeds(name)")
          .ilike("customer_name", `%${String(customer_name).trim()}%`)
          .order("booking_date", { ascending: false });
        if (data && data.length > 0) matches = data;
      }

      if (!matches || matches.length === 0) {
        return json({ found: false });
      }

      const latest: any = matches[0];
      return json({
        found: true,
        customer_name: latest.customer_name,
        dog_name: latest.dog_name,
        breed_name: latest.breeds?.name || null,
        last_visit: latest.booking_date,
        total_visits: matches.length,
      });
    }

    // ─────────────────────────── reschedule_booking ───────────────────────────
    if (action === "reschedule_booking") {
      const {
        customer_phone,
        original_date,
        original_time,
        new_date,
        new_time,
        service_name,
        groomer_name,
      } = body;

      console.log("[reschedule_booking] starting", JSON.stringify(body));

      if (!customer_phone || !new_date || !new_time || !service_name || !groomer_name) {
        return json({
          success: false,
          error: "Missing required fields: customer_phone, new_date, new_time, service_name, groomer_name",
        }, 400);
      }

      // Build candidate phone formats
      const raw = String(customer_phone).trim().replace(/[\s\-\(\)]/g, "");
      const phoneCandidates = new Set<string>([raw]);
      const normalized = normalizePhone(raw);
      phoneCandidates.add(normalized);
      if (normalized.startsWith("+44")) {
        phoneCandidates.add("0" + normalized.slice(3));
        phoneCandidates.add(normalized.slice(3));
        phoneCandidates.add(normalized.slice(1));
      }
      if (raw.startsWith("0")) phoneCandidates.add(raw.slice(1));
      const phoneList = Array.from(phoneCandidates).filter(Boolean);

      // Find existing booking
      let existing: any = null;
      console.log("[reschedule_booking] looking up original booking for phone:", JSON.stringify(phoneList), "date:", original_date, "time:", original_time);
      if (original_date) {
        const { data: matches, error: findErr } = await supabase
          .from("bookings")
          .select("*, breeds(name), services(name)")
          .in("customer_phone", phoneList)
          .eq("booking_date", original_date)
          .not("status", "in", '("Cancelled","No Show","Refunded")')
          .order("booking_time", { ascending: true });
        console.log("[reschedule_booking] existing lookup:", JSON.stringify({ found: matches?.length ?? 0, findErr }));
        if (findErr) {
          return json({ success: false, error: `Lookup failed: ${findErr.message}` }, 500);
        }
        if (original_time && matches && matches.length) {
          const timePrefix = String(original_time).slice(0, 5);
          existing = matches.find((m: any) => String(m.booking_time).slice(0, 5) === timePrefix) || null;
        } else {
          existing = (matches && matches[0]) || null;
        }
        console.log("[reschedule_booking] original booking found:", existing?.id ?? null);
      }

      if (!existing) {
        // Original booking could not be located by the date/time the caller
        // provided. Instead of silently creating a duplicate, return ALL
        // upcoming bookings for this customer so the AI can confirm which
        // appointment the caller actually means.
        console.log("[reschedule_booking] original booking not found — returning upcoming bookings for caller");
        const today = new Date().toISOString().slice(0, 10);
        const { data: upcoming, error: upcomingErr } = await supabase
          .from("bookings")
          .select("id, booking_date, booking_time, dog_name, customer_name, services(name), staff(name)")
          .in("customer_phone", phoneList)
          .gte("booking_date", today)
          .not("status", "in", '("Cancelled","No Show","Refunded")')
          .order("booking_date", { ascending: true })
          .order("booking_time", { ascending: true });
        if (upcomingErr) {
          console.error("[reschedule_booking] upcoming lookup failed:", upcomingErr);
        }
        const upcoming_appointments = (upcoming || []).map((b: any) => ({
          booking_id: b.id,
          date: b.booking_date,
          time: String(b.booking_time || "").slice(0, 5),
          service: b.services?.name || null,
          groomer: b.staff?.name || null,
          dog_name: b.dog_name || null,
        }));
        return json({
          success: false,
          original_not_found: true,
          message:
            upcoming_appointments.length > 0
              ? "Could not find booking on that date. Found these upcoming appointments:"
              : "Could not find that booking and there are no other upcoming appointments for this phone number.",
          upcoming_appointments,
        });
      }

      // From here on the original stays untouched until the new booking exists.
      const fail = (error: string, status: number) =>
        json({
          success: false,
          cancelled_booking_id: null,
          error,
          message: "The original appointment has not been changed.",
        }, status);

      // Blacklisted callers: same polite refusal as create_booking.
      const { data: blHit, error: blErr } = await supabase
        .from("customer_blacklist")
        .select("id")
        .eq("status", "active")
        .eq("phone_normalised", normalizePhone(existing.customer_phone))
        .limit(1);
      if (blErr) console.error("[reschedule_booking] blacklist check failed (allowing):", blErr);
      if (blHit && blHit.length > 0) {
        await supabase.from("blacklist_block_events").insert({
          blacklist_id: blHit[0].id,
          matched_on: "phone",
          matched_value: normalizePhone(existing.customer_phone),
          channel: "phone",
          attempted_name: String(existing.customer_name).slice(0, 200),
        });
        return fail(
          "Sorry, our booking system is having a technical issue and I can't complete that change right now. Please try again later or call the salon.",
          200,
        );
      }

      // The service comes from the original; only look it up if that row has none.
      let serviceId: string | null = existing.service_id;
      let serviceLabel: string = existing.services?.name || service_name;
      if (!serviceId) {
        const { data: svc } = await supabase
          .from("services")
          .select("id, name")
          .ilike("name", `%${fuzzyServiceName(String(service_name))}%`)
          .eq("is_active", true)
          .limit(1);
        if (!svc?.[0]) return fail(`Service not found: ${service_name}`, 400);
        serviceId = svc[0].id;
        serviceLabel = svc[0].name;
      }

      const { data: staffMatches } = await supabase
        .from("staff")
        .select("id, name, is_accepting_bookings, block_new_bookings, employment_end_date")
        .or(`name.ilike.${groomer_name},name.ilike.${groomer_name}%`);
      const groomer = (staffMatches || []).find((s: any) =>
        s.is_accepting_bookings && !s.block_new_bookings &&
        (!s.employment_end_date || s.employment_end_date >= new_date)
      );
      if (!groomer) return fail(`Groomer not available: ${groomer_name}`, 400);

      const duration = Number(existing.duration_minutes) || 90;
      const verifyRes = await fetch(
        `${Deno.env.get("SUPABASE_URL")}/functions/v1/check-availability`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
          },
          body: JSON.stringify({
            groomer_id: groomer.id,
            date: new_date,
            start_time: new_time,
            duration_minutes: duration,
            service_id: serviceId,
          }),
        },
      );
      const verify = await verifyRes.json();
      let slotFree = !!verify?.available;

      // Moving by less than the appointment's own length: the clash may only be
      // with the booking being moved, so look again without it.
      const start = parseTime(new_time);
      const end = start + duration;
      const oldStart = parseTime(existing.booking_time);
      if (
        !slotFree && groomer.id === existing.staff_id && new_date === existing.booking_date &&
        start < oldStart + duration && end > oldStart
      ) {
        const day = await loadAvailabilityData(supabase, new_date, new_date);
        const others = [...(day.bookings.get(`${groomer.id}|${new_date}`) || [])];
        const own = others.findIndex((b: any) => b.booking_time === existing.booking_time);
        if (own >= 0) others.splice(own, 1);
        const windows = getGroomerWindows(
          day.overrides.get(`${groomer.id}|${new_date}`) || [],
          day.rota.get(`${groomer.id}|${dayOfWeekDb(new_date)}`) || [],
        );
        const busy = getGroomerBusy(groomer.name, others, day.migrated.get(new_date) || []);
        slotFree = windows.some((w) => start >= w.start && end <= w.end) &&
          !busy.some((b) => start < b.end && end > b.start);
      }
      if (!slotFree) return fail(verify?.reason || "That time slot is no longer available", 409);

      let created: { id: string; status: string };
      try {
        created = await moveBooking(supabase, existing, {
          date: new_date,
          time: new_time,
          staffId: groomer.id,
          serviceId,
          duration,
        });
      } catch (e) {
        console.error("[reschedule_booking] move failed", e);
        return fail(`Failed to reschedule: ${(e as Error).message}`, 500);
      }
      console.log("[reschedule_booking] moved", existing.id, "→", created.id, created.status);

      const confirmed = created.status === "Confirmed";
      const paid = Number(existing.deposit_paid || 0);
      const oldTime = String(existing.booking_time).slice(0, 5);
      const moved = { old_date: existing.booking_date, old_time: oldTime, new_date, new_time };
      const { error: auditErr } = await supabase.from("booking_audit_log").insert([
        {
          booking_id: existing.id,
          event_type: "cancelled_by_ai",
          performed_by: "AI Receptionist",
          ...moved,
          note: `Moved to ${new_date} ${new_time} via phone call.` +
            (paid > 0
              ? ` Deposit of £${paid.toFixed(2)} transferred to the new booking (${existing.stripe_payment_id || "no card payment"}) — not refunded or forfeited.`
              : ""),
        },
        {
          booking_id: created.id,
          event_type: "rescheduled",
          performed_by: "AI Receptionist",
          ...moved,
          note: `Rescheduled from ${existing.booking_date} ${oldTime} to ${new_date} ${new_time}`,
        },
      ]);
      if (auditErr) console.error("[reschedule_booking] audit log failed", auditErr);

      const { error: activityErr } = await supabase.from("groomer_activity_log").insert({
        staff_id: groomer.id,
        action_type: "reschedule",
        action_summary:
          `AI Receptionist moved ${existing.customer_name} (${existing.dog_name}) from ` +
          `${existing.booking_date} ${oldTime} to ${new_date} ${new_time} via phone call`,
        booking_id: created.id,
        customer_name: existing.customer_name,
        dog_name: existing.dog_name,
        booking_date: new_date,
        booking_time: new_time,
        service_name: serviceLabel,
        extra_details: { source: "phone_ai", performed_by: "AI Receptionist" },
      });
      if (activityErr) console.error("[reschedule_booking] activity log failed", activityErr);

      // Only ask for a deposit when nothing is paid and the booking isn't confirmed.
      if (!confirmed) {
        const { error: queueErr } = await supabase.from("phone_booking_deposit_queue").insert({
          booking_id: created.id,
          customer_phone: existing.customer_phone,
          customer_name: existing.customer_name,
          status: "pending",
        });
        if (queueErr) console.error("[reschedule_booking] deposit queue insert failed", queueErr);
      }

      // Best-effort messages — the move itself is already saved. A Pending booking
      // gets the "updated" email so its real confirmation still goes out on payment.
      const sendCustomerEmail = async () => {
        if (!existing.customer_email) return;
        const { data, error } = await supabase.functions.invoke("send-booking-email", {
          body: {
            booking_id: created.id,
            email_type: confirmed ? "confirmation" : "appointment_updated",
          },
        });
        if (error) throw error;
        if (!data?.success) throw new Error(data?.message || "Email not sent");
      };
      const customerFirst = String(existing.customer_name).split(" ")[0];
      const groomerFirst = groomer.name.split(" ")[0] || groomer.name;
      const results = await Promise.allSettled([
        sendCustomerEmail(),
        sendSms(
          normalizePhone(existing.customer_phone),
          `Hi ${customerFirst}, your grooming appointment for ${existing.dog_name} has been ` +
            `${confirmed ? "moved to" : "received for"} ${new_date} at ${new_time} with ${groomerFirst} at Fluff & Scruff Studio. ` +
            `${confirmed ? "" : "We will be in touch shortly to confirm. "}Call 01708 606655 with any questions.`,
        ),
        sendEmail(
          `📞 Phone Reschedule — ${existing.customer_name} — ${existing.dog_name} — ${new_date}`,
          `<h2>📞 Booking rescheduled by phone</h2>
           <p><strong>Customer:</strong> ${existing.customer_name} (${existing.customer_phone})</p>
           <p><strong>Dog:</strong> ${existing.dog_name}</p>
           <p><strong>Service:</strong> ${serviceLabel}</p>
           <p><strong>From:</strong> ${existing.booking_date} at ${oldTime}</p>
           <p><strong>To:</strong> ${new_date} at ${new_time} with ${groomer.name}</p>
           <p><strong>Status:</strong> ${created.status}</p>
           <p><strong>Price:</strong> £${Number(existing.total_price).toFixed(2)} — deposit carried over: £${paid.toFixed(2)}</p>
           <p><strong>Booking ID:</strong> ${created.id}</p>`,
        ),
      ]);
      results.forEach((res, n) => {
        if (res.status === "rejected") {
          console.error(`[reschedule_booking] ${["customer email", "sms", "salon email"][n]} failed`, res.reason);
        }
      });

      return json({
        success: true,
        cancelled_booking_id: existing.id,
        new_booking_id: created.id,
        message: "Rescheduled successfully",
      });
    }

    // ─────────────────────────── cancel_booking ───────────────────────────
    if (action === "cancel_booking") {
      const { customer_phone, booking_date, booking_time } = body;
      console.log("[cancel_booking] starting", JSON.stringify(body));

      if (!customer_phone || !booking_date) {
        return json({
          success: false,
          message: "Missing required fields: customer_phone, booking_date",
        }, 400);
      }

      // Phone format candidates
      const raw = String(customer_phone).trim().replace(/[\s\-\(\)]/g, "");
      const phoneCandidates = new Set<string>([raw]);
      const normalized = normalizePhone(raw);
      phoneCandidates.add(normalized);
      if (normalized.startsWith("+44")) {
        phoneCandidates.add("0" + normalized.slice(3));
        phoneCandidates.add(normalized.slice(3));
        phoneCandidates.add(normalized.slice(1));
      }
      if (raw.startsWith("0")) phoneCandidates.add(raw.slice(1));
      const phoneList = Array.from(phoneCandidates).filter(Boolean);

      const timePrefix = booking_time ? String(booking_time).slice(0, 5) : null;
      console.log("[cancel_booking] searching for booking:", JSON.stringify({ phoneList, booking_date, timePrefix }));

      const { data: matches, error: findErr } = await supabase
        .from("bookings")
        .select("id, customer_name, customer_email, customer_phone, dog_name, breed_id, breeds(name), booking_date, booking_time, deposit_paid, total_price, stripe_payment_id, status, services(name)")
        .in("customer_phone", phoneList)
        .eq("booking_date", booking_date)
        .not("status", "in", '("Cancelled","No Show","Refunded")')
        .order("booking_time", { ascending: true });

      console.log("[cancel_booking] lookup result:", JSON.stringify({ matches, findErr }));

      if (findErr) {
        return json({ success: false, message: `Lookup error: ${findErr.message}` }, 500);
      }
      let booking: any = null;
      if (matches && matches.length) {
        if (timePrefix) {
          booking = matches.find((m: any) => String(m.booking_time || "").slice(0, 5) === timePrefix) || null;
        } else {
          booking = matches[0];
        }
      }
      console.log("[cancel_booking] booking found:", JSON.stringify(booking));
      if (!booking) {
        return json({
          success: false,
          message: "No upcoming booking found for that date and time. Please call us on 01708 606655 if you need further help.",
        });
      }

      // Compute hours until appointment in Europe/London
      const nowLondonStr = new Date().toLocaleString("en-US", { timeZone: "Europe/London" });
      const nowLondon = new Date(nowLondonStr);
      const apptTime = (booking.booking_time || "09:00:00").slice(0, 5);
      const apptLondonStr = new Date(`${booking.booking_date}T${apptTime}:00`).toLocaleString("en-US", { timeZone: "Europe/London" });
      const apptDt = new Date(`${booking.booking_date}T${apptTime}:00`);
      const hoursUntil = (apptDt.getTime() - nowLondon.getTime()) / (1000 * 60 * 60);
      const refundEligible = hoursUntil >= 48;
      const reason = refundEligible ? "more than 48 hours notice" : "within 48 hours";
      console.log("[cancel_booking] hoursUntil=", hoursUntil, "refundEligible=", refundEligible);

      // Cancel the booking
      const { error: cancelErr } = await supabase
        .from("bookings")
        .update({ status: "Cancelled" })
        .eq("id", booking.id);
      if (cancelErr) {
        console.error("[cancel_booking] cancel update failed", cancelErr);
        return json({ success: false, message: `Failed to cancel: ${cancelErr.message}` }, 500);
      }

      // Refund if eligible
      const depositPaid = Number(booking.deposit_paid) || 0;
      let depositRefunded = false;
      let refundAmount = 0;
      if (refundEligible && depositPaid > 0 && booking.stripe_payment_id) {
        const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
        if (stripeKey) {
          try {
            const refundRes = await fetch("https://api.stripe.com/v1/refunds", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${stripeKey}`,
                "Content-Type": "application/x-www-form-urlencoded",
              },
              body: new URLSearchParams({
                payment_intent: booking.stripe_payment_id,
              }).toString(),
            });
            const refundJson = await refundRes.json();
            console.log("[cancel_booking] stripe refund result:", JSON.stringify(refundJson));
            if (refundRes.ok && refundJson?.id) {
              depositRefunded = true;
              refundAmount = (refundJson.amount || 0) / 100;
              await supabase
                .from("bookings")
                .update({ deposit_paid: 0, status: "Refunded" })
                .eq("id", booking.id);
            } else {
              console.error("[cancel_booking] stripe refund failed", refundJson);
            }
          } catch (e) {
            console.error("[cancel_booking] stripe refund exception", e);
          }
        } else {
          console.error("[cancel_booking] STRIPE_SECRET_KEY missing");
        }
      }

      // Audit log — phrase note to reflect whether a deposit was actually on file
      let auditNote: string;
      if (depositPaid <= 0) {
        auditNote = "Cancelled via phone call. No deposit was collected so no refund required.";
      } else if (depositRefunded) {
        auditNote = `Cancelled via phone call. Deposit of £${refundAmount.toFixed(2)} refunded — more than 48 hours notice.`;
      } else if (!refundEligible) {
        auditNote = "Cancelled via phone call. Deposit retained — within 48 hours of appointment per cancellation policy.";
      } else {
        auditNote = "Cancelled via phone call. Deposit refund eligible but not yet processed.";
      }
      await supabase.from("booking_audit_log").insert({
        booking_id: booking.id,
        event_type: "cancelled_by_ai",
        performed_by: "AI Receptionist",
        old_date: booking.booking_date,
        old_time: booking.booking_time,
        note: auditNote,
      }).then(({ error }: any) => {
        if (error) console.error("[cancel_booking] audit log failed", error);
      });

      // Email notification
      const serviceName = booking.services?.name || "Grooming";
      const breedName = booking.breeds?.name || "";
      const refundLine = depositRefunded
        ? `Deposit of £${refundAmount.toFixed(2)} has been refunded via Stripe.`
        : refundEligible
          ? (depositPaid > 0 ? "Refund eligible but no Stripe payment found — manual handling needed." : "No deposit was paid.")
          : `Within 48 hours — deposit of £${depositPaid.toFixed(2)} retained per policy.`;

      await sendEmail(
        `📞 Cancellation via AI — ${booking.customer_name} — ${booking.booking_date}`,
        `<h2>Booking cancelled via AI Receptionist</h2>
         <p><strong>Customer:</strong> ${booking.customer_name} (${booking.customer_phone})</p>
         <p><strong>Dog:</strong> ${booking.dog_name || ""} ${breedName ? `(${breedName})` : ""}</p>
         <p><strong>Service:</strong> ${serviceName}</p>
         <p><strong>Date / Time:</strong> ${booking.booking_date} at ${apptTime}</p>
         <p><strong>Hours notice:</strong> ${hoursUntil.toFixed(1)}</p>
         <p><strong>${refundLine}</strong></p>`
      ).catch((e) => console.error("[cancel_booking] email failed", e));

      const message = depositRefunded
        ? `Booking cancelled. Deposit of £${refundAmount.toFixed(2)} will be refunded within 3-5 working days.`
        : depositPaid <= 0
          ? "Booking cancelled. No deposit was collected so no refund is required."
          : refundEligible
            ? "Booking cancelled. No Stripe payment was found for the deposit — our team will handle this manually."
            : "Booking cancelled. As this is within 48 hours of your appointment, the deposit cannot be refunded as per our cancellation policy.";

      console.log("[cancel_booking] returning success");
      return json({
        success: true,
        booking_id: booking.id,
        deposit_refunded: depositRefunded,
        deposit_amount: depositRefunded ? refundAmount : depositPaid,
        message,
      });
    }

    // ─────────────────────────── get_appointments ───────────────────────────
    if (action === "get_appointments") {
      const { customer_phone, email, customer_name } = body;
      console.log("[get_appointments] starting", JSON.stringify(body));
      if (!customer_phone && !email && !customer_name) {
        return json({ found: false, message: "At least one of customer_phone, email, or customer_name is required" }, 400);
      }

      const today = new Date().toISOString().slice(0, 10);
      let appts: any[] = [];
      let apptErr: any = null;

      // 1. Search by phone if provided
      if (customer_phone) {
        const raw = String(customer_phone).trim().replace(/[\s\-\(\)]/g, "");
        const phoneCandidates = new Set<string>([raw]);
        const normalized = normalizePhone(raw);
        phoneCandidates.add(normalized);
        if (normalized.startsWith("+44")) {
          phoneCandidates.add("0" + normalized.slice(3));
          phoneCandidates.add(normalized.slice(3));
          phoneCandidates.add(normalized.slice(1));
        }
        if (raw.startsWith("0")) phoneCandidates.add(raw.slice(1));
        const phoneList = Array.from(phoneCandidates).filter(Boolean);
        const { data, error } = await supabase
          .from("bookings")
          .select("id, booking_date, booking_time, dog_name, deposit_paid, services(name), staff(name)")
          .in("customer_phone", phoneList)
          .gte("booking_date", today)
          .not("status", "in", '("Cancelled","No Show","Refunded")')
          .order("booking_date", { ascending: true })
          .order("booking_time", { ascending: true });
        if (error) apptErr = error;
        else if (data && data.length > 0) appts = data;
      }

      // 2. Search by email if no phone match and email provided
      if (appts.length === 0 && !apptErr && email) {
        const { data, error } = await supabase
          .from("bookings")
          .select("id, booking_date, booking_time, dog_name, deposit_paid, services(name), staff(name)")
          .ilike("customer_email", String(email).trim())
          .gte("booking_date", today)
          .not("status", "in", '("Cancelled","No Show","Refunded")')
          .order("booking_date", { ascending: true })
          .order("booking_time", { ascending: true });
        if (error) apptErr = error;
        else if (data && data.length > 0) appts = data;
      }

      // 3. Search by customer_name ilike if still no match and name provided
      if (appts.length === 0 && !apptErr && customer_name) {
        const { data, error } = await supabase
          .from("bookings")
          .select("id, booking_date, booking_time, dog_name, deposit_paid, services(name), staff(name)")
          .ilike("customer_name", `%${String(customer_name).trim()}%`)
          .gte("booking_date", today)
          .not("status", "in", '("Cancelled","No Show","Refunded")')
          .order("booking_date", { ascending: true })
          .order("booking_time", { ascending: true });
        if (error) apptErr = error;
        else if (data && data.length > 0) appts = data;
      }

      console.log("[get_appointments] result:", JSON.stringify({ count: appts?.length, apptErr }));

      if (apptErr) {
        return json({ found: false, message: `Lookup error: ${apptErr.message}` }, 500);
      }
      if (!appts || appts.length === 0) {
        return json({ found: false, message: "No upcoming appointments found" });
      }

      return json({
        found: true,
        appointments: appts.map((a: any) => ({
          booking_id: a.id,
          date: a.booking_date,
          time: String(a.booking_time || "").slice(0, 5),
          service: a.services?.name || "",
          groomer: a.staff?.name || "",
          dog_name: a.dog_name || "",
          deposit_paid: Number(a.deposit_paid) || 0,
        })),
      });
    }

    // ─────────────────────────── log_running_late ───────────────────────────
    if (action === "log_running_late") {
      const { customer_phone, customer_name, dog_name, appointment_time, minutes_late } = body;
      console.log("[log_running_late] starting", JSON.stringify(body));

      const phoneTrimmed = customer_phone ? String(customer_phone).trim() : "";
      const nameTrimmed = customer_name ? String(customer_name).trim() : "";
      const dogTrimmed = dog_name ? String(dog_name).trim() : "";

      if (!phoneTrimmed && !nameTrimmed) {
        return json({
          success: false,
          message: "Either customer_phone or customer_name is required to find the booking.",
        }, 400);
      }

      const today = londonTodayIso();
      const timePrefix = appointment_time ? String(appointment_time).slice(0, 5) : null;
      console.log("[log_running_late] searching for booking by:", JSON.stringify({ phone: phoneTrimmed, name: nameTrimmed, today, timePrefix }));

      let bookings: any[] | null = null;

      // Try phone first if provided
      if (phoneTrimmed) {
        const raw = phoneTrimmed.replace(/[\s\-\(\)]/g, "");
        const phoneCandidates = new Set<string>([raw]);
        const normalized = normalizePhone(raw);
        phoneCandidates.add(normalized);
        if (normalized.startsWith("+44")) {
          phoneCandidates.add("0" + normalized.slice(3));
          phoneCandidates.add(normalized.slice(3));
          phoneCandidates.add(normalized.slice(1));
        }
        if (raw.startsWith("0")) phoneCandidates.add(raw.slice(1));
        const phoneList = Array.from(phoneCandidates).filter(Boolean);
        console.log("[log_running_late] phone candidates:", JSON.stringify(phoneList));

        const { data, error: lookupErr } = await supabase
          .from("bookings")
          .select("id, customer_name, customer_phone, dog_name, booking_date, booking_time, staff_id, staff(id, name)")
          .in("customer_phone", phoneList)
          .eq("booking_date", today)
          .not("status", "in", '("Cancelled","No Show","Refunded")')
          .order("booking_time", { ascending: true });

        if (lookupErr) {
          console.error("[log_running_late] phone lookup error", lookupErr);
          return json({ success: false, message: `Booking lookup by phone failed: ${lookupErr.message}` }, 500);
        }
        bookings = data || [];
        console.log("[log_running_late] phone lookup returned:", bookings.length);
      }

      // Fallback to name search
      if ((!bookings || bookings.length === 0) && nameTrimmed) {
        console.log("[log_running_late] falling back to name search for:", nameTrimmed);
        const { data, error: nameErr } = await supabase
          .from("bookings")
          .select("id, customer_name, customer_phone, dog_name, booking_date, booking_time, staff_id, staff(id, name)")
          .ilike("customer_name", `%${nameTrimmed}%`)
          .eq("booking_date", today)
          .not("status", "in", '("Cancelled","No Show","Refunded")')
          .order("booking_time", { ascending: true });

        if (nameErr) {
          console.error("[log_running_late] name lookup error", nameErr);
          return json({ success: false, message: `Booking lookup by name failed: ${nameErr.message}` }, 500);
        }
        bookings = data || [];
        console.log("[log_running_late] name lookup returned:", bookings.length);
      }

      let booking: any = null;
      if (bookings && bookings.length) {
        if (timePrefix) {
          booking = bookings.find((b: any) => String(b.booking_time || "").slice(0, 5) === timePrefix) || bookings[0];
        } else {
          booking = bookings[0];
        }
      }
      console.log("[log_running_late] booking found:", JSON.stringify(booking));

      const groomerId: string | null = booking?.staff_id || null;
      const groomerName: string = booking?.staff?.name || "the groomer";
      const resolvedName = nameTrimmed || booking?.customer_name || "A customer";
      const resolvedDog = dogTrimmed || booking?.dog_name || "their dog";
      const resolvedTime = appointment_time || (booking ? String(booking.booking_time || "").slice(0, 5) : "their appointment time");
      const minsLate = parseInt(String(minutes_late ?? "0"), 10) || 0;

      console.log("[log_running_late] creating inbox case", JSON.stringify({ groomerId, groomerName, resolvedName, resolvedDog, resolvedTime, minsLate }));

      const { data: caseRow, error: caseErr } = await supabase
        .from("ai_inbox_cases")
        .insert({
          case_type: "running_late",
          status: groomerId ? "assigned" : "unassigned",
          assigned_to: groomerId,
          assigned_at: groomerId ? new Date().toISOString() : null,
          caller_number: phoneTrimmed || booking?.customer_phone || null,
          caller_name: resolvedName,
          dog_name: resolvedDog,
          appointment_time: resolvedTime,
          minutes_late: minsLate,
          booking_id: booking?.id || null,
          summary: `${resolvedName} called to say they will be ${minsLate} minutes late for ${resolvedDog}'s ${resolvedTime} appointment.`,
        })
        .select("id")
        .single();

      if (caseErr) {
        console.error("[log_running_late] case insert error", caseErr);
        return json({ success: false, message: `Failed to create case: ${caseErr.message}` }, 500);
      }

      if (groomerId) {
        const { error: notifErr } = await supabase
          .from("ai_inbox_notifications")
          .insert({
            staff_id: groomerId,
            case_id: caseRow.id,
            message: `${resolvedName} called to say they will be ${minsLate} minutes late for ${resolvedDog}'s appointment at ${resolvedTime}`,
          });
        if (notifErr) console.error("[log_running_late] notification insert error", notifErr);
      }

      console.log("[log_running_late] done", JSON.stringify({ case_id: caseRow.id, booking_found: !!booking }));
      return json({
        success: true,
        case_id: caseRow.id,
        groomer_name: groomerName,
        booking_found: !!booking,
        message: booking
          ? `Noted — ${groomerName} has been notified that you will be ${minsLate} minutes late.`
          : `Noted — we couldn't find today's booking but the team has been alerted.`,
      });
    }

    // ─────────────────────────── log_callback_request ───────────────────────────
    if (action === "log_callback_request") {
      const { customer_phone, customer_name, reason } = body;
      console.log("[log_callback_request] starting", JSON.stringify({ customer_phone, customer_name, reason }));

      const successResponse = json({
        success: true,
        message: "Callback request logged. Someone will call you back shortly.",
      });

      try {
        const phoneTrimmed = customer_phone ? String(customer_phone).trim() : "";
        const nameTrimmed = customer_name ? String(customer_name).trim() : "";
        const reasonTrimmed = reason ? String(reason).trim() : "";

        let resolvedPhone: string | null = phoneTrimmed
          ? normalizePhone(phoneTrimmed)
          : null;

        // Fallback: look up today's booking by name to find phone
        if (!resolvedPhone && nameTrimmed) {
          const today = londonTodayIso();
          console.log("[log_callback_request] phone missing, searching today's bookings by name:", nameTrimmed);
          const { data: bookings, error: lookupErr } = await supabase
            .from("bookings")
            .select("customer_phone, customer_name")
            .ilike("customer_name", `%${nameTrimmed}%`)
            .eq("booking_date", today)
            .not("status", "in", '("Cancelled","No Show","Refunded")')
            .limit(1);
          if (lookupErr) {
            console.error("[log_callback_request] booking lookup error", lookupErr);
          } else if (bookings && bookings.length > 0 && bookings[0].customer_phone) {
            resolvedPhone = bookings[0].customer_phone;
            console.log("[log_callback_request] resolved phone from booking:", resolvedPhone);
          }
        }

        // Detect cancellation waitlist requests
        const isWaitlist = /cancellation list|cancellation|earlier|waitlist/i.test(reasonTrimmed);
        const caseType = isWaitlist ? "cancellation_waitlist" : "callback_requested";

        let dogNameForCase: string | null = null;
        let appointmentTimeForCase: string | null = null;
        let summary = `Customer called and needs a callback. Reason: ${reasonTrimmed || "(none provided)"}`;

        if (isWaitlist) {
          try {
            const todayIso = londonTodayIso();
            let q = supabase
              .from("bookings")
              .select("booking_date, booking_time, dog_name, dog_breed, service_name, customer_name, customer_phone")
              .gte("booking_date", todayIso)
              .not("status", "in", '("Cancelled","No Show","Refunded")')
              .order("booking_date", { ascending: true })
              .order("booking_time", { ascending: true })
              .limit(1);
            if (resolvedPhone) {
              q = q.eq("customer_phone", resolvedPhone);
            } else if (nameTrimmed) {
              q = q.ilike("customer_name", `%${nameTrimmed}%`);
            }
            const { data: upcoming } = await q;
            const b = upcoming && upcoming[0];
            if (b) {
              dogNameForCase = b.dog_name || null;
              const apptDate = b.booking_date
                ? new Date(b.booking_date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
                : null;
              appointmentTimeForCase = apptDate && b.booking_time
                ? `${apptDate} at ${String(b.booking_time).slice(0, 5)}`
                : (apptDate || b.booking_time || null);
              summary =
                `Wants to be contacted if an earlier slot opens.\n` +
                `Dog: ${b.dog_name || "Unknown"}${b.dog_breed ? ` (${b.dog_breed})` : ""}\n` +
                `Service: ${b.service_name || "Unknown"}\n` +
                `Currently booked: ${appointmentTimeForCase || "Unknown"}\n` +
                `Reason: ${reasonTrimmed || "(none provided)"}`;
            } else {
              summary = `Wants to be contacted if an earlier slot opens. Reason: ${reasonTrimmed || "(none provided)"}`;
            }
          } catch (e) {
            console.error("[log_callback_request] waitlist enrichment failed", e);
          }
        }

        const { error: caseErr } = await supabase
          .from("ai_inbox_cases")
          .insert({
            case_type: caseType,
            status: "unassigned",
            caller_number: resolvedPhone,
            caller_name: nameTrimmed || null,
            dog_name: dogNameForCase,
            appointment_time: appointmentTimeForCase,
            summary,
          });

        if (caseErr) {
          console.error("[log_callback_request] case insert error (suppressed)", caseErr);
        } else {
          console.log("[log_callback_request] case created");
        }
      } catch (e) {
        console.error("[log_callback_request] unexpected error (suppressed)", e);
      }

      return successResponse;
    }

    return json({ error: `Unknown action: ${action}` }, 400);
  } catch (err: any) {
    console.error("[phone-booking] error", err);
    return json({ error: err?.message || "Server error" }, 500);
  }
});