/** Seasonal specials: one +£10 extra and one website look per season. */
export type SeasonalKey = "halloween" | "christmas";

export interface SeasonalSpecial {
  key: SeasonalKey;
  emoji: string;
  /** Name shown to customers and staff. */
  name: string;
  /** Text that identifies this season's extra in the add-ons list. */
  addonMatch: string;
  /** What the groomer must do, shown on appointment cards. */
  staffNote: string;
}

export const SEASONAL_SPECIALS: Record<SeasonalKey, SeasonalSpecial> = {
  halloween: {
    key: "halloween",
    emoji: "🎃",
    name: "Halloween Special",
    addonMatch: "halloween",
    staffNote: "Halloween shampoo, perfume, bandana & photo",
  },
  christmas: {
    key: "christmas",
    emoji: "🎄",
    name: "Christmas & New Year Special",
    addonMatch: "christmas",
    staffNote: "Christmas shampoo, perfume, bandana & photo",
  },
};

export const SEASONAL_KEYS = Object.keys(SEASONAL_SPECIALS) as SeasonalKey[];

export function toSeasonalKey(value: unknown): SeasonalKey | null {
  return SEASONAL_KEYS.includes(value as SeasonalKey) ? (value as SeasonalKey) : null;
}

/** Which seasonal special an extra belongs to, judged by its name. */
export function seasonalSpecialForAddon(addonName: string | null | undefined): SeasonalSpecial | null {
  const n = (addonName || "").toLowerCase();
  return SEASONAL_KEYS.map((k) => SEASONAL_SPECIALS[k]).find((s) => n.includes(s.addonMatch)) ?? null;
}

/**
 * What flipping one season's switch does: only one season runs at a time,
 * so turning one on turns every other season's look and extra off.
 */
export function seasonalSwitchPlan(key: SeasonalKey, on: boolean) {
  return {
    active: on ? key : null,
    addOns: SEASONAL_KEYS.map((k) => ({ match: SEASONAL_SPECIALS[k].addonMatch, isActive: on && k === key })),
  };
}

/** The seasonal specials on a booking, from its extras, for appointment cards. */
export function seasonalNotesFor(bookingAddons: any[] | null | undefined): SeasonalSpecial[] {
  const found = (bookingAddons || [])
    .map((ba) => seasonalSpecialForAddon(ba?.add_ons?.name))
    .filter((s): s is SeasonalSpecial => !!s);
  return [...new Map(found.map((s) => [s.key, s])).values()];
}
