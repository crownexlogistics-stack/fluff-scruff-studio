// Customer shop search. Runs in the browser over the products already loaded,
// so results appear while typing. Forgives capitals, plurals and small typos.

export type SearchableProduct = {
  short_name: string;
  name: string;
  description: string;
  keywords: string;
  department: string | null;
  in_stock: boolean;
};

const STOP_WORDS = new Set(["a", "an", "the", "for", "and", "of", "to", "my", "with", "in", "on", "some", "is"]);

/** Lower case, accents and punctuation removed, single spaces. */
export function normaliseText(text: string): string {
  return (text ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** "combs" -> "comb", "brushes" -> "brush", "puppies" -> "puppy". */
export function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(s|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

const words = (text: string) => normaliseText(text).split(" ").filter(Boolean).map(stem);

export function queryWords(query: string): string[] {
  const all = words(query);
  const useful = all.filter((w) => !STOP_WORDS.has(w));
  return useful.length ? useful : all;
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/** How well a typed word matches one word of a product: 1 exact, 0 not at all. */
function wordScore(typed: string, word: string): number {
  if (typed === word) return 1;
  // One letter is a deliberate prefix search; longer prefixes outrank typos and substrings.
  if (word.startsWith(typed)) return 0.9;
  if (typed.length >= 4) {
    const allowed = typed.length >= 8 ? 2 : 1;
    if (editDistance(typed, word) <= allowed) return 0.7;
    // still typing, with a slip: "dimat" for "dematting"
    if (word.length > typed.length && editDistance(typed, word.slice(0, typed.length)) <= 1) return 0.6;
  }
  if (typed.length >= 3 && word.includes(typed)) return 0.5;
  return 0;
}

const FIELDS: { key: keyof SearchableProduct; weight: number }[] = [
  { key: "short_name", weight: 5 },
  { key: "name", weight: 4 },
  { key: "keywords", weight: 3 },
  { key: "department", weight: 2 },
  { key: "description", weight: 1 },
];

const SINGLE_LETTER_FIELDS = FIELDS.filter(({ key }) => key !== "description");

function scoreProduct(product: SearchableProduct, typed: string[]) {
  let score = 0;
  let matched = 0;
  for (const t of typed) {
    let best = 0;
    // A single letter searches names, departments and keywords, not descriptions.
    const fields = t.length === 1 ? SINGLE_LETTER_FIELDS : FIELDS;
    for (const { key, weight } of fields) {
      for (const w of words(String(product[key] ?? ""))) best = Math.max(best, wordScore(t, w) * weight);
    }
    if (best > 0) matched += 1;
    score += best;
  }
  return { score, matched };
}

const byRank = <T extends SearchableProduct>(a: { p: T; score: number }, b: { p: T; score: number }) =>
  b.score - a.score || Number(b.p.in_stock) - Number(a.p.in_stock) || a.p.short_name.localeCompare(b.p.short_name);

/** Products matching the search, best first. An empty search returns everything unchanged. */
export function searchProducts<T extends SearchableProduct>(products: T[], query: string): T[] {
  const typed = queryWords(query);
  if (!typed.length) return products;
  const needed = Math.ceil(typed.length * 0.6);
  return products
    .map((p) => ({ p, ...scoreProduct(p, typed) }))
    .filter((r) => r.matched >= needed)
    .sort(byRank)
    .map((r) => r.p);
}

/** For a search with no match: the nearest products, or what is in stock. Never empty while the shop has products. */
export function closestProducts<T extends SearchableProduct>(products: T[], query: string, limit = 4): T[] {
  const typed = queryWords(query);
  const near = products
    .map((p) => ({ p, ...scoreProduct(p, typed) }))
    .filter((r) => r.matched > 0)
    .sort(byRank)
    .map((r) => r.p);
  if (near.length) return near.slice(0, limit);
  const inStock = products.filter((p) => p.in_stock);
  return (inStock.length ? inStock : products).slice(0, limit);
}

/** Address-bar friendly name for a product, e.g. "Dematting Rake" -> "dematting-rake". */
export const productSlug = (shortName: string) => normaliseText(shortName).replace(/ /g, "-");
