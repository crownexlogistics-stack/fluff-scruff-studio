import { useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { londonDate } from "@/lib/shop";
import { FilterSelect } from "./ShopFilters";
import { useSearchReport, type SearchReportRow } from "./searchLogData";

const RANGES = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "custom", label: "Custom dates" },
];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const shift = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const dayLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Every day between two dates, so quiet days show as empty bars rather than gaps. */
function fillDays(from: string, to: string, rows: SearchReportRow[]) {
  const found = new Map(rows.map((r) => [r.label, r]));
  const days: { date: string; label: string; searches: number; opened: number }[] = [];
  for (let d = from; d <= to && days.length < 400; d = shift(d, 1)) {
    days.push({ date: d, label: dayLabel(d), searches: found.get(d)?.searches ?? 0, opened: found.get(d)?.opened ?? 0 });
  }
  return days;
}

function SearchList({ title, hint, rows, empty, showOpened }: { title: string; hint: string; rows: SearchReportRow[]; empty: string; showOpened?: boolean }) {
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm" data-testid={`shop-searches-${title}`}>
      <h2 className="font-heading text-xl leading-tight">{title}</h2>
      <p className="mb-3 text-sm text-muted-foreground">{hint}</p>
      {rows.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ol className="divide-y">
          {rows.map((r, i) => (
            <li key={r.label} className="flex items-center gap-3 py-2">
              <span className="w-5 shrink-0 text-right text-xs text-muted-foreground">{i + 1}</span>
              <span className="min-w-0 flex-1 break-words font-medium">{r.label}</span>
              {showOpened && r.opened > 0 && <span className="shrink-0 text-xs text-muted-foreground">{r.opened} opened</span>}
              <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-sm font-bold">{r.searches}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** What visitors typed into the public shop search. Anonymous; managers and directors only. */
export function CustomerSearchesTab() {
  const [params, setParams] = useSearchParams();
  const today = londonDate(new Date());
  const range = RANGES.some((r) => r.value === params.get("range")) ? params.get("range")! : "week";
  const set = (key: string, value: string) => setParams((p) => { const n = new URLSearchParams(p); n.set(key, value); return n; });

  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  let from = shift(today, -weekday);
  let to = today;
  if (range === "month") from = `${today.slice(0, 7)}-01`;
  if (range === "custom") {
    from = ISO_DATE.test(params.get("from") ?? "") ? params.get("from")! : shift(today, -29);
    to = ISO_DATE.test(params.get("to") ?? "") ? params.get("to")! : today;
  }
  const validDates = from <= to;

  const { data, isLoading, error, refetch } = useSearchReport(from, to);
  const days = data ? fillDays(from, to, data.days) : [];
  const openedShare = data && data.total > 0 ? Math.round((data.opened / data.total) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <FilterSelect label="Dates" value={range} options={RANGES} onChange={(v) => set("range", v)} />
        {range === "custom" && (
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="searches-from">From</Label><Input id="searches-from" type="date" value={from} max={today} onChange={(e) => e.target.value && set("from", e.target.value)} /></div>
            <div><Label htmlFor="searches-to">To</Label><Input id="searches-to" type="date" value={to} max={today} onChange={(e) => e.target.value && set("to", e.target.value)} /></div>
          </div>
        )}
      </div>
      <p className="text-sm text-muted-foreground">What visitors typed into the search box on the website shop. Anonymous: no names, accounts or devices are recorded.</p>

      {!validDates && <div className="rounded-2xl border bg-card p-6 text-center">The "From" date must be before the "To" date.</div>}
      {validDates && error && <div className="rounded-2xl border bg-card p-6 text-center"><p className="mb-3">We couldn't load the customer searches.</p><Button variant="outline" onClick={() => refetch()}>Try again</Button></div>}
      {validDates && !error && <>
        <div className="grid grid-cols-3 gap-3">
          {[["Searches", String(data?.total ?? 0)], ["Opened a product", `${openedShare}%`], ["No match", String(data?.zeroTotal ?? 0)]].map(([label, value]) => (
            <div key={label} className="rounded-2xl border bg-card p-4 shadow-sm"><p className="text-sm text-muted-foreground">{label}</p><p className="font-heading text-2xl" data-testid={`shop-searches-total-${label}`}>{isLoading ? "…" : value}</p></div>
          ))}
        </div>

        <section className="rounded-2xl border bg-card p-4 shadow-sm">
          <h2 className="mb-3 font-heading text-xl">Searches per day</h2>
          {data && data.total === 0
            ? <p className="py-8 text-center text-sm text-muted-foreground">No searches in these dates yet.</p>
            : (
              <div className="h-52 w-full" data-testid="shop-searches-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={days} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip cursor={{ fill: "hsl(var(--muted))" }} contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }} />
                    <Bar isAnimationActive={false} dataKey="searches" name="Searches" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
                    <Bar isAnimationActive={false} dataKey="opened" name="Opened a product" fill="hsl(var(--success))" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
        </section>

        <div className="grid gap-4 lg:grid-cols-3">
          <SearchList title="No match" hint="What customers want that we do not stock." rows={data?.zero ?? []} empty="Every search found something." />
          <SearchList title="Top searches" hint="The most searched words." rows={data?.top ?? []} empty="No searches yet." showOpened />
          <SearchList title="Matched, but out of stock" hint="We sell it, but had none on the shelf." rows={data?.outOfStock ?? []} empty="Nothing searched was out of stock." showOpened />
        </div>
      </>}
    </div>
  );
}
