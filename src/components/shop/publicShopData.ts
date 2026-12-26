import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type PublicShopProduct = {
  short_name: string;
  name: string;
  price: number;
  in_stock: boolean;
  photo_url: string | null;
};

/** The public website's only view of the Shop: what the shop-catalogue function chooses to send. */
export function usePublicShopProducts(enabled = true) {
  return useQuery({
    queryKey: ["shop", "public-catalogue"],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<PublicShopProduct[]> => {
      const { data, error } = await supabase.functions.invoke("shop-catalogue");
      if (error) throw error;
      return Array.isArray(data?.products) ? data.products : [];
    },
  });
}
