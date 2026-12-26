import { describe, expect, it } from "vitest";
import { cleanTermsHtml } from "./termsText";

describe("cleanTermsHtml", () => {
  it("shows normal quotation marks around shave down (clause 4.3)", () => {
    expect(cleanTermsHtml('<p>4.3. clip the coat short (a \\\\\\"shave down\\\\\\") in the interest</p>'))
      .toBe('<p>4.3. clip the coat short (a "shave down") in the interest</p>');
  });
  it("turns literal \\n\\n into paragraph breaks and drops backslashes (clause 6.5)", () => {
    const saved = '<p> 6.5 <strong>Important Note on Pricing</strong> \\n\\nEstimated Totals: For \\"Unsure\\" or \\"Mixed Breed\\" selections, the price shown (£52) is an initial estimate only.\\n\\nFinal Quote: before we begin the groom.\\n</p>';
    const shown = cleanTermsHtml(saved);
    expect(shown).toBe('<p> 6.5 <strong>Important Note on Pricing</strong><br /><br />Estimated Totals: For "Unsure" or "Mixed Breed" selections, the price shown (£52) is an initial estimate only.<br /><br />Final Quote: before we begin the groom.</p>');
    expect(shown).not.toContain("\\");
  });
  it("leaves clean text exactly as it is", () => {
    const clean = "<h2>1. Booking</h2><p>1.1. A 50% deposit is taken online.</p>";
    expect(cleanTermsHtml(clean)).toBe(clean);
    expect(cleanTermsHtml(null)).toBe("");
  });
});
