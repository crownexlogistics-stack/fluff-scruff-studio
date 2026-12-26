import { describe, it, expect } from "vitest";
import {
  appointmentMinutes, capConversation, capText, closuresFrom, closureText, detectService,
  formatTime, requestedDates, shopText, ukToday,
} from "../../supabase/functions/ai-grooming-assistant/scruffHelpers";

describe("Scruff chat helper: dates", () => {
  it("uses the UK date, not UTC, around midnight in summer", () => {
    expect(ukToday(new Date("2026-06-30T23:30:00Z"))).toBe("2026-07-01");
    expect(ukToday(new Date("2026-12-26T14:00:00Z"))).toBe("2026-12-26");
  });

  it("reads an explicit date and rolls into next year when it has passed", () => {
    expect(requestedDates("any availability Tuesday 12 January for a full groom", "2026-12-26")).toEqual(["2027-01-12"]);
    expect(requestedDates("are you open on 28 December", "2026-12-26")).toEqual(["2026-12-28"]);
    expect(requestedDates("January 5th please", "2026-12-26")).toEqual(["2027-01-05"]);
  });

  it("reads tomorrow, a weekday name and next week", () => {
    expect(requestedDates("anything tomorrow?", "2026-12-26")).toEqual(["2026-12-27"]);
    expect(requestedDates("can I come on tuesday", "2026-12-26")).toEqual(["2026-12-29"]);
    expect(requestedDates("next week maybe", "2026-12-26")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  it("finds no date in an ordinary question", () => {
    expect(requestedDates("what are your opening hours?", "2026-12-26")).toEqual([]);
    expect(requestedDates("do you sell a slicker brush and how much", "2026-12-26")).toEqual([]);
  });

  it("shows times the way a person says them", () => {
    expect(formatTime("08:00")).toBe("8am");
    expect(formatTime("13:30")).toBe("1:30pm");
    expect(formatTime("12:00")).toBe("12pm");
  });
});

describe("Scruff chat helper: closures", () => {
  const day = (date: string, working: boolean) => ({ date, working });

  it("reports the Christmas closure as running now and reopening Tuesday 5 January 2027", () => {
    const days = [
      day("2026-12-26", false), day("2026-12-27", false), day("2026-12-28", false), day("2026-12-29", false),
      day("2026-12-30", false), day("2026-12-31", false), day("2027-01-01", false), day("2027-01-02", false),
      day("2027-01-03", false), day("2027-01-04", false), day("2027-01-05", true), day("2027-01-06", true),
    ];
    const closures = closuresFrom(days);
    expect(closures).toEqual([{ from: null, to: "2027-01-04", reopens: "2027-01-05" }]);
    const text = closureText(closures, "2026-12-26");
    expect(text).toContain("CLOSED right now");
    expect(text).toContain("reopens on Tuesday 5 January 2027");
  });

  it("does not treat a normal Sunday as a closure, but does report a later closed spell", () => {
    const days = [
      day("2027-01-09", true), day("2027-01-10", false), day("2027-01-11", true),
      day("2027-01-12", false), day("2027-01-13", false), day("2027-01-14", true),
    ];
    expect(closuresFrom(days)).toEqual([{ from: "2027-01-12", to: "2027-01-13", reopens: "2027-01-14" }]);
  });
});

describe("Scruff chat helper: appointment length, shop list and caps", () => {
  it("uses the same appointment length as the online booking", () => {
    expect(detectService("full groom for my cockapoo")).toBe("Full Groom");
    expect(appointmentMinutes("Full Groom", null, 120)).toBe(120);
    expect(appointmentMinutes("Bath & Brush", null, 120)).toBe(60);
    expect(appointmentMinutes("Nail Trim & Filing", 10, 120)).toBe(10);
    expect(appointmentMinutes("Full Groom", null, null)).toBe(60);
  });

  it("lists shop products with the exact price and in stock or not, never a count", () => {
    const text = shopText([
      { short_name: "Slicker Brush", department: "Brushes and Combs", price: 5.49, in_stock: false, description: "Soft pins" },
      { short_name: "Metal Comb", department: null, price: 4, in_stock: true, description: "" },
    ]);
    expect(text).toContain("Slicker Brush (Brushes and Combs): £5.49 — NOT IN STOCK YET — Soft pins");
    expect(text).toContain("Metal Comb: £4.00 — IN STOCK");
  });

  it("caps a message at 1000 characters and history at the last 20 messages", () => {
    expect(capText("x".repeat(5000))).toHaveLength(1000);
    const history = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i} ` + "y".repeat(2000) }));
    const capped = capConversation(history);
    expect(capped).toHaveLength(20);
    expect(capped[0].content.startsWith("m10 ")).toBe(true);
    expect(capped.every((m) => m.content.length <= 1000)).toBe(true);
    expect(capConversation("nonsense")).toEqual([]);
  });
});
