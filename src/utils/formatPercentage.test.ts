import { describe, expect, it } from "vitest";
import { formatPercentage } from "./formatPercentage";

describe("formatPercentage", () => {
  it("rounds long investor shares to two decimal places", () => {
    expect(formatPercentage(3.9445508847064126)).toBe("3,94 %");
  });

  it("keeps whole percentages compact", () => {
    expect(formatPercentage(5)).toBe("5 %");
  });

  it("formats zero instead of treating it as empty", () => {
    expect(formatPercentage(0)).toBe("0 %");
  });

  it("returns a placeholder for missing or invalid values", () => {
    expect(formatPercentage(null)).toBe("-");
    expect(formatPercentage(undefined)).toBe("-");
    expect(formatPercentage("not-a-number")).toBe("-");
  });
});
