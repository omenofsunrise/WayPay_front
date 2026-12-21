import { useEffect, useState } from "react";
import CustomCalendar from "../ui/fields/CustomCalendar";

export function useOperationDate(open: boolean, label: string) {
  const [value, setValue] = useState("");
  const [incomplete, setIncomplete] = useState(false);

  useEffect(() => {
    if (!open) {
      setValue("");
      setIncomplete(false);
    }
  }, [open]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Как у инвестиций, для прошлых дат используем местный полдень.
  const date = new Date(value + "T12:00:00");
  const future = new Date(value + "T00:00:00") > today;
  const invalid = incomplete || future;

  return {
    invalid,
    iso: !invalid && date < today ? date.toISOString() : undefined,
    field: (
      <div>
        <CustomCalendar
          clearable
          prefix={label + ":"}
          placeholder="Сегодня"
          value={value}
          onInvalidInput={setIncomplete}
          onChange={(day) => {
            setIncomplete(false);
            setValue(day);
          }}
        />
        {invalid && (
          <small role="alert">
            {incomplete ? "Введите дату полностью в формате ДД.ММ.ГГГГ" : "Дата не может быть в будущем"}
          </small>
        )}
      </div>
    ),
  };
}
