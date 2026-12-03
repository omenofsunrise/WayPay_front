import type { Cell, CellWithRowAndCol, Sheet } from "@fortune-sheet/core";

export type WorkbookVerificationStatus = "passed" | "warning" | "failed";
export type WorkbookVerificationSeverity = "warning" | "error";

export type WorkbookVerificationIssue = {
  severity: WorkbookVerificationSeverity;
  code: "formula_error" | "missing_result" | "external_link" | "invalid_input" | "invalid_output";
  message: string;
  sheetId: string;
  sheetName: string;
  address: string;
};

export type WorkbookVerificationValue = {
  kind: "input" | "output";
  label: string;
  sheetId: string;
  sheetName: string;
  address: string;
  value: string | number | boolean | null;
};

export type WorkbookVerificationRun = {
  id: string;
  createdAt: string;
  status: WorkbookVerificationStatus;
  formulaCount: number;
  errorCount: number;
  warningCount: number;
  issues: WorkbookVerificationIssue[];
  values: WorkbookVerificationValue[];
};

export type VerificationCellBinding = {
  sheetId: string;
  row: number;
  column: number;
  label: string;
  mode?: "value" | "series";
};

export type VerificationReportBinding = {
  sheetId: string;
  row: number;
  column: number;
  label: string;
};

const MAX_ISSUES = 100;
const FORMULA_ERRORS = /#(?:REF!|DIV\/0!|VALUE!|NAME\?|N\/A|NUM!|NULL!|SPILL!|CALC!)/i;
const EXTERNAL_REFERENCE = /(?:\[[^\]]+\][^!]*!|https?:\/\/|\\\\)/i;

const address = (row: number, column: number) => {
  let value = column + 1;
  let letters = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    value = Math.floor((value - 1) / 26);
  }
  return `${letters}${row + 1}`;
};

const sparseCells = (sheet: Sheet): CellWithRowAndCol[] => {
  if (sheet.data) {
    return sheet.data.flatMap((row, r) => (row ?? []).flatMap((cell, c) =>
      cell == null ? [] : [{ r, c, v: cell }],
    ));
  }
  return sheet.celldata ?? [];
};

const cellMap = (sheet: Sheet) => new Map(
  sparseCells(sheet).map((cell) => [`${cell.r}:${cell.c}`, cell.v] as const),
);

const primitiveValue = (cell: Cell | null | undefined): string | number | boolean | null => {
  if (!cell || cell.v == null) return null;
  if (typeof cell.v === "string" || typeof cell.v === "number" || typeof cell.v === "boolean") return cell.v;
  return cell.m == null ? null : String(cell.m);
};

const displayedValue = (cell: Cell | null | undefined) => {
  const raw = primitiveValue(cell);
  return cell?.m == null ? raw : String(cell.m);
};

const addIssue = (
  issues: WorkbookVerificationIssue[],
  issue: WorkbookVerificationIssue,
) => {
  if (issues.length < MAX_ISSUES) issues.push(issue);
};

export const verifyWorkbook = (
  sheets: Sheet[],
  inputBindings: VerificationCellBinding[],
  outputBindings: VerificationReportBinding[],
): WorkbookVerificationRun => {
  const maps = new Map(sheets.map((sheet) => [sheet.id ?? "", cellMap(sheet)]));
  const sheetById = new Map(sheets.map((sheet) => [sheet.id ?? "", sheet]));
  const issues: WorkbookVerificationIssue[] = [];
  const values: WorkbookVerificationValue[] = [];
  let formulaCount = 0;
  let errorCount = 0;
  let warningCount = 0;

  sheets.forEach((sheet) => {
    sparseCells(sheet).forEach(({ r, c, v: cell }) => {
      if (!cell?.f) return;
      formulaCount += 1;
      const location = address(r, c);
      const value = displayedValue(cell);
      const formula = String(cell.f);
      const common = {
        sheetId: sheet.id ?? "",
        sheetName: sheet.name,
        address: location,
      };

      if (FORMULA_ERRORS.test(String(value ?? ""))) {
        errorCount += 1;
        addIssue(issues, {
          ...common,
          severity: "error",
          code: "formula_error",
          message: `Формула вернула ${String(value)}`,
        });
      } else if (value == null || value === "") {
        errorCount += 1;
        addIssue(issues, {
          ...common,
          severity: "error",
          code: "missing_result",
          message: "У формулы нет рассчитанного результата",
        });
      }

      if (EXTERNAL_REFERENCE.test(formula)) {
        warningCount += 1;
        addIssue(issues, {
          ...common,
          severity: "warning",
          code: "external_link",
          message: "Формула содержит внешнюю ссылку и не может считаться проверенной",
        });
      }
    });
  });

  inputBindings.forEach((binding) => {
    if (binding.mode === "series") return;
    const sheet = sheetById.get(binding.sheetId);
    const cell = maps.get(binding.sheetId)?.get(`${binding.row}:${binding.column}`);
    const value = primitiveValue(cell);
    const common = {
      sheetId: binding.sheetId,
      sheetName: sheet?.name ?? binding.sheetId,
      address: address(binding.row, binding.column),
    };
    values.push({ ...common, kind: "input", label: binding.label, value });
    if (!sheet || !cell || cell.f || typeof value !== "number" || !Number.isFinite(value)) {
      errorCount += 1;
      addIssue(issues, {
        ...common,
        severity: "error",
        code: "invalid_input",
        message: !sheet || !cell
          ? `Не найдена исходная ячейка «${binding.label}»`
          : cell.f
            ? `Исходная ячейка «${binding.label}» содержит формулу`
            : `В исходной ячейке «${binding.label}» нет корректного числа`,
      });
    }
  });

  outputBindings.forEach((binding) => {
    const sheet = sheetById.get(binding.sheetId);
    const cell = maps.get(binding.sheetId)?.get(`${binding.row}:${binding.column}`);
    const value = primitiveValue(cell);
    const common = {
      sheetId: binding.sheetId,
      sheetName: sheet?.name ?? binding.sheetId,
      address: address(binding.row, binding.column),
    };
    values.push({ ...common, kind: "output", label: binding.label, value });
    if (!sheet || !cell || typeof value !== "number" || !Number.isFinite(value) || FORMULA_ERRORS.test(String(displayedValue(cell) ?? ""))) {
      errorCount += 1;
      addIssue(issues, {
        ...common,
        severity: "error",
        code: "invalid_output",
        message: `Итог «${binding.label}» не удалось корректно рассчитать`,
      });
    }
  });

  return {
    id: typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `verification-${Date.now()}`,
    createdAt: new Date().toISOString(),
    status: errorCount > 0 ? "failed" : warningCount > 0 ? "warning" : "passed",
    formulaCount,
    errorCount,
    warningCount,
    issues,
    values,
  };
};

