import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { WebsiteSwitch } from "./WebsiteSwitch";
import { Archive, ArchiveRestore, PackagePlus, PawPrint, Pencil, Plus, ShoppingBag, SlidersHorizontal } from "lucide-react";
import { gbp, isLowStock } from "@/lib/shop";
import { ShopProduct, shopError, useRefreshShop, useShopProducts } from "./shopData";
import { ProductDialog, SaleDialog, StockDialog } from "./ProductDialogs";

type Open = { kind: "new" } | { kind: "edit" | "add" | "adjust" | "sale"; product: ShopProduct } | null;

export function ProductsTab() {
  const { data: products = [], isLoading, error, refetch } = useShopProducts();
  const refresh = useRefreshShop();
  const [showArchived, setShowArchived] = useState(false);
  const [open, setOpen] = useState<Open>(null);

  const archive = useMutation({
    mutationFn: async (p: ShopProduct) => {
      const { error } = await supabase.from("shop_products").update({ is_archived: !p.is_archived }).eq("id", p.id);
      if (error) throw error;
      return p;
    },
    onSuccess: (p) => { toast.success(p.is_archived ? `${p.short_name} is back in the shop` : `${p.short_name} archived`); refresh(); },
    onError: (e) => toast.error(shopError(e)),
  });

  const shown = products.filter((p) => showArchived || !p.is_archived);
  const archivedCount = products.filter((p) => p.is_archived).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button onClick={() => setOpen({ kind: "new" })}><Plus className="mr-2 h-4 w-4" />Add product</Button>
        {archivedCount > 0 && (
          <div className="flex items-center gap-2"><Switch id="shop-archived" checked={showArchived} onCheckedChange={setShowArchived} /><Label htmlFor="shop-archived">Show archived ({archivedCount})</Label></div>
        )}
      </div>

      {isLoading && <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>}
      {error && <div className="rounded-2xl border bg-card p-6 text-center"><p className="mb-3">We couldn't load the shop products.</p><Button variant="outline" onClick={() => refetch()}>Try again</Button></div>}
      {!isLoading && !error && shown.length === 0 && (
        <div className="rounded-2xl border bg-card p-10 text-center">
          <ShoppingBag className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <p className="font-heading text-xl">No products yet</p>
          <p className="text-muted-foreground">Add your first product to start tracking stock and sales.</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {shown.map((p) => (
          <article key={p.id} data-testid={`shop-product-${p.short_name}`} className={`min-w-0 rounded-2xl border bg-card p-4 shadow-sm ${p.is_archived ? "opacity-70" : ""}`}>
            <div className="flex gap-4">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-muted flex items-center justify-center">
                {p.photo_url ? <img src={p.photo_url} alt={p.name} loading="lazy" className="h-full w-full object-cover" /> : <PawPrint className="h-7 w-7 text-muted-foreground" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-heading text-lg leading-tight">{p.short_name}</h3>
                  {p.is_archived && <Badge variant="secondary">Archived</Badge>}
                  {!p.is_archived && p.stock <= 0 && <Badge variant="destructive">Out of stock</Badge>}
                  {!p.is_archived && p.stock > 0 && isLowStock(p.stock, p.low_stock_threshold) && <Badge className="bg-warning text-warning-foreground hover:bg-warning">Low stock</Badge>}
                </div>
                <p className="truncate text-sm text-muted-foreground">{p.name}</p>
                <dl className="mt-2 grid grid-cols-4 gap-2 text-sm">
                  <div><dt className="text-muted-foreground">Price</dt><dd className="font-semibold">{gbp(p.shelf_price)}</dd></div>
                  <div><dt className="text-muted-foreground">Cost</dt><dd className="font-semibold">{gbp(p.cost_price)}</dd></div>
                  <div><dt className="text-muted-foreground">Profit</dt><dd className="font-semibold text-success">{gbp(p.shelf_price - p.cost_price)}</dd></div>
                  <div><dt className="text-muted-foreground">Stock</dt><dd className="font-semibold" data-testid="shop-stock">{p.stock}</dd></div>
                </dl>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {!p.is_archived && <>
                <Button size="sm" variant="outline" onClick={() => setOpen({ kind: "add", product: p })}><PackagePlus className="mr-1.5 h-4 w-4" />Add stock</Button>
                <Button size="sm" variant="outline" onClick={() => setOpen({ kind: "adjust", product: p })}><SlidersHorizontal className="mr-1.5 h-4 w-4" />Adjust stock</Button>
                <Button size="sm" variant="outline" disabled={p.stock < 1} onClick={() => setOpen({ kind: "sale", product: p })}><ShoppingBag className="mr-1.5 h-4 w-4" />Record a sale</Button>
                <Button size="sm" variant="ghost" onClick={() => setOpen({ kind: "edit", product: p })}><Pencil className="mr-1.5 h-4 w-4" />Edit</Button>
              </>}
              <WebsiteSwitch productId={p.id} />
              <Button size="sm" variant="ghost" disabled={archive.isPending} onClick={() => archive.mutate(p)}>
                {p.is_archived ? <><ArchiveRestore className="mr-1.5 h-4 w-4" />Restore</> : <><Archive className="mr-1.5 h-4 w-4" />Archive</>}
              </Button>
            </div>
          </article>
        ))}
      </div>

      {open?.kind === "new" && <ProductDialog product={null} onClose={() => setOpen(null)} />}
      {open?.kind === "edit" && <ProductDialog product={open.product} onClose={() => setOpen(null)} />}
      {(open?.kind === "add" || open?.kind === "adjust") && <StockDialog product={open.product} mode={open.kind} onClose={() => setOpen(null)} />}
      {open?.kind === "sale" && <SaleDialog product={open.product} onClose={() => setOpen(null)} />}
    </div>
  );
}
