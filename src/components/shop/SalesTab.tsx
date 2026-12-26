import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NumericInput } from "@/components/ui/numeric-input";
import { toast } from "sonner";
import { gbp, londonDate, monthRange, recentMonths, saleTotals } from "@/lib/shop";
import { shopError, useRefreshShop, useShopProducts } from "./shopData";
import { FilterSelect } from "./ShopFilters";

type Sale = {
  id: string; product_id: string; quantity: number; original_quantity: number; unit_price: number; unit_cost: number;
  sold_by_staff_id: string | null; sold_by_name: string; sold_at: string; voided_at: string | null;
  corrected_by_name: string | null; correction_note: string | null;
};
const shift = (day: string, days: number) => { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString(); };

export function SalesTab() {
  const months = recentMonths(24);
  const [params, setParams] = useSearchParams();
  const month = params.get("month") || months[0].value;
  const product = params.get("product") ?? "";
  const groomer = params.get("groomer") ?? "";
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); v ? n.set(k, v) : n.delete(k); return n; });
  const { data: products = [] } = useShopProducts();
  const [correcting, setCorrecting] = useState<Sale | null>(null);

  const { data: monthSales = [], isLoading, error, refetch } = useQuery({
    queryKey: ["shop", "sales", month],
    queryFn: async () => {
      const { from, to } = monthRange(month);
      // A day's margin either side, then keep the sales whose salon-time date falls in the month.
      const { data, error } = await supabase.from("shop_sales")
        .select("id,product_id,quantity,original_quantity,unit_price,unit_cost,sold_by_staff_id,sold_by_name,sold_at,voided_at,corrected_by_name,correction_note")
        .gte("sold_at", shift(from, -1)).lt("sold_at", shift(to, 2)).order("sold_at", { ascending: false }).order("id").limit(1000);
      if (error) throw error;
      return (data as Sale[]).filter((s) => { const d = londonDate(s.sold_at); return d >= from && d <= to; });
    },
  });

  const sellerKey = (s: Sale) => s.sold_by_staff_id ?? s.sold_by_name;
  const sellers = Array.from(new Map(monthSales.map((s) => [sellerKey(s), s.sold_by_name])).entries()).map(([value, label]) => ({ value, label }));
  const rows = monthSales.filter((s) => (!product || s.product_id === product) && (!groomer || sellerKey(s) === groomer));
  const totals = saleTotals(rows);
  const name = (id: string) => products.find((p) => p.id === id)?.short_name ?? "Product";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <FilterSelect label="Month" value={month} onChange={(v) => set("month", v)} options={months} />
        <FilterSelect label="Product" value={product} onChange={(v) => set("product", v)} allLabel="All products" options={products.map((p) => ({ value: p.id, label: p.short_name }))} />
        <FilterSelect label="Groomer" value={groomer} onChange={(v) => set("groomer", v)} allLabel="All groomers" options={sellers} />
      </div>
      {error && <div className="rounded-2xl border bg-card p-6 text-center"><p className="mb-3">We couldn't load the sales.</p><Button variant="outline" onClick={() => refetch()}>Try again</Button></div>}
      {!error && (
        <div className="rounded-2xl border bg-card overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Product</TableHead><TableHead className="text-right">Qty</TableHead><TableHead className="text-right">Price</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Sold by</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground">Loading…</TableCell></TableRow>}
              {!isLoading && rows.length === 0 && <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">No sales for this selection.</TableCell></TableRow>}
              {rows.map((s) => (
                <TableRow key={s.id} className={s.voided_at ? "text-muted-foreground" : ""}>
                  <TableCell className="whitespace-nowrap">{new Date(s.sold_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}</TableCell>
                  <TableCell className="font-medium">{name(s.product_id)}</TableCell>
                  <TableCell className="text-right">{s.voided_at ? <s>{s.original_quantity}</s> : s.quantity}</TableCell>
                  <TableCell className="text-right">{gbp(s.unit_price)}</TableCell>
                  <TableCell className="text-right font-semibold">{gbp(s.voided_at ? 0 : s.quantity * s.unit_price)}</TableCell>
                  <TableCell>{s.sold_by_name}</TableCell>
                  <TableCell>
                    {s.voided_at ? <Badge variant="destructive">Undone</Badge> : s.correction_note ? <Badge variant="outline">Corrected (was {s.original_quantity})</Badge> : <Badge variant="secondary">Sold</Badge>}
                    {s.correction_note && <p className="mt-1 max-w-[16rem] text-xs text-muted-foreground">{s.correction_note}{s.corrected_by_name ? ` · ${s.corrected_by_name}` : ""}</p>}
                  </TableCell>
                  <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => setCorrecting(s)}>Correct</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
            {rows.length > 0 && (
              <TableFooter><TableRow><TableCell colSpan={2}>Total</TableCell><TableCell className="text-right">{totals.units}</TableCell><TableCell /><TableCell className="text-right">{gbp(totals.revenue)}</TableCell><TableCell colSpan={3}>Profit {gbp(totals.profit)}</TableCell></TableRow></TableFooter>
            )}
          </Table>
        </div>
      )}
      {correcting && <CorrectDialog sale={correcting} productName={name(correcting.product_id)} onClose={() => setCorrecting(null)} />}
    </div>
  );
}

function CorrectDialog({ sale, productName, onClose }: { sale: Sale; productName: string; onClose: () => void }) {
  const refresh = useRefreshShop();
  const current = sale.voided_at ? 0 : sale.quantity;
  const [qty, setQty] = useState(0);
  const [note, setNote] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("shop_correct_sale", { _sale: sale.id, _new_quantity: qty, _note: note });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(qty === 0 ? "Sale undone. The stock is back on the shelf." : "Sale corrected"); refresh(); onClose(); },
    onError: (e) => { toast.error(shopError(e)); refresh(); },
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Correct sale: {productName}</DialogTitle>
          <DialogDescription>Recorded as {sale.original_quantity} by {sale.sold_by_name}{current !== sale.original_quantity ? `, now ${current}` : ""}. Set the quantity to 0 to undo the sale.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="space-y-1.5"><Label htmlFor="shop-correct-qty">Correct quantity</Label><NumericInput id="shop-correct-qty" allowDecimals={false} value={qty} onValueChange={setQty} /></div>
          <div className="space-y-1.5"><Label htmlFor="shop-correct-note">Why is this being corrected?</Label><Textarea id="shop-correct-note" required maxLength={300} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tapped the wrong product" /></div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant={qty === 0 ? "destructive" : "default"} disabled={save.isPending || !note.trim() || qty === current}>{save.isPending ? "Saving…" : qty === 0 ? "Undo sale" : "Save correction"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
