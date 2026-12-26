import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PHOTO_BUCKET } from "./shopData";

export type GroomerProduct = {
  id: string;
  name: string;
  short_name: string;
  shelf_price: number;
  photo_path: string | null;
  stock: number;
  photo_url: string | null;
};

/** The staff-only storefront function deliberately returns no cost or profit fields. */
export function useGroomerProducts() {
  return useQuery({
    queryKey: ["shop", "storefront"],
    queryFn: async (): Promise<GroomerProduct[]> => {
      const { data, error } = await supabase.rpc("shop_storefront");
      if (error) throw error;

      const paths = data.map((p) => p.photo_path).filter((path): path is string => Boolean(path));
      const urls = new Map<string, string>();
      if (paths.length) {
        const { data: signed, error: signedError } = await supabase.storage
          .from(PHOTO_BUCKET)
          .createSignedUrls(paths, 3600);
        if (signedError) throw signedError;
        signed.forEach((item) => {
          if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
        });
      }

      return data.map((p) => ({
        id: p.id,
        name: p.name,
        short_name: p.short_name,
        shelf_price: Number(p.shelf_price),
        photo_path: p.photo_path,
        stock: Number(p.stock),
        photo_url: p.photo_path ? urls.get(p.photo_path) ?? null : null,
      }));
    },
  });
}

export type GroomerSale = {
  id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  sold_at: string;
  voided_at: string | null;
};

export function useGroomerRecentSales(enabled: boolean) {
  return useQuery({
    queryKey: ["shop", "my-recent-sales"],
    enabled,
    queryFn: async (): Promise<GroomerSale[]> => {
      const { data, error } = await supabase.rpc("shop_my_recent_sales");
      if (error) throw error;
      return data.map((sale) => ({
        ...sale,
        quantity: Number(sale.quantity),
        unit_price: Number(sale.unit_price),
      }));
    },
  });
}
