import { describe, expect, it } from "vitest";
import type { Sheet } from "@fortune-sheet/core";
import { verifyWorkbook } from "./formulaVerification";

const sheet = (data: Sheet["data"]): Sheet => ({
  id: "sheet-1",
  name: "Финансы",
  order: 0,
  data,
});

describe("verifyWorkbook", () => {
  it("подтверждает книгу с числовым источником и рассчитанным итогом", () => {
    const result = verifyWorkbook([
      sheet([[{ v: 100 }, { v: 80, m: "80", f: "=A1*0.8" }]]),
    ], [{ sheetId: "sheet-1", row: 0, column: 0, label: "Выручка" }], [
      { sheetId: "sheet-1", row: 0, column: 1, label: "Прибыль" },
    ]);

    expect(result.status).toBe("passed");
    expect(result.formulaCount).toBe(1);
    expect(result.values).toHaveLength(2);
  });

  it("не подтверждает формульные ошибки и внешние ссылки", () => {
    const result = verifyWorkbook([
      sheet([[{ v: 100 }, { v: "#REF!", m: "#REF!", f: "='[old.xlsx]Лист'!A1" }]]),
    ], [{ sheetId: "sheet-1", row: 0, column: 0, label: "Выручка" }], [
      { sheetId: "sheet-1", row: 0, column: 1, label: "Прибыль" },
    ]);

    expect(result.status).toBe("failed");
    expect(result.errorCount).toBeGreaterThan(0);
    expect(result.warningCount).toBe(1);
    expect(result.issues.some((issue) => issue.code === "external_link")).toBe(true);
  });

  it("отклоняет формулу в исходной ячейке WayPay", () => {
    const result = verifyWorkbook([
      sheet([[{ v: 100, m: "100", f: "=50+50" }]]),
    ], [{ sheetId: "sheet-1", row: 0, column: 0, label: "Платежи" }], []);

    expect(result.status).toBe("failed");
    expect(result.issues.some((issue) => issue.code === "invalid_input")).toBe(true);
  });
});
