import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toSeasonalKey, type SeasonalKey } from "@/lib/seasonalSpecials";

export type SeasonalTheme = SeasonalKey | null;

/** Reads the salon-wide seasonal theme switch (set from the admin dashboard). */
export function useSeasonalTheme() {
  return useQuery({
    queryKey: ["seasonal_theme"],
    queryFn: async (): Promise<SeasonalTheme> => {
      const { data } = await supabase.from("site_config").select("value").eq("key", "seasonal_theme").maybeSingle();
      return toSeasonalKey((data?.value as any)?.active);
    },
    staleTime: 60_000,
  });
}
