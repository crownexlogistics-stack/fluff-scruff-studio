import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type PublicShopProduct = {
  short_name: string;
  name: string;
  description: string;
  keywords: string;
  department: string | null;
  price: number;
  in_stock: boolean;
  photo_url: string | null;
};

export type PublicShop = { products: PublicShopProduct[]; departments: string[] };

/** The public website's only view of the Shop: what the shop-catalogue function chooses to send. */
export function usePublicShop(enabled = true) {
  return useQuery({
    queryKey: ["shop", "public-catalogue"],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<PublicShop> => {
      const { data, error } = await supabase.functions.invoke("shop-catalogue");
      if (error) throw error;
      return {
        products: Array.isArray(data?.products) ? data.products : [],
        departments: Array.isArray(data?.departments) ? data.departments : [],
      };
    },
  });
}
