import { describe, expect, it } from "vitest";
import { isVisibleBlackCatalogEntry } from "./blackCatalogVisibility";

const now = new Date(2026, 11, 16, 12);

describe("isVisibleBlackCatalogEntry", () => {
  it("keeps a blacklist entry without an оформленное debt", () => {
    expect(isVisibleBlackCatalogEntry({ debtEndingAt: null }, now)).toBe(true);
  });

  it("keeps an active оформленное debt", () => {
    expect(
      isVisibleBlackCatalogEntry({ debtEndingAt: new Date(2026, 11, 16) }, now)
    ).toBe(true);
    expect(
      isVisibleBlackCatalogEntry({ debtEndingAt: new Date(2026, 11, 17) }, now)
    ).toBe(true);
  });

  it("hides a completed оформленное debt", () => {
    expect(
      isVisibleBlackCatalogEntry({ debtEndingAt: new Date(2026, 11, 15) }, now)
    ).toBe(false);
  });

  it("does not silently hide an entry with an invalid date", () => {
    expect(isVisibleBlackCatalogEntry({ debtEndingAt: "invalid" }, now)).toBe(
      true
    );
  });
});
