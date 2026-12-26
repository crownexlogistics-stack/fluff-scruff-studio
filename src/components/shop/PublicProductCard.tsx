import { PawPrint } from "lucide-react";
import { gbp } from "@/lib/shop";
import type { PublicShopProduct } from "./publicShopData";

/** Read-only card for the public shop page: nothing to tap, no stock numbers. */
export function PublicProductCard({ product }: { product: PublicShopProduct }) {
  const out = !product.in_stock;
  return (
    <article
      data-testid="public-shop-product"
      className="flex min-w-0 flex-col overflow-hidden rounded-[1.25rem] border bg-card shadow-sm"
    >
      <div className={`aspect-square w-full overflow-hidden bg-muted ${out ? "opacity-60 grayscale" : ""}`}>
        {product.photo_url ? (
          <img src={product.photo_url} alt={product.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-secondary/45">
            <div className="grid h-16 w-16 place-items-center rounded-full bg-background/80 text-primary shadow-sm">
              <PawPrint className="h-8 w-8" aria-hidden="true" />
            </div>
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3 sm:p-4">
        <h2 className="min-h-10 font-heading text-base leading-tight sm:text-lg">{product.short_name}</h2>
        <p className={`text-2xl font-extrabold leading-tight sm:text-3xl ${out ? "text-muted-foreground" : "text-foreground"}`}>
          {gbp(product.price)}
        </p>
        <p className={`mt-auto text-sm font-bold ${out ? "text-destructive" : "text-success"}`}>
          {out ? "Out of stock" : "In stock"}
        </p>
      </div>
    </article>
  );
}
