import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSeasonalTheme } from "@/hooks/useSeasonalTheme";
import { SEASONAL_KEYS, SEASONAL_SPECIALS, seasonalSwitchPlan, type SeasonalKey } from "@/lib/seasonalSpecials";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

/** One switch per season: that season's look on the website + its +£10 extra bookable. */
export function SeasonalThemeToggle() {
  const qc = useQueryClient();
  const { data: theme, isLoading } = useSeasonalTheme();

  const m = useMutation({
    mutationFn: async ({ key, on }: { key: SeasonalKey; on: boolean }) => {
      const plan = seasonalSwitchPlan(key, on);
      const { error } = await supabase
        .from("site_config")
        .upsert({ key: "seasonal_theme", value: { active: plan.active }, updated_at: new Date().toISOString() } as any);
      if (error) throw error;
      for (const a of plan.addOns) {
        const { error: e2 } = await supabase.from("add_ons").update({ is_active: a.isActive }).ilike("name", `%${a.match}%`);
        if (e2) throw e2;
      }
    },
    onSuccess: (_, { key, on }) => {
      qc.invalidateQueries({ queryKey: ["seasonal_theme"] });
      qc.invalidateQueries({ queryKey: ["seasonal_theme_raw"] });
      qc.invalidateQueries({ queryKey: ["add_ons"] });
      const name = SEASONAL_SPECIALS[key].name;
      toast.success(on ? `${name} is ON for the website and bookings` : `${name} is OFF — website back to normal`);
    },
    onError: () => toast.error("Couldn't change the seasonal switch — please try again"),
  });

  return (
    <div className="rounded-2xl border bg-card divide-y">
      {SEASONAL_KEYS.map((key) => {
        const s = SEASONAL_SPECIALS[key];
        const on = theme === key;
        return (
          <div key={key} className="flex items-center justify-between gap-4 p-4">
            <div>
              <p className="font-heading text-base">{s.emoji} {s.name}</p>
              <p className="text-xs text-muted-foreground">
                {on
                  ? `On: ${s.name} look on the website and the +£10 extra can be booked.`
                  : "Off: this look and its extra are hidden."}
              </p>
            </div>
            <Switch
              aria-label={s.name}
              checked={on}
              disabled={isLoading || m.isPending}
              onCheckedChange={(v) => m.mutate({ key, on: v })}
            />
          </div>
        );
      })}
    </div>
  );
}
