// Pure helpers for the Scruff chat helper. No Deno or network imports here so
// the rules can be unit-tested from src/.

export const MAX_MESSAGE_CHARS = 1000;
export const MAX_HISTORY_MESSAGES = 20;
export const SHOP_URL = "https://fluffandscruff.co.uk/salon-shop";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Today's date in the salon's time zone (UK), as YYYY-MM-DD. */
export function ukToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(iso: string): number {
  return new Date(iso + "T00:00:00Z").getUTCDay();
}

/** "Tuesday 5 January 2027" */
export function formatDate(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "08:00" → "8am", "13:30" → "1:30pm" */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map((n) => parseInt(n, 10));
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hour}:${String(m).padStart(2, "0")}${suffix}` : `${hour}${suffix}`;
}

export function capText(value: unknown, max = MAX_MESSAGE_CHARS): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

/** Only the last 20 messages from the browser, each cut to 1000 characters. */
export function capConversation(value: unknown): Array<{ role: "user" | "assistant"; content: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .filter((m) => m && typeof m === "object" && typeof (m as any).content === "string")
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m: any) => ({ role: m.role === "assistant" ? ("assistant" as const) : ("user" as const), content: capText(m.content) }));
}

function isoFromParts(year: number, monthIndex: number, day: number): string | null {
  const d = new Date(Date.UTC(year, monthIndex, day));
  if (d.getUTCMonth() !== monthIndex || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

/** A day and month with no year means the next time that date comes round. */
function nextOccurrence(monthIndex: number, day: number, today: string, year?: number): string | null {
  if (year) return isoFromParts(year, monthIndex, day);
  const thisYear = parseInt(today.slice(0, 4), 10);
  const iso = isoFromParts(thisYear, monthIndex, day);
  if (iso && iso >= today) return iso;
  return isoFromParts(thisYear + 1, monthIndex, day);
}

const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const monthIndexOf = (word: string) => MONTHS.findIndex((m) => m.toLowerCase().startsWith(word.slice(0, 3).toLowerCase()));

/**
 * The dates a customer is asking about, worked out from UK "today".
 * An explicit date ("Tuesday 12 January") wins over a weekday name.
 * Returns [] when no day is mentioned.
 */
export function requestedDates(text: string, today: string): string[] {
  const lower = text.toLowerCase();

  const dayMonth = lower.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?${MONTH_RE}\\b(?:\\s+(20\\d{2}))?`));
  if (dayMonth) {
    const iso = nextOccurrence(monthIndexOf(dayMonth[2]), parseInt(dayMonth[1], 10), today, dayMonth[3] ? parseInt(dayMonth[3], 10) : undefined);
    if (iso) return [iso];
  }
  const monthDay = lower.match(new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(20\\d{2}))?`));
  if (monthDay) {
    const iso = nextOccurrence(monthIndexOf(monthDay[1]), parseInt(monthDay[2], 10), today, monthDay[3] ? parseInt(monthDay[3], 10) : undefined);
    if (iso) return [iso];
  }
  const numeric = lower.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/);
  if (numeric) {
    const iso = nextOccurrence(parseInt(numeric[2], 10) - 1, parseInt(numeric[1], 10), today, numeric[3] ? parseInt(numeric[3], 10) : undefined);
    if (iso) return [iso];
  }

  if (/\btomorrow\b/.test(lower)) return [addDays(today, 1)];
  if (/\btoday\b/.test(lower)) return [today];

  const weekday = lower.match(/\b(next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (weekday) {
    const target = WEEKDAYS.findIndex((w) => w.toLowerCase() === weekday[2]);
    let ahead = (target - weekdayOf(today) + 7) % 7;
    if (ahead === 0 && weekday[1]) ahead = 7; // "next Tuesday" said on a Tuesday
    return [addDays(today, ahead)];
  }

  const mondayOfThisWeek = addDays(today, -((weekdayOf(today) + 6) % 7));
  if (/\bnext week\b/.test(lower)) return [0, 1, 2, 3, 4, 5].map((i) => addDays(mondayOfThisWeek, 7 + i));
  if (/\bthis week\b/.test(lower)) {
    return [0, 1, 2, 3, 4, 5].map((i) => addDays(mondayOfThisWeek, i)).filter((d) => d >= today);
  }
  return [];
}

export type ChatService = "Full Groom" | "Bath & Brush" | "Puppy Special" | "Nail Trim & Filing" | "Ultrasonic Teeth Cleaning" | "Ear cleaning";

/** Which salon service the conversation is about; a groom is assumed when nothing else is named. */
export function detectService(text: string): ChatService {
  const t = text.toLowerCase();
  if (/full groom/.test(t)) return "Full Groom";
  if (/nail|claw/.test(t)) return "Nail Trim & Filing";
  if (/teeth|dental|ultrasonic|breath/.test(t)) return "Ultrasonic Teeth Cleaning";
  if (/ear clean/.test(t)) return "Ear cleaning";
  if (/puppy|first.?groom/.test(t)) return "Puppy Special";
  if (/bath|wash|blow.?dry/.test(t)) return "Bath & Brush";
  return "Full Groom";
}

/** Same rule as the online booking: a fixed service uses its own length, otherwise the breed's, and a Bath & Brush never needs more than an hour. */
export function appointmentMinutes(service: ChatService, serviceMinutes: number | null | undefined, breedMinutes: number | null | undefined): number {
  if (serviceMinutes) return serviceMinutes;
  const byBreed = breedMinutes || 60;
  return service === "Bath & Brush" ? Math.min(byBreed, 60) : byBreed;
}

export type Closure = { from: string | null; to: string; reopens: string | null };

/**
 * Closures from a run of consecutive days (first day = today), each marked as
 * a working day or not. A normal Sunday on its own is not a closure. A closure
 * already running today has from = null, because its start is in the past.
 */
export function closuresFrom(days: Array<{ date: string; working: boolean }>): Closure[] {
  const out: Closure[] = [];
  let i = 0;
  while (i < days.length) {
    if (days[i].working) { i++; continue; }
    let j = i;
    while (j < days.length && !days[j].working) j++;
    const run = days.slice(i, j);
    const closedWeekdays = run.filter((d) => weekdayOf(d.date) !== 0);
    if (closedWeekdays.length > 0) {
      out.push({
        from: i === 0 ? null : closedWeekdays[0].date,
        to: closedWeekdays[closedWeekdays.length - 1].date,
        reopens: j < days.length ? days[j].date : null,
      });
    }
    i = j;
  }
  return out;
}

export function closureText(closures: Closure[], today: string): string {
  if (!closures.length) return "No closures in the coming weeks beyond the normal closed Sunday.";
  return closures.map((c) => {
    const reopen = c.reopens ? `reopens on ${formatDate(c.reopens)}` : "has no reopening date set yet";
    if (!c.from) return `- The salon is CLOSED right now (today is ${formatDate(today)}) and ${reopen}. Every date before that is closed.`;
    if (c.from === c.to) return `- Closed on ${formatDate(c.from)}; ${reopen}.`;
    return `- Closed from ${formatDate(c.from)} to ${formatDate(c.to)} inclusive; ${reopen}.`;
  }).join("\n");
}

export type ShopLine = { short_name: string; department: string | null; price: number; in_stock: boolean; description: string };

/** The shop list as the chat helper sees it: no cost, no stock counts. */
export function shopText(products: ShopLine[]): string {
  if (!products.length) return "No products are listed on the shop page at the moment.";
  return products.map((p) => {
    const dept = p.department ? ` (${p.department})` : "";
    const stock = p.in_stock ? "IN STOCK" : "NOT IN STOCK YET";
    const desc = p.description ? ` — ${capText(p.description, 300)}` : "";
    return `- ${p.short_name}${dept}: £${p.price.toFixed(2)} — ${stock}${desc}`;
  }).join("\n");
}
