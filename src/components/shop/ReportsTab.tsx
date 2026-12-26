import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { gbp, isLowStock, monthRange, recentMonths } from "@/lib/shop";
import { useShopProducts } from "./shopData";
import { FilterSelect } from "./ShopFilters";

export function ReportsTab() {
  const months = recentMonths(24);
  const [params, setParams] = useSearchParams();
  const month = params.get("month") || months[0].value;
  const { data: products = [] } = useShopProducts();

  const { data: report = [], isLoading, error, refetch } = useQuery({
    queryKey: ["shop", "report", month],
    queryFn: async () => {
      const { from, to } = monthRange(month);
      const { data, error } = await supabase.rpc("shop_sales_report", { _from: from, _to: to });
      if (error) throw error;
      return data.map((r) => ({ ...r, units: Number(r.units), revenue: Number(r.revenue), profit: Number(r.profit) }));
    },
  });

  const byProduct = new Map(report.filter((r) => r.kind === "product").map((r) => [r.key, r]));
  const groomers = report.filter((r) => r.kind === "groomer").sort((a, b) => b.revenue - a.revenue);
  const productRows = products
    .filter((p) => !p.is_archived || byProduct.has(p.id))
    .map((p) => ({ p, r: byProduct.get(p.id) ?? { units: 0, revenue: 0, profit: 0 } }))
    .sort((a, b) => b.r.revenue - a.r.revenue || a.p.short_name.localeCompare(b.p.short_name));
  const total = groomers.reduce((t, r) => ({ units: t.units + r.units, revenue: t.revenue + r.revenue, profit: t.profit + r.profit }), { units: 0, revenue: 0, profit: 0 });

  return (
    <div className="space-y-5">
      <FilterSelect label="Month" value={month} options={months} onChange={(v) => setParams((p) => { const n = new URLSearchParams(p); n.set("month", v); return n; })} />
      {error && <div className="rounded-2xl border bg-card p-6 text-center"><p className="mb-3">We couldn't load the report.</p><Button variant="outline" onClick={() => refetch()}>Try again</Button></div>}
      {!error && <>
        <div className="grid grid-cols-3 gap-3">
          {[["Units sold", String(total.units)], ["Revenue", gbp(total.revenue)], ["Profit", gbp(total.profit)]].map(([label, value]) => (
            <div key={label} className="rounded-2xl border bg-card p-4 shadow-sm"><p className="text-sm text-muted-foreground">{label}</p><p className="font-heading text-2xl" data-testid={`shop-total-${label}`}>{isLoading ? "…" : value}</p></div>
          ))}
        </div>

        <section className="space-y-2">
          <h2 className="font-heading text-xl">By product</h2>
          <div className="rounded-2xl border bg-card overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Product</TableHead><TableHead className="text-right">Units</TableHead><TableHead className="text-right">Revenue</TableHead><TableHead className="text-right">Profit</TableHead><TableHead className="text-right">Stock now</TableHead></TableRow></TableHeader>
              <TableBody>
                {productRows.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No products yet.</TableCell></TableRow>}
                {productRows.map(({ p, r }) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">{p.short_name}{p.is_archived && <Badge variant="secondary" className="ml-2">Archived</Badge>}</TableCell>
                    <TableCell className="text-right">{r.units}</TableCell>
                    <TableCell className="text-right">{gbp(r.revenue)}</TableCell>
                    <TableCell className="text-right">{gbp(r.profit)}</TableCell>
                    <TableCell className={`text-right font-semibold ${p.stock <= 0 ? "text-destructive" : isLowStock(p.stock, p.low_stock_threshold) ? "text-warning" : ""}`}>{p.stock}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="font-heading text-xl">By groomer</h2>
          <div className="rounded-2xl border bg-card overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Groomer</TableHead><TableHead className="text-right">Units</TableHead><TableHead className="text-right">Revenue</TableHead><TableHead className="text-right">Profit</TableHead></TableRow></TableHeader>
              <TableBody>
                {groomers.length === 0 && <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">No sales this month.</TableCell></TableRow>}
                {groomers.map((r) => (
                  <TableRow key={r.key}><TableCell className="font-medium">{r.label}</TableCell><TableCell className="text-right">{r.units}</TableCell><TableCell className="text-right">{gbp(r.revenue)}</TableCell><TableCell className="text-right">{gbp(r.profit)}</TableCell></TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      </>}
    </div>
  );
}
