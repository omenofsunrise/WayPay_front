import { describe, expect, it } from "vitest";
import { previewDiscount } from "./creditDiscount";

const credit = { totalAmount: 1200, totalClean: 1000, firstPayment: 300, rest: 500 };

describe("Скидка по договору", () => {
  it("учитывает копейки и ранее внесённые платежи", () => {
    expect(previewDiscount(credit, "price", "110,15")).toMatchObject({
      total: 108985, rest: 38985, invalid: "",
    });
  });

  it("заменяет предыдущую скидку", () => {
    const current = { ...credit, discountAmount: 50, discountBasis: "price" as const };
    expect(previewDiscount(current, "price", "50").unchanged).toBe(true);
    expect(previewDiscount(current, "price", "80")).toMatchObject({
      total: 117000, rest: 47000, invalid: "",
    });
  });

  it("ограничивает скидку от надбавки", () => {
    expect(previewDiscount(credit, "markup", "200").invalid).toBe("");
    expect(previewDiscount(credit, "markup", "200.01").invalid).toBeTruthy();
  });

  it("допускает погашение остатка без переплаты", () => {
    expect(previewDiscount(credit, "price", "500")).toMatchObject({ rest: 0, invalid: "" });
    expect(previewDiscount(credit, "price", "500.01").invalid).toBeTruthy();
  });

  it("отклоняет нулевую скидку и цену на уровне первоначального взноса", () => {
    expect(previewDiscount(credit, "price", "0").invalid).toBeTruthy();
    expect(previewDiscount({ ...credit, rest: 900 }, "price", "900").invalid).toBeTruthy();
  });
});
