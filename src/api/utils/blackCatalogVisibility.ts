import type { Blacklist } from "../types/blacklist";

/**
 * В поиске ЧС показываем только записи самого чёрного списка и активные
 * оформления. Завершённые оформления больше не должны появляться в выдаче.
 */
export const isVisibleBlackCatalogEntry = (
  item: Pick<Blacklist, "debtEndingAt">,
  now = new Date()
): boolean => {
  if (!item.debtEndingAt) return true;

  const endingAt = new Date(item.debtEndingAt);
  if (Number.isNaN(endingAt.getTime())) return true;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endingDay = new Date(
    endingAt.getFullYear(),
    endingAt.getMonth(),
    endingAt.getDate()
  );

  return endingDay >= today;
};
