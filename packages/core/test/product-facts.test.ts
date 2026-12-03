import { describe, expect, it } from "vitest";
import { PRODUCT_FIELD_DEFINITION_BY_KEY } from "@eco/contracts";
import {
  normalizeFactValue,
  syncCoreFromFacts,
  type NormalizedProductFact
} from "../src/product/facts.js";

function confirmedFact(
  fieldKey: NormalizedProductFact["fieldKey"],
  value: unknown
): NormalizedProductFact {
  return {
    fieldKey,
    value,
    sourceType: "user",
    sourceRef: null,
    confirmationStatus: "confirmed",
    confirmedByUserId: "11111111-1111-4111-8111-111111111111",
    confirmedAt: new Date("2026-12-03T00:00:00Z")
  };
}

describe("product fact normalization", () => {
  it("treats blank numeric input as empty instead of zero", () => {
    const capacity = PRODUCT_FIELD_DEFINITION_BY_KEY.capacityLiters;
    const compartmentCount = PRODUCT_FIELD_DEFINITION_BY_KEY.compartmentCount;

    expect(normalizeFactValue(capacity, "   ")).toBeNull();
    expect(normalizeFactValue(capacity, "")).toBeNull();
    expect(normalizeFactValue(compartmentCount, "\t\n")).toBeNull();
    expect(normalizeFactValue(capacity, " 12.5 ")).toBe(12.5);
    expect(normalizeFactValue(compartmentCount, " 3 ")).toBe(3);
  });
});

describe("core field synchronization", () => {
  it("clears nullable price fields when a confirmed fact is emptied", () => {
    expect(syncCoreFromFacts([confirmedFact("currentPriceMinor", null)])).toEqual({
      currentPriceMinor: null
    });
    expect(syncCoreFromFacts([confirmedFact("originalPriceMinor", null)])).toEqual({
      originalPriceMinor: null
    });
  });

  it("writes confirmed numeric prices", () => {
    expect(
      syncCoreFromFacts([
        confirmedFact("currentPriceMinor", 12900),
        confirmedFact("originalPriceMinor", 19900)
      ])
    ).toEqual({
      currentPriceMinor: 12900,
      originalPriceMinor: 19900
    });
  });

  it("does not touch core fields for unconfirmed facts", () => {
    expect(
      syncCoreFromFacts([
        {
          ...confirmedFact("currentPriceMinor", null),
          confirmationStatus: "candidate",
          confirmedByUserId: null,
          confirmedAt: null
        }
      ])
    ).toEqual({});
  });
});
