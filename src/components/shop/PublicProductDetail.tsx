import { Link } from "react-router-dom";
import { ShoppingBag } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { gbp } from "@/lib/shop";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { PublicProductPhoto } from "./PublicProductCard";
import type { PublicShopProduct } from "./publicShopData";

type Props = { product: PublicShopProduct; onClose: () => void };

/** Read-only product view: a bottom panel on a phone, a centred window on larger screens. */
export function PublicProductDetail({ product, onClose }: Props) {
  const mobile = useIsMobile();
  const out = !product.in_stock;
  const Title = mobile ? DrawerTitle : DialogTitle;
  const Description = mobile ? DrawerDescription : DialogDescription;

  const body = (
    <div data-testid="public-shop-detail" className="grid gap-5 sm:grid-cols-2 sm:gap-7">
      <div className={`aspect-square w-full overflow-hidden rounded-3xl bg-muted ${out ? "opacity-60 grayscale" : ""}`}>
        <PublicProductPhoto product={product} eager />
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        {product.department && <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">{product.department}</p>}
        <Title className="font-heading text-2xl leading-tight sm:text-3xl">{product.name}</Title>
        <p className="text-4xl font-extrabold leading-none">{gbp(product.price)}</p>
        <p className={`flex items-center gap-1.5 text-base font-bold ${out ? "text-destructive" : "text-success"}`}>
          <span className={`h-2.5 w-2.5 rounded-full ${out ? "bg-destructive" : "bg-success"}`} aria-hidden="true" />
          {out ? "Out of stock" : "In stock"}
        </p>
        {product.description
          ? <Description className="whitespace-pre-line text-base leading-relaxed text-foreground/80">{product.description}</Description>
          : <Description className="sr-only">{product.name}</Description>}
        <p className="flex items-center gap-2 rounded-2xl bg-secondary/60 px-4 py-3 text-sm font-semibold">
          <ShoppingBag className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          Available in the salon only, no delivery
        </p>
        <div className="mt-auto flex flex-col gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-12 rounded-full bg-foreground px-8 font-body text-base font-bold text-background transition-all hover:bg-foreground/90 active:scale-[0.98]"
          >
            Back to the shop
          </button>
          <p className="pt-1 text-center text-sm text-muted-foreground">
            Looking for a groom?{" "}
            <Link to="/book" className="font-semibold underline underline-offset-4 hover:text-foreground">Book an appointment</Link>
          </p>
        </div>
      </div>
    </div>
  );

  if (mobile) {
    return (
      <Drawer open onOpenChange={(open) => !open && onClose()}>
        <DrawerContent className="max-h-[92vh]">
          <div className="overflow-y-auto px-5 pb-6 pt-4">{body}</div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-3xl p-7 sm:max-w-3xl">{body}</DialogContent>
    </Dialog>
  );
}
