import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const PHOTO_BUCKET = "shop-products";

export type ShopProduct = {
  id: string; name: string; short_name: string; shelf_price: number; low_stock_threshold: number;
  photo_path: string | null; is_archived: boolean; cost_price: number; stock: number; photo_url: string | null;
};

/** Every product with its cost, current stock and a short-lived photo link. Admin only (costs are refused to anyone else). */
export function useShopProducts() {
  return useQuery({
    queryKey: ["shop", "products"],
    queryFn: async (): Promise<ShopProduct[]> => {
      const [p, c, s] = await Promise.all([
        supabase.from("shop_products").select("id,name,short_name,shelf_price,low_stock_threshold,photo_path,is_archived").order("short_name").order("id"),
        supabase.from("shop_product_costs").select("product_id,cost_price"),
        supabase.rpc("shop_stock_levels"),
      ]);
      const err = p.error || c.error || s.error;
      if (err) throw err;
      const paths = p.data.map((x) => x.photo_path).filter(Boolean) as string[];
      const urls = new Map<string, string>();
      if (paths.length) {
        const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
        if (error) throw error;
        data.forEach((u) => { if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl); });
      }
      const cost = new Map(c.data.map((x) => [x.product_id, Number(x.cost_price)]));
      const stock = new Map(s.data.map((x) => [x.product_id, x.stock]));
      return p.data.map((x) => ({
        ...x, shelf_price: Number(x.shelf_price), cost_price: cost.get(x.id) ?? 0, stock: stock.get(x.id) ?? 0,
        photo_url: x.photo_path ? urls.get(x.photo_path) ?? null : null,
      }));
    },
  });
}

/** Current groomers, for "who sold it". */
export function useShopGroomers() {
  return useQuery({
    queryKey: ["shop", "groomers"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("staff").select("id,name,employment_end_date").ilike("role", "%groomer%").order("name");
      if (error) throw error;
      const today = new Date().toISOString().slice(0, 10);
      return data.filter((s) => !s.employment_end_date || s.employment_end_date >= today).map((s) => ({ id: s.id, name: (s.name || "").trim() }));
    },
  });
}

export function useRefreshShop() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["shop"] });
}

/** Shrinks a photo to at most 800px so the product grid stays light on mobile data. */
export async function shrinkPhoto(file: File, max = 800): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read that photo"))), "image/jpeg", 0.85));
}

export const shopError = (e: unknown) => (e as { message?: string })?.message || "Something went wrong. Please try again.";
