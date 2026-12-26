import { MoreHorizontal, PawPrint } from "lucide-react";
import { cardStockState, gbp } from "@/lib/shop";
import type { GroomerProduct } from "./groomerShopData";

type Props = {
  product: GroomerProduct;
  onSelect: (product: GroomerProduct) => void;
};

export function GroomerProductCard({ product, onSelect }: Props) {
  const state = cardStockState(product.stock);
  const out = state === "out";

  return (
    <button
      type="button"
      data-testid={`groomer-product-${product.id}`}
      aria-label={out ? `${product.short_name}, out of stock` : `Sell ${product.short_name}`}
      disabled={out}
      onClick={() => onSelect(product)}
      className={`group flex min-w-0 flex-col overflow-hidden rounded-[1.25rem] border bg-card text-left shadow-sm transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
        out ? "cursor-not-allowed" : "hover:-translate-y-0.5 hover:shadow-lg"
      }`}
    >
      <div className="aspect-square w-full overflow-hidden bg-muted">
        {product.photo_url ? (
          <img
            src={product.photo_url}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-secondary/45">
            <div className="grid h-16 w-16 place-items-center rounded-full bg-background/80 text-primary shadow-sm sm:h-20 sm:w-20">
              <PawPrint className="h-8 w-8 sm:h-10 sm:w-10" aria-hidden="true" />
            </div>
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3 sm:p-4">
        <div className="flex items-start gap-1">
          <h2 className="min-h-10 flex-1 font-heading text-base leading-tight sm:text-lg">{product.short_name}</h2>
          <MoreHorizontal className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
        </div>
        {out ? (
          <p className="text-xl font-extrabold leading-tight text-destructive sm:text-2xl">Out of stock</p>
        ) : (
          <p className="text-2xl font-extrabold leading-tight text-success sm:text-3xl">{gbp(product.shelf_price)}</p>
        )}
        <p className={`mt-auto text-xs font-semibold sm:text-sm ${
          state === "low" ? "text-warning" : out ? "text-destructive" : "text-muted-foreground"
        }`}>
          {out ? "0 in stock" : state === "low" ? `Low: ${product.stock} left` : `${product.stock} in stock`}
        </p>
      </div>
    </button>
  );
}
