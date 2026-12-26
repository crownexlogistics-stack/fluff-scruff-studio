import { useState } from "react";
import { ChevronDown, ChevronUp, ReceiptText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { gbp } from "@/lib/shop";
import { shopError } from "./shopData";
import { useGroomerRecentSales } from "./groomerShopData";

const saleDate = (value: string) => new Date(value).toLocaleString("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/London",
});

export function GroomerRecentSales() {
  const [open, setOpen] = useState(false);
  const { data: sales = [], isLoading, error, refetch } = useGroomerRecentSales(open);

  return (
    <div className="border-t border-border/70 pt-4">
      <Button
        type="button"
        variant="link"
        className="h-auto px-0 text-sm font-bold"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <ReceiptText className="h-4 w-4" />
        My recent sales
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </Button>
      {open && (
        <section aria-label="My recent sales" className="mt-3 rounded-2xl border bg-card p-4 shadow-sm">
          {isLoading && <p className="py-4 text-center text-sm text-muted-foreground">Loading your sales…</p>}
          {error && (
            <div className="space-y-3 text-center">
              <p className="text-sm text-muted-foreground">{shopError(error)}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => refetch()}>Try again</Button>
            </div>
          )}
          {!isLoading && !error && sales.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">Your recent sales will appear here.</p>
          )}
          {!isLoading && !error && sales.length > 0 && (
            <ul className="divide-y divide-border/70">
              {sales.map((sale) => (
                <li key={sale.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{sale.product_name}</p>
                    <p className="text-xs text-muted-foreground">{saleDate(sale.sold_at)} · Qty {sale.quantity}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {sale.voided_at && <Badge variant="outline">Undone</Badge>}
                    <span className="font-bold">{gbp(sale.quantity * sale.unit_price)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
