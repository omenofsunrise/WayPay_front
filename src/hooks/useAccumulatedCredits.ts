import { useCallback, useRef, useState } from "react";
import { toggleFavouriteInList } from "../api/hooks/useCredit";
import type { Credit } from "../api/types/credit";

export function useAccumulatedCredits(
  toggleFavourite: (id: number) => Promise<boolean>
) {
  const [accumulatedItems, setItems] = useState<Credit[]>([]);
  const accumulatedItemsRef = useRef<Credit[]>([]);

  const setAccumulatedItems = useCallback((items: Credit[]) => {
    accumulatedItemsRef.current = items;
    setItems(items);
  }, []);

  const handleToggleFavourite = async ({ id }: Credit) => {
    if (!(await toggleFavourite(id))) {
      alert("Не удалось изменить статус избранного. Попробуйте ещё раз.");
      return;
    }

    // За время запроса могла подгрузиться следующая страница.
    const items = accumulatedItemsRef.current;
    if (items.length) setAccumulatedItems(toggleFavouriteInList(items, id));
  };

  return {
    accumulatedItems,
    accumulatedItemsRef,
    setAccumulatedItems,
    handleToggleFavourite,
  };
}
