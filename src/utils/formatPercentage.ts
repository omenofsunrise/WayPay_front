export const formatPercentage = (
  value: number | string | null | undefined,
  maximumFractionDigits = 2
): string => {
  if (value === null || value === undefined || value === "") return "-";

  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return "-";

  return `${numericValue.toLocaleString("ru-RU", {
    maximumFractionDigits,
  })} %`;
};
