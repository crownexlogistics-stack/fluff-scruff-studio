import { describe, it, expect } from "vitest";
import { cleanSearchText, overCap, safeCount } from "../../supabase/functions/_shared/shopSearchText";

describe("customer shop search notes", () => {
  it("tidies a real search for grouping", () => {
    expect(cleanSearchText("  Dog   SHAMPOO! ")).toEqual({ query: "Dog SHAMPOO!", query_clean: "dog shampoo" });
  });

  it("cuts the text at 60 characters", () => {
    const long = "dematting comb for a very fluffy cockapoo with knots behind the ears and legs";
    expect(cleanSearchText(long)!.query.length).toBeLessThanOrEqual(60);
  });

  it("ignores empty, short, symbol-only and number-only text", () => {
    for (const junk of ["", "   ", "a", "br", "do", "!!!", "??", "12", "----", 42, null, undefined]) {
      expect(cleanSearchText(junk)).toBeNull();
    }
  });

  it("saves a search from three letters, but not from two", () => {
    expect(cleanSearchText("br")).toBeNull();
    expect(cleanSearchText("dog")).toEqual({ query: "dog", query_clean: "dog" });
  });

  it("ignores repeated characters and keyboard mashing", () => {
    for (const junk of ["aaaa", "zzzzzzzz", "heeeeeeelp", "sdfghjkl"]) expect(cleanSearchText(junk)).toBeNull();
  });

  it("never keeps text that looks like an email, link or phone number", () => {
    for (const personal of ["jane@example.com", "https://spam.example", "www.spam.example", "07928 688421 comb"]) {
      expect(cleanSearchText(personal)).toBeNull();
    }
  });

  it("stops saving above 60 searches a minute or 2,000 a day", () => {
    expect(overCap(59, 1999)).toBe(false);
    expect(overCap(60, 0)).toBe(true);
    expect(overCap(0, 2000)).toBe(true);
  });

  it("keeps match counts as sensible whole numbers", () => {
    expect(safeCount(3)).toBe(3);
    expect(safeCount(-4)).toBe(0);
    expect(safeCount("abc")).toBe(0);
    expect(safeCount(99999)).toBe(500);
  });
});
