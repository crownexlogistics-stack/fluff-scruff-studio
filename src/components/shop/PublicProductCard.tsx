import { MoreHorizontal, PawPrint } from "lucide-react";
import { gbp } from "@/lib/shop";
import type { PublicShopProduct } from "./publicShopData";

export function PublicProductPhoto({ product, eager = false }: { product: PublicShopProduct; eager?: boolean }) {
  return product.photo_url ? (
    <img
      src={product.photo_url}
      alt={product.name}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className="h-full w-full object-cover"
    />
  ) : (
    <div className="flex h-full w-full items-center justify-center bg-secondary/45">
      <div className="grid h-16 w-16 place-items-center rounded-full bg-background/80 text-primary shadow-sm">
        <PawPrint className="h-8 w-8" aria-hidden="true" />
      </div>
    </div>
  );
}

/** Storefront card for the public shop. Tapping opens the read-only detail view; there is nothing to buy. */
export function PublicProductCard({ product, onOpen }: { product: PublicShopProduct; onOpen: (product: PublicShopProduct) => void }) {
  const out = !product.in_stock;
  return (
    <button
      type="button"
      data-testid="public-shop-product"
      aria-label={`View ${product.short_name}`}
      onClick={() => onOpen(product)}
      className="group flex h-full min-w-0 flex-col overflow-hidden rounded-3xl border border-border/60 bg-card text-left shadow-[0_2px_10px_-4px_hsl(var(--foreground)/0.12)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-14px_hsl(var(--foreground)/0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <div className="relative aspect-square w-full overflow-hidden bg-muted">
        <div className={`h-full w-full transition duration-300 group-hover:scale-[1.03] ${out ? "opacity-55 grayscale" : ""}`}>
          <PublicProductPhoto product={product} />
        </div>
        {out && (
          <span className="absolute left-2.5 top-2.5 rounded-full bg-destructive px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-destructive-foreground shadow-sm">
            Out of stock
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3.5 sm:p-5">
        <div className="flex items-start gap-1">
          <h2 className="line-clamp-2 min-h-[2.5rem] flex-1 font-heading text-base leading-tight sm:min-h-[2.75rem] sm:text-lg">{product.short_name}</h2>
          <MoreHorizontal className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
        </div>
        <p className={`mt-auto pt-1 text-2xl font-extrabold leading-none sm:text-3xl ${out ? "text-muted-foreground" : "text-foreground"}`}>
          {gbp(product.price)}
        </p>
        <p className={`flex items-center gap-1.5 text-sm font-bold ${out ? "text-destructive" : "text-success"}`}>
          <span className={`h-2 w-2 rounded-full ${out ? "bg-destructive" : "bg-success"}`} aria-hidden="true" />
          {out ? "Out of stock" : "In stock"}
        </p>
      </div>
    </button>
  );
}
