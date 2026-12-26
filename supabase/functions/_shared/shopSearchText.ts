// Decides whether a public shop search is worth keeping, and tidies it.
// Shared by the shop-search-log function and its tests. No personal data is kept.

export const SEARCH_MAX_LENGTH = 60;

export type CleanSearch = { query: string; query_clean: string };

/** Returns the text to store, or null when the text is empty, junk or looks personal. */
export function cleanSearchText(raw: unknown): CleanSearch | null {
  if (typeof raw !== "string") return null;
  // deno-lint-ignore no-control-regex
  const query = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX_LENGTH).trim();
  if (query.length < 3) return null;

  // Looks like an email address, a web link or a phone number: never stored.
  if (/@|:\/\/|www\./i.test(query)) return null;
  if ((query.match(/\d/g) ?? []).length >= 7) return null;

  const query_clean = query
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (query_clean.length < 3) return null;
  if (!/[a-z]/.test(query_clean)) return null;

  const letters = query_clean.replace(/ /g, "");
  if (new Set(letters).size < 2) return null; // "aaaa", "zzzzzz"
  if (/(.)\1{4,}/.test(letters)) return null; // "heeeeeelp", key held down
  if (letters.length >= 6 && !/[aeiouy]/.test(letters)) return null; // "sdfghjkl"

  return { query, query_clean };
}

/** Whole number between 0 and max; anything else becomes 0. */
export const safeCount = (value: unknown, max = 500) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(0, Math.floor(n))) : 0;
};

export const PER_MINUTE_CAP = 60;
export const PER_DAY_CAP = 2000;

/** One overall cap for the whole site, since no visitor identity is stored. */
export const overCap = (lastMinute: number, lastDay: number) => lastMinute >= PER_MINUTE_CAP || lastDay >= PER_DAY_CAP;
