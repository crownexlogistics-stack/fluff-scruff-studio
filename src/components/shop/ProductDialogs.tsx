import { useEffect, useState } from "react";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { ImagePlus, PawPrint, Trash2 } from "lucide-react";
import { ADJUST_REASONS, gbp, londonDate } from "@/lib/shop";
import { useWebsiteDetails, WebsiteDetailsFields } from "./WebsiteDetails";
import { PHOTO_BUCKET, ShopProduct, shopError, shrinkPhoto, useRefreshShop, useShopGroomers } from "./shopData";

type Close = { onClose: () => void };

export function ProductDialog({ product, onClose }: { product: ShopProduct | null } & Close) {
  const refresh = useRefreshShop();
  const [f, setF] = useState({ name: "", short_name: "", price: "0", cost: "0", threshold: 2, opening: 0 });
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const web = useWebsiteDetails(product);

  useEffect(() => {
    setF(product
      ? { name: product.name, short_name: product.short_name, price: String(product.shelf_price), cost: String(product.cost_price), threshold: product.low_stock_threshold, opening: 0 }
      : { name: "", short_name: "", price: "0", cost: "0", threshold: 2, opening: 0 });
    setFile(null); setPreview(product?.photo_url ?? null); setRemovePhoto(false);
  }, [product]);

  const pickFile = (picked: File | null) => {
    if (!picked) return;
    if (!picked.type.startsWith("image/")) return toast.error("Please choose a photo");
    setFile(picked); setRemovePhoto(false); setPreview(URL.createObjectURL(picked));
  };

  const save = useMutation({
    mutationFn: async () => {
      // Keep decimal text intact while typing; convert only when saving.
      const prices = z.object({
        price: z.string().regex(/^(?:\d+(?:\.\d*)?|\.\d+)$/).transform(Number).pipe(z.number().finite().nonnegative()),
        cost: z.string().regex(/^(?:\d+(?:\.\d*)?|\.\d+)$/).transform(Number).pipe(z.number().finite().nonnegative()),
      }).safeParse(f);
      if (!prices.success) throw new Error("Please enter valid shelf and cost prices");
      const { data: id, error } = await supabase.rpc("shop_save_product", {
        _id: product?.id ?? null, _name: f.name, _short_name: f.short_name, _shelf_price: prices.data.price,
        _cost_price: prices.data.cost, _low_stock_threshold: f.threshold, _opening_stock: product ? 0 : f.opening,
      });
      if (error) throw error;
      await web.save(id);
      const old = product?.photo_path ?? null;
      if (file) {
        const path = `${id}/${Date.now()}.jpg`;
        const up = await supabase.storage.from(PHOTO_BUCKET).upload(path, await shrinkPhoto(file), { contentType: "image/jpeg" });
        if (up.error) throw up.error;
        const upd = await supabase.from("shop_products").update({ photo_path: path }).eq("id", id);
        if (upd.error) throw upd.error;
        if (old) await supabase.storage.from(PHOTO_BUCKET).remove([old]);
      } else if (removePhoto && old) {
        const upd = await supabase.from("shop_products").update({ photo_path: null }).eq("id", id);
        if (upd.error) throw upd.error;
        await supabase.storage.from(PHOTO_BUCKET).remove([old]);
      }
    },
    onSuccess: () => { toast.success(product ? "Product updated" : "Product added"); refresh(); onClose(); },
    onError: (e) => { toast.error(shopError(e)); refresh(); },
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{product ? "Edit product" : "Add product"}</DialogTitle>
          <DialogDescription>Groomers see the short name, price and stock. Cost price is only ever shown to managers and directors.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="flex items-center gap-4">
            <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border bg-muted flex items-center justify-center">
              {preview ? <img src={preview} alt="Product photo" className="h-full w-full object-cover" /> : <PawPrint className="h-8 w-8 text-muted-foreground" />}
            </div>
            <div className="flex flex-col gap-2">
              <Button type="button" variant="outline" asChild>
                <label className="cursor-pointer"><ImagePlus className="mr-2 h-4 w-4" />{preview ? "Replace photo" : "Upload photo"}
                  <input type="file" accept="image/*" className="sr-only" aria-label="Product photo" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
                </label>
              </Button>
              {preview && <Button type="button" variant="ghost" size="sm" onClick={() => { setFile(null); setPreview(null); setRemovePhoto(true); }}><Trash2 className="mr-2 h-4 w-4" />Remove photo</Button>}
            </div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="shop-name">Name</Label><Input id="shop-name" required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Slicker brush, medium" /></div>
          <div className="space-y-1.5"><Label htmlFor="shop-short">Short name</Label><Input id="shop-short" required maxLength={40} value={f.short_name} onChange={(e) => setF({ ...f, short_name: e.target.value })} placeholder="Slicker Brush" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="shop-price">Shelf price (£)</Label><Input id="shop-price" inputMode="decimal" required maxLength={20} value={f.price} onChange={(e) => { if (/^[0-9]*\.?[0-9]*$/.test(e.target.value)) setF({ ...f, price: e.target.value }); }} /></div>
            <div className="space-y-1.5"><Label htmlFor="shop-cost">Cost price (£)</Label><Input id="shop-cost" inputMode="decimal" required maxLength={20} value={f.cost} onChange={(e) => { if (/^[0-9]*\.?[0-9]*$/.test(e.target.value)) setF({ ...f, cost: e.target.value }); }} /></div>
            <div className="space-y-1.5"><Label htmlFor="shop-threshold">Low-stock level</Label><NumericInput id="shop-threshold" allowDecimals={false} value={f.threshold} onValueChange={(v) => setF({ ...f, threshold: v })} /></div>
            {!product && <div className="space-y-1.5"><Label htmlFor="shop-opening">Stock now</Label><NumericInput id="shop-opening" allowDecimals={false} value={f.opening} onValueChange={(v) => setF({ ...f, opening: v })} /></div>}
          </div>
          <p className="text-sm text-muted-foreground">Profit per item: <span className="font-semibold text-foreground">{gbp(Number(f.price) - Number(f.cost))}</span></p>
          <WebsiteDetailsFields {...web} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : product ? "Save changes" : "Add product"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function StockDialog({ product, mode, onClose }: { product: ShopProduct; mode: "add" | "adjust" } & Close) {
  const refresh = useRefreshShop();
  const [qty, setQty] = useState(1);
  const [direction, setDirection] = useState<"remove" | "add">("remove");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(londonDate(new Date()));
  const [note, setNote] = useState("");
  const change = mode === "add" ? qty : direction === "add" ? qty : -qty;

  const save = useMutation({
    mutationFn: async () => {
      const { error } = mode === "add"
        ? await supabase.rpc("shop_add_stock", { _product: product.id, _quantity: qty, _date: date, _note: note })
        : await supabase.rpc("shop_adjust_stock", { _product: product.id, _change: change, _reason: reason, _note: note });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(`${product.short_name}: stock is now ${product.stock + change}`); refresh(); onClose(); },
    onError: (e) => { toast.error(shopError(e)); refresh(); },
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{mode === "add" ? "Add stock" : "Adjust stock"}: {product.short_name}</DialogTitle>
          <DialogDescription>{mode === "add" ? "Use this when a delivery arrives." : "Use this for breakage, damage or a stocktake. The reason is kept in the stock history."} Stock now: {product.stock}.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="grid grid-cols-2 gap-3">
            {mode === "adjust" && (
              <div className="space-y-1.5"><Label>Direction</Label>
                <Select value={direction} onValueChange={(v) => setDirection(v as "remove" | "add")}>
                  <SelectTrigger aria-label="Direction"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="remove">Remove from stock</SelectItem><SelectItem value="add">Add to stock</SelectItem></SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5"><Label htmlFor="shop-qty">Quantity</Label><NumericInput id="shop-qty" allowDecimals={false} value={qty} onValueChange={setQty} /></div>
            {mode === "add" && <div className="space-y-1.5"><Label htmlFor="shop-date">Delivery date</Label><Input id="shop-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>}
          </div>
          {mode === "adjust" && (
            <div className="space-y-1.5"><Label>Reason</Label>
              <Select value={reason} onValueChange={setReason}>
                <SelectTrigger aria-label="Reason"><SelectValue placeholder="Choose a reason" /></SelectTrigger>
                <SelectContent>{ADJUST_REASONS.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5"><Label htmlFor="shop-note">{mode === "adjust" && reason === "other" ? "What happened?" : "Note (optional)"}</Label><Textarea id="shop-note" maxLength={300} rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <p className="text-sm text-muted-foreground">Stock after this: <span className="font-semibold text-foreground">{product.stock + change}</span></p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || qty < 1 || (mode === "adjust" && !reason)}>{save.isPending ? "Saving…" : mode === "add" ? "Add stock" : "Save adjustment"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SaleDialog({ product, onClose }: { product: ShopProduct } & Close) {
  const refresh = useRefreshShop();
  const { data: groomers = [] } = useShopGroomers();
  const [qty, setQty] = useState("1");
  const [seller, setSeller] = useState("");
  const options = Array.from({ length: Math.min(product.stock, 50) }, (_, i) => String(i + 1));

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("shop_record_sale", { _product: product.id, _quantity: Number(qty), _sold_by: seller });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(`Sold ${qty} x ${product.short_name}`); refresh(); onClose(); },
    onError: (e) => { toast.error(shopError(e)); refresh(); },
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record a sale: {product.short_name}</DialogTitle>
          <DialogDescription>{gbp(product.shelf_price)} each. Stock: {product.stock}.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Quantity</Label>
              <Select value={qty} onValueChange={setQty}>
                <SelectTrigger aria-label="Quantity"><SelectValue /></SelectTrigger>
                <SelectContent>{options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Sold by</Label>
              <Select value={seller} onValueChange={setSeller}>
                <SelectTrigger aria-label="Sold by"><SelectValue placeholder="Choose groomer" /></SelectTrigger>
                <SelectContent>{groomers.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Total: <span className="font-semibold text-foreground">{gbp(Number(qty) * product.shelf_price)}</span></p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || !seller || product.stock < 1}>{save.isPending ? "Saving…" : "Confirm sale"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
