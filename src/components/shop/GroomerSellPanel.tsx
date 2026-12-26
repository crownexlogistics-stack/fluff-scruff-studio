import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { PawPrint } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { gbp } from "@/lib/shop";
import { shopError, useRefreshShop } from "./shopData";
import type { GroomerProduct } from "./groomerShopData";

type Props = {
  product: GroomerProduct;
  onClose: () => void;
};

export function GroomerSellPanel({ product, onClose }: Props) {
  const [quantity, setQuantity] = useState("1");
  const out = product.stock < 1;
  const refresh = useRefreshShop();
  const { data: details } = useQuery({
    queryKey: ["shop", "product-description", product.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("shop_products").select("description,shop_departments(name)").eq("id", product.id).maybeSingle();
      if (error) throw error;
      return { description: data?.description?.trim() ?? "", department: data?.shop_departments?.name ?? "" };
    },
    retry: false,
  });

  useEffect(() => {
    setQuantity("1");
  }, [product.id]);

  useEffect(() => {
    if (Number(quantity) > product.stock && product.stock > 0) setQuantity("1");
  }, [product.stock, quantity]);

  const save = useMutation({
    mutationFn: async () => {
      if (product.stock < 1) throw new Error("Out of stock, can't be sold");
      const { error } = await supabase.rpc("shop_record_sale", {
        _product: product.id,
        _quantity: Number(quantity),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await refresh();
      toast.success(`Sold ${quantity} × ${product.short_name}`);
      onClose();
    },
    onError: async (error) => {
      toast.error(shopError(error));
      await refresh();
    },
  });

  const options = Array.from({ length: Math.max(0, product.stock) }, (_, index) => String(index + 1));

  return (
    <Drawer open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DrawerContent className="mx-auto max-w-lg rounded-t-[2rem] border-border bg-background">
        <DrawerHeader className="px-5 text-left">
          <DrawerTitle className="font-heading text-2xl">{out ? "Product details" : "Record a sale"}</DrawerTitle>
          <DrawerDescription>{product.name}</DrawerDescription>
        </DrawerHeader>
        <div className="flex items-center gap-4 px-5">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-muted">
            {product.photo_url ? (
              <img src={product.photo_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <PawPrint className="h-9 w-9 text-primary" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate font-heading text-lg">{product.short_name}</p>
            {details?.department && <p className="text-sm text-muted-foreground">{details.department}</p>}
            <p className="text-2xl font-extrabold text-success">{gbp(product.shelf_price)}</p>
            <p className="text-sm font-semibold text-muted-foreground">Stock: {product.stock}</p>
            {out && <p className="text-sm font-bold text-destructive">Out of stock</p>}
          </div>
        </div>
        <form className="space-y-4 px-5 py-5" onSubmit={(event) => { event.preventDefault(); if (!out) save.mutate(); }}>
          {details?.description && (
            <p data-testid="groomer-product-description" className="whitespace-pre-line rounded-2xl bg-secondary/50 px-4 py-3 text-sm leading-relaxed text-foreground/80">{details.description}</p>
          )}
          {!out && <>
          <div className="space-y-2">
            <Label htmlFor="groomer-sale-quantity">Quantity</Label>
            <Select value={quantity} onValueChange={setQuantity}>
              <SelectTrigger id="groomer-sale-quantity" aria-label="Quantity" className="h-12 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <p className="text-sm text-muted-foreground">Total: <span className="text-base font-bold text-foreground">{gbp(Number(quantity) * product.shelf_price)}</span></p>
          </>}
          <DrawerFooter className="px-0 pb-0">
            <Button type="submit" size="lg" className="h-12 w-full rounded-full text-base" disabled={save.isPending || product.stock < 1}>
              {out ? "Out of stock, can't be sold" : save.isPending ? "Saving…" : "Confirm sale"}
            </Button>
            <Button type="button" variant="ghost" className="w-full" onClick={onClose} disabled={save.isPending}>Cancel</Button>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
