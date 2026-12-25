import type { Credit, CreditDiscountBasis } from "../api/types/credit";

const cents = (value: number) => Math.round(value * 100);

// Все суммы предварительного расчёта — в копейках.
export function previewDiscount(
  credit: Pick<Credit, "totalAmount" | "totalClean" | "rest" | "firstPayment" | "discountAmount" | "discountBasis">,
  basis: CreditDiscountBasis,
  input: string
) {
  const previous = cents(credit.discountAmount ?? 0);
  const price = cents(credit.totalAmount) + previous;
  const amount = cents(Number(input.replace(",", ".")));
  const total = price - amount;
  const rest = cents(credit.rest) + previous - amount;
  const unchanged = amount === previous && basis === credit.discountBasis;
  const invalid = !Number.isSafeInteger(amount) || amount <= 0
    ? "Введите положительную сумму скидки"
    : basis === "markup" && total < cents(credit.totalClean)
      ? "Скидка превышает надбавку"
      : total <= cents(credit.firstPayment) || rest < 0
        ? "Уменьшите скидку с учётом уже внесённой суммы"
        : "";

  return { previous, price, amount, total, rest, unchanged, invalid };
}
