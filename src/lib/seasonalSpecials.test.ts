import { describe, expect, it } from "vitest";
import { seasonalSpecialForAddon, seasonalSwitchPlan, toSeasonalKey } from "./seasonalSpecials";

describe("seasonal specials", () => {
  it("recognises the Christmas & New Year Special extra", () => {
    expect(seasonalSpecialForAddon("Christmas & New Year Special")?.key).toBe("christmas");
    expect(seasonalSpecialForAddon("Halloween Special")?.key).toBe("halloween");
  });

  it("does not treat normal extras as seasonal", () => {
    expect(seasonalSpecialForAddon("Nail Clipping")).toBeNull();
    expect(seasonalSpecialForAddon(null)).toBeNull();
  });

  it("turning Christmas on turns Halloween off", () => {
    const plan = seasonalSwitchPlan("christmas", true);
    expect(plan.active).toBe("christmas");
    expect(plan.addOns).toEqual([
      { match: "halloween", isActive: false },
      { match: "christmas", isActive: true },
    ]);
  });

  it("turning a season off leaves the website normal with no seasonal extra", () => {
    const plan = seasonalSwitchPlan("christmas", false);
    expect(plan.active).toBeNull();
    expect(plan.addOns.every((a) => a.isActive === false)).toBe(true);
  });

  it("ignores unknown saved themes", () => {
    expect(toSeasonalKey("easter")).toBeNull();
    expect(toSeasonalKey("christmas")).toBe("christmas");
  });
});
