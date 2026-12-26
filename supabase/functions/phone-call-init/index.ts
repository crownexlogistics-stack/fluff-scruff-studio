// Called by the ElevenLabs phone assistant the moment an inbound call connects.
// Read-only: looks the caller up and returns today's dates and services as
// dynamic variables. It must never fail the call, so every path answers 200.
//
// The phone matching, London-date and service rules below mirror the
// `lookup_customer` and `get_services` actions in ../phone-booking/index.ts
// (a function cannot import another function's folder). Keep them in step.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const TIMEOUT_MS = 1500;
const PROJECT_REF = "pkshffylgauatrcidqqj";
const PUBLISHABLE_KEY = "sb_publishable_gS_f4UeXNG8dp6AhO9bbXA_dEBC7Fhg";

const FALLBACK_SERVICES = [
  "Full Groom",
  "Bath & Brush",
  "Nail Trim & Filing",
  "Ultrasonic Teeth Cleaning",
  "Puppy Special",
];

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const OPEN_DOW = [1, 2, 3, 4, 5, 6]; // Mon-Sat
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const BodySchema = z.object({
  caller_id: z.string().trim().min(1).max(32),
});

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

type Vars = Record<string, string>;

const reply = (vars: Vars) =>
  new Response(
    JSON.stringify({ type: "conversation_initiation_client_data", dynamic_variables: vars }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );

// ── Dates (same rules as phone-booking get_services) ──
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
function humanReadableFromIso(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${DAY_NAMES[dt.getUTCDay()]} ${dt.getUTCDate()} ${MONTH_NAMES[dt.getUTCMonth()]}`;
}
function dateVars(): Vars {
  const today = londonTodayIso();
  const tomorrow = addDaysIso(today, 1);
  // Rolling list of the next 7 open days (Mon-Sat only) starting from tomorrow.
  const open: string[] = [];
  let offset = 1;
  while (open.length < 7 && offset < 30) {
    const iso = addDaysIso(today, offset);
    if (OPEN_DOW.includes(dowFromIso(iso))) open.push(humanReadableFromIso(iso));
    offset++;
  }
  return {
    today_date: today,
    today_human: humanReadableFromIso(today),
    tomorrow_date: tomorrow,
    tomorrow_human: humanReadableFromIso(tomorrow),
    next_open_days: open.join(", "),
  };
}

// ── Phone matching (same rules as phone-booking lookup_customer) ──
function normalizePhone(raw: string): string {
  let p = (raw || "").trim().replace(/[\s\-\(\)]/g, "");
  if (p.startsWith("0")) p = "+44" + p.slice(1);
  else if (!p.startsWith("+")) p = "+44" + p;
  return p;
}
function phoneCandidates(phone: string): string[] {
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
  return Array.from(candidates).filter(Boolean);
}

async function lookupCustomer(callerId: string, signal: AbortSignal): Promise<Vars> {
  const { data, error } = await supabase
    .from("bookings")
    .select("customer_name, customer_phone, dog_name, booking_date, breeds(name)")
    .in("customer_phone", phoneCandidates(callerId))
    .order("booking_date", { ascending: false })
    .abortSignal(signal);
  if (error) throw new Error("lookup failed");
  if (!data || data.length === 0) return { customer_found: "no" };
  // deno-lint-ignore no-explicit-any
  const latest: any = data[0];
  return {
    customer_found: "yes",
    customer_name: String(latest.customer_name ?? ""),
    dog_name: String(latest.dog_name ?? ""),
    breed_name: String(latest.breeds?.name ?? ""),
    last_visit: String(latest.booking_date ?? ""),
    total_visits: String(data.length),
  };
}

async function loadServices(signal: AbortSignal): Promise<string> {
  const { data, error } = await supabase
    .from("services")
    .select("name")
    .eq("is_active", true)
    .order("name")
    .abortSignal(signal);
  if (error) throw new Error("services failed");
  const names = (data ?? [])
    .map((s: { name: unknown }) => s?.name)
    .filter((n): n is string => typeof n === "string" && n.length > 0);
  return (names.length > 0 ? names : FALLBACK_SERVICES).join(", ");
}

// The caller must present this project's public API key, as the phone tools do.
function hasProjectKey(req: Request): boolean {
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const offered = [bearer, (req.headers.get("apikey") ?? "").trim()].filter(Boolean);
  const known = [
    PUBLISHABLE_KEY,
    Deno.env.get("SUPABASE_ANON_KEY"),
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),
  ].filter(Boolean);
  return offered.some((k) => {
    if (known.includes(k)) return true;
    try {
      const part = k.split(".")[1];
      if (!part) return false;
      const claims = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
      return claims?.ref === PROJECT_REF && claims?.role === "anon";
    } catch {
      return false;
    }
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const started = Date.now();
  const vars: Vars = {
    init_done: "no",
    customer_found: "no",
    customer_name: "",
    dog_name: "",
    breed_name: "",
    last_visit: "",
    total_visits: "",
    today_date: "",
    today_human: "",
    tomorrow_date: "",
    tomorrow_human: "",
    next_open_days: "",
    services_list: FALLBACK_SERVICES.join(", "),
  };
  let note = "";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const timedOut = new Promise<"timeout">((resolve) =>
    controller.signal.addEventListener("abort", () => resolve("timeout"), { once: true })
  );

  try {
    Object.assign(vars, dateVars());

    if (!hasProjectKey(req)) {
      note = "no key";
      return reply(vars);
    }

    let callerId = "";
    try {
      const parsed = BodySchema.safeParse(await req.json());
      const cleaned = parsed.success ? parsed.data.caller_id.replace(/[\s\-\(\)]/g, "") : "";
      if (/^\+?\d{7,15}$/.test(cleaned)) callerId = cleaned;
    } catch {
      // empty or invalid body
    }

    const customerTask = callerId
      ? lookupCustomer(callerId, controller.signal).then((v) => {
        Object.assign(vars, v);
        return true;
      })
      : Promise.resolve(false);
    const servicesTask = loadServices(controller.signal)
      .then((list) => {
        vars.services_list = list;
      })
      .catch(() => {
        note = note || "services fallback";
      });

    const outcome = await Promise.race([
      Promise.all([customerTask.catch(() => false), servicesTask]),
      timedOut,
    ]);

    if (outcome === "timeout") {
      note = "timeout";
    } else if (outcome[0] === true) {
      vars.init_done = "yes";
    } else {
      note = callerId ? "lookup error" : "no caller_id";
    }
  } catch {
    note = "error";
  } finally {
    clearTimeout(timer);
    console.log(
      `[phone-call-init] init=${vars.init_done} found=${vars.customer_found} ${Date.now() - started}ms${note ? ` (${note})` : ""}`,
    );
  }
  return reply(vars);
});
