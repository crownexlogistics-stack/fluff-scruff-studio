import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Globe } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { shopError } from "./shopData";

const KEY = ["shop", "website-visibility"];

/** Admin switch: whether this product appears on the public shop page. Off by default. */
export function WebsiteSwitch({ productId }: { productId: string }) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("shop_products").select("id,show_on_website").order("id");
      if (error) throw error;
      return new Map(data.map((p) => [p.id, p.show_on_website]));
    },
  });

  const save = useMutation({
    mutationFn: async (on: boolean) => {
      const { data, error } = await supabase
        .from("shop_products").update({ show_on_website: on }).eq("id", productId).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("You don't have permission to change this.");
      return on;
    },
    onSuccess: (on) => {
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: ["shop", "public-catalogue"] });
      toast.success(on ? "Now shown on the website" : "Hidden from the website");
    },
    onError: (e) => toast.error(shopError(e)),
  });

  const id = `shop-website-${productId}`;
  return (
    <div className="flex items-center gap-2 rounded-md px-2 py-1">
      <Switch id={id} checked={data?.get(productId) ?? false} disabled={!data || save.isPending} onCheckedChange={(on) => save.mutate(on)} />
      <Label htmlFor={id} className="flex cursor-pointer items-center gap-1 text-sm"><Globe className="h-3.5 w-3.5" aria-hidden="true" />Show on website</Label>
    </div>
  );
}
