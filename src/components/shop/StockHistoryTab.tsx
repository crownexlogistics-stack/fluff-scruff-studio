import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { reasonLabel } from "@/lib/shop";
import { useShopProducts } from "./shopData";
import { FilterSelect } from "./ShopFilters";

export function StockHistoryTab() {
  const [params, setParams] = useSearchParams();
  const product = params.get("product") ?? "";
  const { data: products = [] } = useShopProducts();
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); v ? n.set(k, v) : n.delete(k); return n; });

  const { data: rows = [], isLoading, error, refetch } = useQuery({
    queryKey: ["shop", "history", product],
    queryFn: async () => {
      let r = supabase.from("shop_restocks").select("id,product_id,quantity,restock_date,note,created_by_name,created_at").order("created_at", { ascending: false }).order("id").limit(300);
      let a = supabase.from("shop_stock_adjustments").select("id,product_id,quantity_change,reason,note,created_by_name,created_at").order("created_at", { ascending: false }).order("id").limit(300);
      if (product) { r = r.eq("product_id", product); a = a.eq("product_id", product); }
      const [rs, as] = await Promise.all([r, a]);
      if (rs.error || as.error) throw rs.error || as.error;
      return [
        ...rs.data.map((x) => ({ id: x.id, product_id: x.product_id, at: x.created_at, change: x.quantity, type: "Delivery", detail: [`Delivered ${new Date(x.restock_date + "T12:00:00").toLocaleDateString("en-GB")}`, x.note].filter(Boolean).join(" · "), by: x.created_by_name })),
        ...as.data.map((x) => ({ id: x.id, product_id: x.product_id, at: x.created_at, change: x.quantity_change, type: "Adjustment", detail: [reasonLabel(x.reason), x.note].filter(Boolean).join(" · "), by: x.created_by_name })),
      ].sort((x, y) => y.at.localeCompare(x.at));
    },
  });
  const name = (id: string) => products.find((p) => p.id === id)?.short_name ?? "Product";

  return (
    <div className="space-y-4">
      <FilterSelect label="Product" value={product} onChange={(v) => set("product", v)} allLabel="All products" options={products.map((p) => ({ value: p.id, label: p.short_name }))} />
      {error && <div className="rounded-2xl border bg-card p-6 text-center"><p className="mb-3">We couldn't load the stock history.</p><Button variant="outline" onClick={() => refetch()}>Try again</Button></div>}
      {!error && (
        <div className="rounded-2xl border bg-card overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Product</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Change</TableHead><TableHead>Details</TableHead><TableHead>By</TableHead></TableRow></TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">Loading…</TableCell></TableRow>}
              {!isLoading && rows.length === 0 && <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">No deliveries or adjustments yet.</TableCell></TableRow>}
              {rows.map((r) => (
                <TableRow key={r.type + r.id}>
                  <TableCell className="whitespace-nowrap">{new Date(r.at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}</TableCell>
                  <TableCell className="font-medium">{name(r.product_id)}</TableCell>
                  <TableCell><Badge variant={r.type === "Delivery" ? "secondary" : "outline"}>{r.type}</Badge></TableCell>
                  <TableCell className={`text-right font-semibold ${r.change > 0 ? "text-success" : "text-destructive"}`}>{r.change > 0 ? `+${r.change}` : r.change}</TableCell>
                  <TableCell>{r.detail}</TableCell>
                  <TableCell>{r.by}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
