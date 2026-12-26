import { useState } from "react";
import { ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { GroomerProductCard } from "./GroomerProductCard";
import { GroomerRecentSales } from "./GroomerRecentSales";
import { GroomerSellPanel } from "./GroomerSellPanel";
import { useGroomerProducts, type GroomerProduct } from "./groomerShopData";
import { shopError } from "./shopData";

export function GroomerStorefront() {
  const { data: products = [], isLoading, error, refetch } = useGroomerProducts();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = products.find((product) => product.id === selectedId && product.stock > 0) ?? null;

  const selectProduct = (product: GroomerProduct) => setSelectedId(product.id);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex items-center justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-primary">Reception</p>
          <h1 className="font-heading text-3xl sm:text-4xl">Shop</h1>
          <p className="mt-1 text-sm text-muted-foreground sm:text-base">Tap a product to record a sale.</p>
        </div>
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary sm:h-14 sm:w-14">
          <ShoppingBag className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
        </div>
      </header>

      {isLoading && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => <Skeleton key={item} className="aspect-[0.78] rounded-[1.25rem]" />)}
        </div>
      )}

      {error && (
        <div className="rounded-[1.25rem] border bg-card p-8 text-center shadow-sm">
          <p className="font-heading text-xl">We couldn't load the shop</p>
          <p className="mt-2 text-sm text-muted-foreground">{shopError(error)}</p>
          <Button type="button" variant="outline" className="mt-4" onClick={() => refetch()}>Try again</Button>
        </div>
      )}

      {!isLoading && !error && products.length === 0 && (
        <div className="rounded-[1.25rem] border bg-card px-6 py-12 text-center shadow-sm">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-primary/10 text-primary">
            <ShoppingBag className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-heading text-2xl">No products yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">The reception shop is being stocked. Please check with a manager before making a sale.</p>
        </div>
      )}

      {!isLoading && !error && products.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => <GroomerProductCard key={product.id} product={product} onSelect={selectProduct} />)}
        </div>
      )}

      <GroomerRecentSales />
      {selected && <GroomerSellPanel product={selected} onClose={() => setSelectedId(null)} />}
    </div>
  );
}
