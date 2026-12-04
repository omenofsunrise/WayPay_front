import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isAxiosError } from "axios";
import styled from "styled-components";
import { Workbook, type WorkbookInstance } from "@fortune-sheet/react";
import type { Cell, CellWithRowAndCol, Sheet } from "@fortune-sheet/core";
import "@fortune-sheet/react/dist/index.css";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import calcService from "../../api/services/calcService";
import EmployeeService from "../../api/services/employeeService";
import CustomCalendar from "../../components/ui/fields/CustomCalendar";
import CustomSelect from "../../components/ui/fields/CustomSelect";
import { detectTemplateVariables } from "./templateVariables";
import type {
  CalcMetricDefinition,
  CalcMetricOptions,
  CalcMetricQuery,
  CalcMetricSeries,
  CalcSheetSummary,
  CalcSheetAccessRule,
  CalcAccessLevel,
  CalcFormulaAnalysis,
  CalcFormulaAnalysisRequest,
  CalcWorkbookCellUpdate,
  CalcWorkbookRecalculation,
} from "../../api/types/calc";
import type { Employee } from "../../api/types/employee";
import type { InvestorReportCellField } from "../../api/types/investor";
import {
  calculateInvestors,
  type CellRangeBinding,
  type InvestorCalculation,
  type InvestorCalculationField,
} from "./investorCalculations";
import {
  verifyWorkbook,
  type WorkbookVerificationRun,
} from "./formulaVerification";

type MetricBinding = CalcMetricQuery & {
  sheetId: string;
  row: number;
  column: number;
  label: string;
  mode?: "value" | "series";
  groupBy?: "day" | "month";
  rowCount?: number;
  source?: "template" | "ai";
};

type InvestorReportTargetType = "investor" | "pool";

type InvestorReportBinding = {
  targetType: InvestorReportTargetType;
  targetId: number;
  field: InvestorReportCellField;
  sheetId: string;
  row: number;
  column: number;
};

type SourceWorkbook = {
  fileName: string;
  contentBase64: string;
  importedAt: string;
  recalculatedAt?: string;
  engine?: string;
  formulaCount?: number;
  errorCount?: number;
  externalLinkCount?: number;
  warnings?: string[];
};

const investorReportFieldLabels: Record<InvestorReportCellField, string> = {
  investment: "Инвестиции",
  balance: "Касса",
  paymentIncome: "Текущий доход",
  investorPaymentIncome: "Текущий доход инвестора / пула",
  selfPaymentIncome: "Текущий собственный доход",
};

const investorReportFields = (Object.keys(investorReportFieldLabels) as InvestorReportCellField[])
  .map((value) => ({ value, label: investorReportFieldLabels[value] }));

const investorReportBindingKey = ({ targetType, targetId, field }: InvestorReportBinding) =>
  `${targetType}-${targetId}-${field}`;

type CalcDocument = {
  version: 3 | 4 | 5;
  sheets: Sheet[];
  bindings: MetricBinding[];
  accessRules: CalcSheetAccessRule[];
  investorCalculations: InvestorCalculation[];
  investorReportBindings: InvestorReportBinding[];
  verificationHistory: WorkbookVerificationRun[];
  sourceWorkbook?: SourceWorkbook;
};

const MAX_DOCUMENT_BYTES = 25_000_000;
const MAX_SOURCE_WORKBOOK_BYTES = 8 * 1024 * 1024;

const requestErrorMessage = (error: unknown, fallback: string) => {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (error as { response?: { data?: unknown } }).response;
    if (typeof response?.data === "string") return response.data;
  }
  return error instanceof Error ? error.message : fallback;
};

const createSheetId = () => {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `sheet-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

const emptySheets = (): Sheet[] => [{
  id: createSheetId(),
  name: "Лист 1",
  order: 0,
  status: 1,
  row: 100,
  column: 26,
  data: [],
}];

const finiteIndex = (value: unknown, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : fallback;
};

const normalizeRangeBinding = (range: Partial<CellRangeBinding>): CellRangeBinding => {
  const rowStart = finiteIndex(range.rowStart);
  const columnStart = finiteIndex(range.columnStart);
  return {
    sheetId: typeof range.sheetId === "string" ? range.sheetId : "",
    rowStart,
    rowEnd: finiteIndex(range.rowEnd, rowStart),
    columnStart,
    columnEnd: finiteIndex(range.columnEnd, columnStart),
  };
};

const normalizeInvestorCalculation = (calculation: InvestorCalculation): InvestorCalculation => ({
  ...calculation,
  fields: Object.fromEntries(Object.entries(calculation.fields ?? {}).map(([field, range]) => [
    field,
    normalizeRangeBinding(range ?? {}),
  ])),
});

const bindingsForSheets = <T extends { sheetId: string },>(bindings: T[], sheets: Sheet[]): T[] => {
  const sheetIds = new Set(sheets.map((sheet) => sheet.id));
  return bindings.filter((binding) => binding?.sheetId && sheetIds.has(binding.sheetId));
};

const parseDocument = (content: string): CalcDocument => {
  const parsed = JSON.parse(content);
  if (!Array.isArray(parsed?.sheets)) throw new Error("Некорректное содержимое книги");
  const sheets: Sheet[] = parsed.sheets.length ? parsed.sheets : emptySheets();
  return {
    version: parsed.version === 5 ? 5 : parsed.version === 4 ? 4 : 3,
    sheets,
    bindings: Array.isArray(parsed.bindings) ? bindingsForSheets(parsed.bindings, sheets) : [],
    accessRules: Array.isArray(parsed.accessRules) ? parsed.accessRules : [],
    investorCalculations: Array.isArray(parsed.investorCalculations)
      ? parsed.investorCalculations.map(normalizeInvestorCalculation)
      : [],
    investorReportBindings: Array.isArray(parsed.investorReportBindings)
      ? bindingsForSheets(parsed.investorReportBindings, sheets)
      : [],
    verificationHistory: Array.isArray(parsed.verificationHistory)
      ? parsed.verificationHistory.slice(0, 20)
      : [],
    sourceWorkbook: parsed.sourceWorkbook && typeof parsed.sourceWorkbook.fileName === "string" &&
      typeof parsed.sourceWorkbook.contentBase64 === "string"
      ? parsed.sourceWorkbook as SourceWorkbook
      : undefined,
  };
};

const arrayBufferToBase64 = (buffer: ArrayBuffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
};

const base64ToBytes = (value: string) => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
};

const sourceWorkbookFile = (source: SourceWorkbook) => new File(
  [base64ToBytes(source.contentBase64)],
  source.fileName.endsWith(".xlsx") ? source.fileName : `${source.fileName}.xlsx`,
  { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
);

const downloadWorkbookBase64 = (contentBase64: string, fileName: string) => {
  const url = URL.createObjectURL(new Blob([base64ToBytes(contentBase64)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName.toLowerCase().endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
};

const toSparseSheet = (sheet: Sheet): Sheet => {
  if (!sheet.data) return { ...sheet, data: undefined, celldata: sheet.celldata ?? [] };
  const celldata: CellWithRowAndCol[] = [];
  let columnCount = sheet.column ?? 0;
  sheet.data.forEach((row, r) => {
    if (!row) return;
    columnCount = Math.max(columnCount, row.length);
    row.forEach((cell, c) => {
      if (cell != null) celldata.push({ r, c, v: cell });
    });
  });
  return {
    ...sheet,
    row: Math.max(sheet.row ?? 0, sheet.data.length) || undefined,
    column: columnCount || undefined,
    data: undefined,
    celldata,
  };
};

// Крупные финансовые модели содержат тысячи формул. При прежнем лимите 3000
// формулы вытесняли подписи и исходные значения, поэтому ИИ видел расчёты без
// контекста. 12 000 значимых ячеек покрывают большие рабочие книги, не включая
// пустые оформленные области листа.
const AI_CELL_LIMIT = 12_000;

const aiCellText = (value: unknown) => {
  if (value == null) return undefined;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value).slice(0, 500);
  }
  try {
    const serialized = JSON.stringify(value);
    return serialized === "{}" ? undefined : serialized.slice(0, 500);
  } catch {
    return undefined;
  }
};

const cleanAiReason = (reason: string, row: number, column: number) => {
  const address = XLSX.utils.encode_cell({ r: row, c: column });
  return reason.replace(new RegExp(`^${address.replace(/[$]/g, "\\$")}\\s*[-—–:·]?\\s*`, "i"), "").trim();
};

const aiMetricSuggestionKey = (suggestion: CalcFormulaAnalysis["metricBindings"][number]) =>
  `metric:${suggestion.code}:${suggestion.sheetId}:${suggestion.row}:${suggestion.column}`;

const aiReportSuggestionKey = (suggestion: CalcFormulaAnalysis["reportBindings"][number]) =>
  `report:${suggestion.field}:${suggestion.sheetId}:${suggestion.row}:${suggestion.column}`;

const workbookForAi = (sourceSheets: Sheet[]): { request: CalcFormulaAnalysisRequest; omitted: number } => {
  const prepared = sourceSheets.slice(0, 12).map((sheet, sheetIndex) => {
    const sparse = toSparseSheet(sheet);
    const allCells = (sparse.celldata ?? []).flatMap(({ r, c, v }) => {
      if (!v) return [];
      const formula = typeof v.f === "string" ? v.f.slice(0, 1_000) : undefined;
      const value = aiCellText(v.m ?? v.v);
      return formula || value ? [{ row: r, column: c, value, formula }] : [];
    });
    const byCoordinate = new Map(allCells.map((cell) => [`${cell.row}:${cell.column}`, cell]));
    const priorities = new Map<string, number>();
    const prioritize = (cell: (typeof allCells)[number] | undefined, priority: number) => {
      if (!cell) return;
      const key = `${cell.row}:${cell.column}`;
      priorities.set(key, Math.min(priority, priorities.get(key) ?? priority));
    };

    // Подписи важнее повторяющихся формул: именно они объясняют назначение
    // строк и столбцов. Затем сохраняем все формулы и окружающий их контекст.
    allCells.filter((cell) => cell.value && /[A-Za-zА-Яа-яЁё]/.test(cell.value))
      .forEach((cell) => prioritize(cell, 0));
    allCells.filter((cell) => cell.formula).forEach((cell) => {
      prioritize(cell, 1);
      for (let row = Math.max(0, cell.row - 2); row <= cell.row + 2; row += 1) {
        for (let column = Math.max(0, cell.column - 2); column <= cell.column + 2; column += 1) {
          prioritize(byCoordinate.get(`${row}:${column}`), 2);
        }
      }
    });
    allCells.forEach((cell) => prioritize(cell, 3));

    const maxRow = allCells.reduce((value, cell) => Math.max(value, cell.row + 1), 1);
    const maxColumn = allCells.reduce((value, cell) => Math.max(value, cell.column + 1), 1);
    return {
      sheetIndex,
      source: sheet,
      allCells,
      priorities,
      maxRow,
      maxColumn,
    };
  });

  const selectedKeys = new Set(prepared.flatMap((sheet) => sheet.allCells.map((cell) => ({
    key: `${sheet.sheetIndex}:${cell.row}:${cell.column}`,
    priority: sheet.priorities.get(`${cell.row}:${cell.column}`) ?? 3,
    sheet: sheet.sheetIndex,
    row: cell.row,
    column: cell.column,
  }))).sort((left, right) => left.priority - right.priority || left.sheet - right.sheet ||
    left.row - right.row || left.column - right.column).slice(0, AI_CELL_LIMIT).map((cell) => cell.key));

  const sheets = prepared.map(({ source, sheetIndex, allCells, maxRow, maxColumn }) => ({
    id: source.id ?? `sheet-${source.order ?? sheetIndex}`,
    name: source.name,
    rowCount: Math.max(maxRow, source.row ?? 1),
    columnCount: Math.max(maxColumn, source.column ?? 1),
    cells: allCells.filter((cell) => selectedKeys.has(`${sheetIndex}:${cell.row}:${cell.column}`)),
  }));
  const included = sheets.reduce((sum, sheet) => sum + sheet.cells.length, 0);
  const omittedInIncludedSheets = prepared.reduce((sum, sheet) => sum + sheet.allCells.length, 0) - included;
  const omittedInExtraSheets = sourceSheets.slice(12)
    .reduce((sum, sheet) => sum + (toSparseSheet(sheet).celldata?.length ?? 0), 0);
  const omitted = omittedInIncludedSheets + omittedInExtraSheets;
  return { request: { sheets }, omitted };
};

const sheetToXlsx = (sheet: Sheet) => {
  const ws: XLSX.WorkSheet = {};
  let maxRow = 0;
  let maxColumn = 0;
  (toSparseSheet(sheet).celldata ?? []).forEach(({ r, c, v: cell }) => {
    if (!cell || (cell.v == null && !cell.f)) return;
    maxRow = Math.max(maxRow, r);
    maxColumn = Math.max(maxColumn, c);
    const value = cell.v;
    const target: XLSX.CellObject = {
      v: value as never,
      t: typeof value === "number" ? "n" : typeof value === "boolean" ? "b" : "s",
    };
    if (cell.f) target.f = cell.f.replace(/^=/, "");
    ws[XLSX.utils.encode_cell({ r, c })] = target;
  });
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxRow, c: maxColumn } });
  const merges = Object.values(sheet.config?.merge ?? {}).map((merge) => ({
    s: { r: merge.r, c: merge.c },
    e: { r: merge.r + merge.rs - 1, c: merge.c + merge.cs - 1 },
  }));
  if (merges.length) ws["!merges"] = merges;
  const columnWidths = sheet.config?.columnlen ?? {};
  if (Object.keys(columnWidths).length) {
    ws["!cols"] = Array.from({ length: maxColumn + 1 }, (_, c) => ({ wpx: columnWidths[String(c)] }));
  }
  const rowHeights = sheet.config?.rowlen ?? {};
  if (Object.keys(rowHeights).length) {
    ws["!rows"] = Array.from({ length: maxRow + 1 }, (_, r) => ({ hpx: rowHeights[String(r)] }));
  }
  return ws;
};

const themeColors = ["#ffffff", "#000000", "#e7e6e6", "#44546a", "#4472c4", "#ed7d31", "#a5a5a5", "#ffc000", "#5b9bd5", "#70ad47"];

const applyTint = (hex: string, tint = 0) => {
  if (!tint) return hex;
  const channels = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
  const adjusted = channels.map((channel) => Math.round(tint > 0
    ? channel + (255 - channel) * tint
    : channel * (1 + tint)));
  return `#${adjusted.map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, "0")).join("")}`;
};

const excelColor = (color: ExcelJS.Color | undefined, fallback?: string) => {
  if (!color) return fallback;
  const base = color.argb
    ? `#${color.argb.slice(-6)}`
    : color.theme != null
      ? themeColors[color.theme] ?? fallback
      : fallback;
  return base ? applyTint(base, color.tint ?? 0) : fallback;
};

const borderStyle = (style?: ExcelJS.BorderStyle) => ({
  thin: "1", hair: "2", dotted: "3", dashed: "4", dashDot: "5", dashDotDot: "6",
  double: "7", medium: "8", mediumDashed: "9", mediumDashDot: "10",
  mediumDashDotDot: "11", slantDashDot: "12", thick: "13",
}[style ?? ""] ?? "1");

const objectDisplayValue = (value: object) => {
  if ("error" in value && typeof value.error === "string") return value.error;
  if ("richText" in value && Array.isArray(value.richText)) {
    return value.richText.map((part: { text?: string }) => part.text ?? "").join("");
  }
  if ("text" in value && typeof value.text === "string") return value.text;
  return "";
};

const safeCellText = (cell: ExcelJS.Cell) => {
  try {
    const text = cell.text ?? "";
    if (text !== "[object Object]") return text;
  } catch {
    // Some formula cells throw while converting a null cached result to text.
  }
  const value = cell.value;
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toLocaleDateString("ru-RU");
  if ("result" in value) {
    const result = value.result;
    if (result == null) return "";
    return typeof result === "object" ? objectDisplayValue(result) : String(result);
  }
  return objectDisplayValue(value);
};

const excelValue = (cell: ExcelJS.Cell): Cell["v"] => {
  const value = cell.value;
  if (value == null) return undefined;
  if (value instanceof Date) return (value.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if ("result" in value) {
    const result = value.result;
    if (result instanceof Date) return (result.getTime() - Date.UTC(1899, 11, 30)) / 86_400_000;
    if (typeof result === "string" || typeof result === "number" || typeof result === "boolean") return result;
    return result == null ? undefined : objectDisplayValue(result);
  }
  if ("richText" in value) return value.richText.map((part) => part.text).join("");
  if ("text" in value) return value.text;
  if ("error" in value) return value.error;
  return safeCellText(cell);
};

const formattedCellText = (cell: ExcelJS.Cell, value: Cell["v"]) => {
  if (typeof value === "number" && cell.numFmt) {
    try {
      return XLSX.SSF.format(cell.numFmt, value);
    } catch {
      // Unsupported custom formats fall back to ExcelJS' textual value.
    }
  }
  return safeCellText(cell);
};

const xlsxToSheets = async (buffer: ArrayBuffer): Promise<Sheet[]> => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as never);
  return book.worksheets.map((worksheet, index) => {
    const maxRow = Math.max(worksheet.rowCount, 1);
    const maxColumn = Math.max(worksheet.columnCount, 1);
    const data: (Cell | null)[][] = Array.from(
      { length: maxRow },
      () => Array.from({ length: maxColumn }, () => null),
    );
    const borderInfo: NonNullable<NonNullable<Sheet["config"]>["borderInfo"]> = [];
    worksheet.eachRow({ includeEmpty: true }, (sourceRow, rowNumber) => {
      sourceRow.eachCell({ includeEmpty: true }, (source, columnNumber) => {
        const r = rowNumber - 1;
        const c = columnNumber - 1;
        const fill = source.fill?.type === "pattern" && source.fill.pattern !== "none"
          ? excelColor(source.fill.fgColor) : undefined;
        const fontColor = excelColor(source.font?.color);
        const formula = source.formula;
        const value = excelValue(source);
        const hasStyle = source.styleId > 0 || fill || fontColor || source.border;
        if (value != null || formula || hasStyle) {
          const horizontal = source.alignment?.horizontal;
          const vertical = source.alignment?.vertical;
          data[r][c] = {
            v: value,
            m: formattedCellText(source, value),
            ...(formula && { f: `=${formula.replace(/^=/, "")}` }),
            ...(fill && { bg: fill }),
            ...(fontColor && { fc: fontColor }),
            ...(source.font?.name && { ff: source.font.name }),
            ...(source.font?.size && { fs: source.font.size }),
            ...(source.font?.bold && { bl: 1 }),
            ...(source.font?.italic && { it: 1 }),
            ...(source.font?.underline && { un: 1 }),
            ...(source.font?.strike && { cl: 1 }),
            ...(horizontal && { ht: horizontal === "center" || horizontal === "centerContinuous" ? 0 : horizontal === "right" ? 2 : 1 }),
            ...(vertical && { vt: vertical === "middle" ? 0 : vertical === "top" ? 1 : 2 }),
            ...(source.alignment?.wrapText && { tb: "2" }),
            ...(typeof source.alignment?.textRotation === "number" && { rt: source.alignment.textRotation }),
            ...(source.numFmt && { ct: { fa: source.numFmt, t: typeof value === "number" ? "n" : "s" } }),
          };
        }
        const borders: Record<string, { color: string; style: string }> = {};
        (["left", "right", "top", "bottom"] as const).forEach((side) => {
          const border = source.border?.[side];
          if (!border?.style) return;
          borders[side[0]] = {
            color: excelColor(border.color, "#000000")!,
            style: borderStyle(border.style),
          };
        });
        if (Object.keys(borders).length) borderInfo.push({
          rangeType: "cell", value: { row_index: r, col_index: c, ...borders },
        });
      });
    });
    const merges = worksheet.model.merges ?? [];
    const merge = Object.fromEntries(merges.map((address) => {
      const range = XLSX.utils.decode_range(address);
      const value = { r: range.s.r, c: range.s.c, rs: range.e.r - range.s.r + 1, cs: range.e.c - range.s.c + 1 };
      return [`${value.r}_${value.c}`, value];
    }));
    const rowlen: Record<string, number> = {};
    const rowhidden: Record<string, number> = {};
    worksheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      if (row.height) rowlen[String(rowNumber - 1)] = row.height * 96 / 72;
      if (row.hidden) rowhidden[String(rowNumber - 1)] = 0;
    });
    const columnlen: Record<string, number> = {};
    const colhidden: Record<string, number> = {};
    worksheet.columns.forEach((column, columnIndex) => {
      if (column.width) columnlen[String(columnIndex)] = Math.max(12, column.width * 7 + 5);
      if (column.hidden) colhidden[String(columnIndex)] = 0;
    });
    return {
      id: createSheetId(), name: worksheet.name, order: index, status: index === 0 ? 1 : 0,
      row: Math.max(maxRow + 10, 100), column: Math.max(maxColumn + 5, 26), data,
      config: { merge, columnlen, rowlen, rowhidden, colhidden, borderInfo },
      showGridLines: worksheet.properties.showGridLines !== false,
    };
  });
};

const workbookCellUpdates = (sourceSheets: Sheet[]): CalcWorkbookCellUpdate[] =>
  sourceSheets.flatMap((sheet) => (toSparseSheet(sheet).celldata ?? []).flatMap(({ r, c, v: cell }) => {
    if (!cell) return [];
    const formula = typeof cell.f === "string" && cell.f.trim()
      ? cell.f.trim().replace(/^=/, "")
      : undefined;
    const rawValue = cell.v;
    const value = typeof rawValue === "string" || typeof rawValue === "number" || typeof rawValue === "boolean"
      ? rawValue
      : rawValue == null
        ? null
        : cell.m == null ? null : String(cell.m);
    if (!formula && value == null) return [];
    return [{
      sheetName: sheet.name,
      address: XLSX.utils.encode_cell({ r, c }),
      value: formula ? null : value,
      ...(formula && { formula }),
    }];
  }));

const preserveSheetIds = (nextSheets: Sheet[], previousSheets: Sheet[]): Sheet[] => {
  const previousByName = new Map(previousSheets.map((sheet) => [sheet.name.toLocaleLowerCase("ru-RU"), sheet]));
  return nextSheets.map((sheet, index) => {
    const previous = previousByName.get(sheet.name.toLocaleLowerCase("ru-RU"));
    return previous?.id
      ? { ...sheet, id: previous.id, order: previous.order ?? index, status: previous.status }
      : sheet;
  });
};

export default function CalcPage() {
  const workbookRef = useRef<WorkbookInstance>(null);
  const workbookReadyRef = useRef<{ version: number; resolve: () => void } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const updatingMetricsRef = useRef(false);
  const [sheets, setSheets] = useState<Sheet[]>(emptySheets);
  const [workbookVersion, setWorkbookVersion] = useState(0);
  const [bindings, setBindings] = useState<MetricBinding[]>([]);
  const [savedSheets, setSavedSheets] = useState<CalcSheetSummary[]>([]);
  const [savedSheetsStatus, setSavedSheetsStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadingInitialSheets, setLoadingInitialSheets] = useState(true);
  const [openingSheet, setOpeningSheet] = useState(false);
  const [metrics, setMetrics] = useState<CalcMetricDefinition[]>([]);
  const [metricOptions, setMetricOptions] = useState<CalcMetricOptions>({ pools: [], investors: [] });
  const [currentId, setCurrentId] = useState<number>();
  const [canEdit, setCanEdit] = useState(true);
  const [accessLevel, setAccessLevel] = useState<CalcAccessLevel>("owner");
  const [canManageAccess, setCanManageAccess] = useState(true);
  const [accessRules, setAccessRules] = useState<CalcSheetAccessRule[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [selectedAccessLevel, setSelectedAccessLevel] = useState<"edit" | "formulas" | "view">("view");
  const [investorCalculations, setInvestorCalculations] = useState<InvestorCalculation[]>([]);
  const [investorReportBindings, setInvestorReportBindings] = useState<InvestorReportBinding[]>([]);
  const [reportTargetType, setReportTargetType] = useState<InvestorReportTargetType>("investor");
  const [reportTargetId, setReportTargetId] = useState("");
  const [reportField, setReportField] = useState<InvestorReportCellField>("investment");
  const [calculationName, setCalculationName] = useState("");
  const [calculationPoolId, setCalculationPoolId] = useState("");
  const [calculationField, setCalculationField] = useState<InvestorCalculationField>("fullName");
  const [calculationFields, setCalculationFields] = useState<InvestorCalculation["fields"]>({});
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [name, setName] = useState("Новая таблица");
  const [isShared, setIsShared] = useState(false);
  const [metricCode, setMetricCode] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [poolId, setPoolId] = useState("");
  const [investorId, setInvestorId] = useState("");
  const [insertMode, setInsertMode] = useState<"value" | "series">("value");
  const [groupBy, setGroupBy] = useState<"day" | "month">("month");
  const [working, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [aiAnalysis, setAiAnalysis] = useState<CalcFormulaAnalysis>();
  const [aiWorkbookScope, setAiWorkbookScope] = useState<"" | "pool" | "investors">("");
  const [aiTargetId, setAiTargetId] = useState("");
  const [selectedAiSuggestions, setSelectedAiSuggestions] = useState<Set<string>>(new Set());
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiOmittedCells, setAiOmittedCells] = useState(0);
  const [verificationHistory, setVerificationHistory] = useState<WorkbookVerificationRun[]>([]);
  const [sourceWorkbook, setSourceWorkbook] = useState<SourceWorkbook>();
  const [exactRecalculation, setExactRecalculation] = useState<CalcWorkbookRecalculation>();

  const selectedMetric = useMemo(() => metrics.find((x) => x.code === metricCode), [metrics, metricCode]);
  const templateCode = selectedMetric?.code ?? "код_показателя";
  const busy = working || openingSheet || savedSheetsStatus === "loading" || aiAnalyzing;
  const workbookSheets = useMemo(() => sheets.map(toSparseSheet), [sheets]);
  const reportTargets = reportTargetType === "investor" ? metricOptions.investors : metricOptions.pools;
  const aiReportTarget = useMemo(() => {
    if (!aiWorkbookScope || !aiTargetId) return undefined;
    const targets = aiWorkbookScope === "pool" ? metricOptions.pools : metricOptions.investors;
    const target = targets.find((item) => item.id.toString() === aiTargetId);
    if (!target) return undefined;
    return {
      type: aiWorkbookScope === "pool" ? "pool" as const : "investor" as const,
      id: target.id,
      name: target.name,
    };
  }, [aiTargetId, aiWorkbookScope, metricOptions.investors, metricOptions.pools]);
  const activeReportBindings = bindingsForSheets(investorReportBindings, sheets);
  const calculatedInvestors = useMemo(
    () => calculateInvestors(sheets, investorCalculations),
    [sheets, investorCalculations],
  );
  const latestVerification = verificationHistory[0];

  const handleWorkbookChange = useCallback((nextSheets: Sheet[]) => {
    const pending = workbookReadyRef.current;
    if (pending && pending.version !== workbookVersion) return;
    setSheets(nextSheets);
    if (pending) {
      workbookReadyRef.current = null;
      pending.resolve();
    }
  }, [workbookVersion]);

  const replaceWorkbook = (nextSheets: Sheet[]): Promise<void> => {
    const version = workbookVersion + 1;
    const ready = new Promise<void>((resolve) => {
      workbookReadyRef.current = { version, resolve };
    });
    setSheets(nextSheets);
    setWorkbookVersion(version);
    return ready;
  };

  const reloadList = async (signal?: AbortSignal) => {
    setSavedSheetsStatus("loading");
    try {
      const items = await calcService.list(signal);
      if (signal?.aborted) return;
      setSavedSheets(items);
      setSavedSheetsStatus("ready");
      return items;
    } catch {
      if (!signal?.aborted) setSavedSheetsStatus("error");
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void reloadList(controller.signal).then((items) => {
      if (controller.signal.aborted) return;
      setLoadingInitialSheets(false);
      if (items?.length) void openSheet(items[0].id, controller.signal);
    });
    return () => controller.abort();
    // При входе открываем последний сохранённый документ с его сохранёнными параметрами.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    Promise.all([calcService.options().then(setMetricOptions), EmployeeService.getEmployees({ page: 1, pageSize: 200 })
      .then((page) => setEmployees(page.items)), calcService.catalog().then((items) => {
      setMetrics(items);
      setMetricCode(items[0]?.code ?? "");
    })]).catch(() => setMessage((current) => current || "Не удалось загрузить данные конструктора"));
  }, []);

  useEffect(() => {
    // Результат ИИ относится к конкретному периоду и выбранным объектам.
    // После смены фильтра старые координаты нельзя применять как актуальные.
    setAiAnalysis(undefined);
    setSelectedAiSuggestions(new Set());
  }, [from, to, aiTargetId, aiWorkbookScope]);

  useEffect(() => {
    const resizeWorkbook = () => window.dispatchEvent(new Event("resize"));
    const frame = window.requestAnimationFrame(resizeWorkbook);
    const timer = window.setTimeout(resizeWorkbook, 120);
    if (!isFullscreen) return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
    const close = (event: KeyboardEvent) => event.key === "Escape" && setIsFullscreen(false);
    window.addEventListener("keydown", close);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener("keydown", close);
    };
  }, [isFullscreen]);

  const serialize = (currentSheets: Sheet[] = sheets) => JSON.stringify({
    version: 5,
    sheets: currentSheets.map(toSparseSheet),
    bindings: bindingsForSheets(bindings, currentSheets),
    accessRules,
    investorCalculations,
    investorReportBindings: bindingsForSheets(investorReportBindings, currentSheets),
    verificationHistory: verificationHistory.slice(0, 20),
    ...(sourceWorkbook && { sourceWorkbook }),
  } satisfies CalcDocument);

  const save = async () => {
    if (!canEdit) return;
    // onChange у таблицы приходит асинхронно, поэтому перед сохранением берём
    // актуальный снимок напрямую из Workbook, а не из предыдущего React state.
    const currentSheets = workbookRef.current?.getAllSheets() ?? sheets;
    setSheets(currentSheets);
    const content = serialize(currentSheets);
    if (new Blob([content]).size > MAX_DOCUMENT_BYTES) {
      setMessage("Таблица слишком большая для сохранения. Максимальный размер — 25 МБ");
      return;
    }
    setBusy(true);
    try {
      const request = { name, content, isShared };
      const result = currentId ? await calcService.update(currentId, request) : await calcService.create(request);
      setCurrentId(result.id);
      setSavedSheets((items) => [result, ...items.filter((item) => item.id !== result.id)]);
      setMessage("Таблица сохранена");
      await reloadList();
    } catch (error) {
      setMessage(requestErrorMessage(error, "Не удалось сохранить таблицу"));
    } finally { setBusy(false); }
  };

  const openSheet = async (id: number, signal?: AbortSignal) => {
    setOpeningSheet(true);
    setMessage("Загружаем таблицу…");
    try {
      const result = await calcService.get(id, signal);
      if (signal?.aborted) return;
      const document = parseDocument(result.content);
      setCurrentId(result.id);
      setName(result.name);
      setIsShared(result.isShared);
      setCanEdit(result.canEdit);
      setAccessLevel(result.accessLevel ?? (result.canEdit ? "owner" : "view"));
      setCanManageAccess(result.canManageAccess ?? false);
      setBindings(document.bindings);
      setAccessRules(document.accessRules);
      setInvestorCalculations(document.investorCalculations);
      setInvestorReportBindings(document.investorReportBindings);
      setVerificationHistory(document.verificationHistory);
      setSourceWorkbook(document.sourceWorkbook);
      setExactRecalculation(document.sourceWorkbook?.engine ? {
        workbookBase64: "",
        engine: document.sourceWorkbook.engine,
        formulaCount: document.sourceWorkbook.formulaCount ?? 0,
        errorCount: document.sourceWorkbook.errorCount ?? 0,
        externalLinkCount: document.sourceWorkbook.externalLinkCount ?? 0,
        warnings: document.sourceWorkbook.warnings ?? [],
      } : undefined);
      setAiAnalysis(undefined);
      setSelectedAiSuggestions(new Set());
      setReportTargetId("");
      const ready = replaceWorkbook(document.sheets);
      setMessage(document.bindings.length
        ? "Таблица открыта. Обновляем показатели WayPay…"
        : result.canEdit ? "Таблица открыта" : "Открыт общий документ — только просмотр");
      await ready;
      if (!signal?.aborted && workbookRef.current && document.bindings.length) {
        await refreshMetrics(document.bindings, true, result.canEdit, document.investorReportBindings, document.sourceWorkbook);
      }
    } catch (error) {
      if (signal?.aborted) return;
      if (isAxiosError(error) && error.response?.status === 404) {
        setSavedSheets((items) => items.filter((item) => item.id !== id));
        setMessage("Таблица не найдена или доступ к ней закрыт");
      } else {
        setMessage("Не удалось открыть таблицу");
      }
    } finally {
      if (!signal?.aborted) setOpeningSheet(false);
    }
  };

  const createNew = () => {
    const next = emptySheets();
    setCurrentId(undefined);
    setName("Новая таблица");
    setIsShared(false);
    setCanEdit(true);
    setAccessLevel("owner");
    setCanManageAccess(true);
    setAccessRules([]);
    setInvestorCalculations([]);
    setInvestorReportBindings([]);
    setVerificationHistory([]);
    setSourceWorkbook(undefined);
    setExactRecalculation(undefined);
    setAiAnalysis(undefined);
    setSelectedAiSuggestions(new Set());
    setReportTargetId("");
    setCalculationFields({});
    setCalculationName("");
    setBindings([]);
    setSheets(next);
    setWorkbookVersion((version) => version + 1);
  };

  const deleteSheet = async () => {
    if (!currentId || !canManageAccess || !window.confirm(`Удалить таблицу «${name}»?`)) return;
    setBusy(true);
    try {
      await calcService.remove(currentId);
      createNew();
      setSavedSheets((items) => items.filter((item) => item.id !== currentId));
      await reloadList();
      setMessage("Таблица удалена");
    } catch (error) {
      setMessage(requestErrorMessage(error, "Не удалось удалить таблицу"));
    } finally {
      setBusy(false);
    }
  };

  const metricQuery = (): CalcMetricQuery => ({
    code: metricCode,
    ...(from && { from }), ...(to && { to }),
    ...(poolId && { poolId: Number(poolId) }),
    ...(investorId && { investorId: Number(investorId) }),
  });

  const writeSeries = (series: CalcMetricSeries, sheetId: string, row: number, column: number) => {
    const values = [
      ["Период", `${series.name}, ${series.unit}`],
      ...series.points.map((point) => [point.label, point.value]),
    ];
    updatingMetricsRef.current = true;
    workbookRef.current?.setCellValuesByRange(values, {
      row: [row, row + values.length - 1],
      column: [column, column + 1],
    }, { id: sheetId });
    workbookRef.current?.setCellFormatByRange("bl", 1, {
      row: [row, row], column: [column, column + 1],
    }, { id: sheetId });
    workbookRef.current?.setCellFormatByRange("bg", "#eaf8f8", {
      row: [row, row], column: [column, column + 1],
    }, { id: sheetId });
    updatingMetricsRef.current = false;
    return values.length;
  };

  const recalculateExactly = async (currentSheets: Sheet[], source: SourceWorkbook) => {
    const result = await calcService.recalculateWorkbook(
      sourceWorkbookFile(source),
      workbookCellUpdates(currentSheets),
    );
    const bytes = base64ToBytes(result.workbookBase64);
    const recalculatedSheets = preserveSheetIds(await xlsxToSheets(bytes.buffer), currentSheets);
    const updatedSource: SourceWorkbook = {
      ...source,
      contentBase64: result.workbookBase64,
      recalculatedAt: new Date().toISOString(),
      engine: result.engine,
      formulaCount: result.formulaCount,
      errorCount: result.errorCount,
      externalLinkCount: result.externalLinkCount,
      warnings: result.warnings,
    };
    setSourceWorkbook(updatedSource);
    setExactRecalculation(result);
    return { sheets: recalculatedSheets, source: updatedSource, result };
  };

  const insertMetric = async () => {
    const selection = workbookRef.current?.getSelection()?.[0];
    const activeSheet = workbookRef.current?.getSheet();
    if (!selection || !activeSheet?.id) return setMessage("Сначала выберите ячейку");
    if (selectedMetric?.requiresInvestor && !investorId) return setMessage("Для этого показателя выберите инвестора");
    if (insertMode === "series" && (!from || !to)) return setMessage("Для отчёта укажите даты начала и окончания");
    setBusy(true);
    try {
      const row = selection.row[0];
      const column = selection.column[0];
      let binding: MetricBinding;
      if (insertMode === "series") {
        const series = await calcService.metricSeries({
          ...metricQuery(), from, to, groupBy,
        });
        const rowCount = writeSeries(series, activeSheet.id, row, column);
        binding = {
          ...metricQuery(), from, to, groupBy, mode: "series", rowCount,
          sheetId: activeSheet.id, row, column, label: series.name,
        };
      } else {
        const metric = await calcService.metric(metricQuery());
        updatingMetricsRef.current = true;
        workbookRef.current?.setCellValue(row, column, metric.value, { id: activeSheet.id });
        updatingMetricsRef.current = false;
        binding = {
          ...metricQuery(), mode: "value", sheetId: activeSheet.id,
          row, column, label: metric.name, rowCount: 1,
        };
      }
      setBindings((old) => [...old.filter((x) => !(x.sheetId === binding.sheetId && x.row === row && x.column === column)), binding]);
      setSheets(workbookRef.current?.getAllSheets() ?? sheets);
      setMessage(insertMode === "series" ? `${binding.label}: отчёт сформирован` : `${binding.label} добавлен в выбранную ячейку`);
    } catch (error) { setMessage(requestErrorMessage(error, "Не удалось получить показатель")); }
    finally { setBusy(false); }
  };

  const refreshMetrics = async (
    items: MetricBinding[] = bindings,
    automatic = false,
    editable = canEdit,
    reportItems: InvestorReportBinding[] = investorReportBindings,
    source: SourceWorkbook | undefined = sourceWorkbook,
  ) => {
    if (!items.length) return;
    const workbook = workbookRef.current;
    if (!workbook) return;
    const availableBindings = bindingsForSheets(items, workbook.getAllSheets());
    if (availableBindings.length !== items.length) setBindings(availableBindings);
    if (!availableBindings.length) {
      setMessage("В таблице нет привязок к доступным листам");
      return;
    }
    setBusy(true);
    try {
      const updatedBindings = [...availableBindings];
      for (let index = 0; index < availableBindings.length; index += 1) {
        const binding = availableBindings[index];
        const { sheetId, row, column, mode, groupBy: bindingGroup } = binding;
        const followsConstructorFilters = binding.source === "template" || binding.source === "ai";
        const bindingFrom = followsConstructorFilters ? from || binding.from : binding.from;
        const bindingTo = followsConstructorFilters ? to || binding.to : binding.to;
        const query: CalcMetricQuery = {
          code: binding.code,
          ...(bindingFrom && { from: bindingFrom }),
          ...(bindingTo && { to: bindingTo }),
          ...(binding.poolId && { poolId: binding.poolId }),
          ...(binding.investorId && { investorId: binding.investorId }),
        };
        if (mode === "series") {
          if (!query.from || !query.to) throw new Error("Для отчёта укажите даты «С» и «По»");
          const series = await calcService.metricSeries({
            ...query, from: query.from, to: query.to, groupBy: bindingGroup ?? "month",
          });
          const rowCount = writeSeries(series, sheetId, row, column);
          updatedBindings[index] = { ...binding, ...query, rowCount };
        } else {
          const metric = await calcService.metric(query);
          updatingMetricsRef.current = true;
          workbookRef.current?.setCellValue(row, column, metric.value, { id: sheetId });
          updatingMetricsRef.current = false;
          updatedBindings[index] = { ...binding, ...query };
        }
      }
      setBindings(updatedBindings);
      let currentSheets = workbookRef.current?.getAllSheets() ?? sheets;
      let exactText = source ? "Точный серверный пересчёт не выполнен" : "Исходный XLSX не сохранён — используется браузерный пересчёт";
      if (source) {
        try {
          const exact = await recalculateExactly(currentSheets, source);
          currentSheets = exact.sheets;
          exactText = exact.result.errorCount > 0
            ? `LibreOffice пересчитал книгу, формульных ошибок: ${exact.result.errorCount}`
            : `Точный пересчёт выполнен через ${exact.result.engine}`;
          void replaceWorkbook(currentSheets);
        } catch (error) {
          setExactRecalculation(undefined);
          exactText = requestErrorMessage(error, "Точный серверный пересчёт недоступен");
        }
      }
      setSheets(currentSheets);
      const verification = verifyWorkbook(
        currentSheets,
        updatedBindings.map((binding) => ({
          sheetId: binding.sheetId,
          row: binding.row,
          column: binding.column,
          label: binding.label,
          mode: binding.mode,
        })),
        bindingsForSheets(reportItems, currentSheets).map((binding) => ({
          sheetId: binding.sheetId,
          row: binding.row,
          column: binding.column,
          label: investorReportFieldLabels[binding.field],
        })),
      );
      setVerificationHistory((history) => [verification, ...history].slice(0, 20));
      const verificationText = verification.status === "passed"
        ? "Расчёт проверен"
        : verification.status === "warning"
          ? `Расчёт выполнен с предупреждениями: ${verification.warningCount}`
          : `Расчёт не прошёл проверку: ошибок ${verification.errorCount}`;
      setMessage(automatic
        ? `${editable ? "Таблица открыта" : "Открыт общий документ — только просмотр"}. Показатели обновлены: ${availableBindings.length}. ${exactText}. ${verificationText}`
        : `Обновлено показателей: ${availableBindings.length}. ${exactText}. ${verificationText}`);
    } catch (error) {
      setMessage(requestErrorMessage(error, automatic
        ? "Таблица открыта, но показатели WayPay обновить не удалось"
        : "Не все показатели удалось обновить"));
    }
    finally {
      updatingMetricsRef.current = false;
      setBusy(false);
    }
  };

  const runVerification = () => {
    const currentSheets = workbookRef.current?.getAllSheets() ?? sheets;
    const verification = verifyWorkbook(
      currentSheets,
      bindings.map((binding) => ({
        sheetId: binding.sheetId,
        row: binding.row,
        column: binding.column,
        label: binding.label,
        mode: binding.mode,
      })),
      bindingsForSheets(investorReportBindings, currentSheets).map((binding) => ({
        sheetId: binding.sheetId,
        row: binding.row,
        column: binding.column,
        label: investorReportFieldLabels[binding.field],
      })),
    );
    setSheets(currentSheets);
    setVerificationHistory((history) => [verification, ...history].slice(0, 20));
    setMessage(verification.status === "passed"
      ? `Расчёт проверен: формул ${verification.formulaCount}, ошибок нет`
      : verification.status === "warning"
        ? `Расчёт выполнен с предупреждениями: ${verification.warningCount}`
        : `Расчёт не прошёл проверку: ошибок ${verification.errorCount}`);
  };

  const runExactRecalculation = async () => {
    if (!sourceWorkbook) {
      setMessage("Для точного пересчёта сначала импортируйте исходный файл .xlsx");
      return;
    }
    setBusy(true);
    setMessage("LibreOffice пересчитывает исходную Excel-книгу…");
    try {
      const currentSheets = workbookRef.current?.getAllSheets() ?? sheets;
      const exact = await recalculateExactly(currentSheets, sourceWorkbook);
      setSheets(exact.sheets);
      void replaceWorkbook(exact.sheets);
      const verification = verifyWorkbook(
        exact.sheets,
        bindings.map((binding) => ({
          sheetId: binding.sheetId,
          row: binding.row,
          column: binding.column,
          label: binding.label,
          mode: binding.mode,
        })),
        bindingsForSheets(investorReportBindings, exact.sheets).map((binding) => ({
          sheetId: binding.sheetId,
          row: binding.row,
          column: binding.column,
          label: investorReportFieldLabels[binding.field],
        })),
      );
      setVerificationHistory((history) => [verification, ...history].slice(0, 20));
      setMessage(exact.result.errorCount > 0
        ? `Книга пересчитана через ${exact.result.engine}, но остались формульные ошибки: ${exact.result.errorCount}`
        : `Точный пересчёт завершён: ${exact.result.formulaCount} формул, ошибок нет. Нажмите «Сохранить»`);
    } catch (error) {
      setExactRecalculation(undefined);
      setMessage(requestErrorMessage(error, "Не удалось выполнить точный пересчёт Excel"));
    } finally {
      setBusy(false);
    }
  };

  const analyzeWithAi = async () => {
    if (!canEdit) return;
    if (!aiWorkbookScope || !aiReportTarget) {
      setMessage(aiWorkbookScope === "pool"
        ? "Выберите пул, для которого используется этот Excel"
        : aiWorkbookScope === "investors"
          ? "Выберите инвестора, расчёт которого нужно перенести"
          : "Укажите, Excel считает пул или отдельного инвестора");
      return;
    }
    const currentSheets = workbookRef.current?.getAllSheets() ?? sheets;
    const prepared = workbookForAi(currentSheets);
    if (!prepared.request.sheets.some((sheet) => sheet.cells.length)) {
      setMessage("В таблице нет данных для ИИ-анализа");
      return;
    }
    setAiAnalyzing(true);
    setAiAnalysis(undefined);
    setSelectedAiSuggestions(new Set());
    setAiOmittedCells(prepared.omitted);
    setMessage("Нейросеть анализирует формулы и структуру Excel…");
    try {
      const result = await calcService.analyzeTemplate({
        ...prepared.request,
        workbookScope: aiWorkbookScope,
        metricContext: {
          ...(from && { from }),
          ...(to && { to }),
          ...(aiReportTarget.type === "pool"
            ? { poolId: aiReportTarget.id, poolName: aiReportTarget.name }
            : { investorId: aiReportTarget.id, investorName: aiReportTarget.name }),
        },
        reportTarget: aiReportTarget,
      });
      setAiAnalysis(result);
      setSelectedAiSuggestions(new Set([
        ...result.metricBindings.filter((item) => item.confidence === "high").map(aiMetricSuggestionKey),
        ...result.reportBindings.filter((item) => item.confidence === "high").map(aiReportSuggestionKey),
      ]));
      setMessage(`ИИ-анализ завершён: найдено привязок ${result.metricBindings.length + result.reportBindings.length}`);
    } catch (error) {
      setMessage(requestErrorMessage(error, "Не удалось проанализировать Excel через нейросеть"));
    } finally {
      setAiAnalyzing(false);
    }
  };

  const applyAiAnalysis = async () => {
    if (!aiAnalysis || !canEdit) return;
    const nextMetricBindings = [...bindings];
    let skippedMetrics = 0;
    const selectedMetrics = aiAnalysis.metricBindings.filter((suggestion) =>
      selectedAiSuggestions.has(aiMetricSuggestionKey(suggestion)));
    selectedMetrics.forEach((suggestion) => {
      const metric = metrics.find((item) => item.code === suggestion.code);
      if (!metric || (metric.requiresInvestor && !investorId)) {
        skippedMetrics += 1;
        return;
      }
      const binding: MetricBinding = {
        code: suggestion.code,
        sheetId: suggestion.sheetId,
        row: suggestion.row,
        column: suggestion.column,
        label: metric.name,
        mode: suggestion.mode,
        groupBy: suggestion.groupBy,
        rowCount: 1,
        source: "ai",
        ...((suggestion.from ?? from) && { from: suggestion.from ?? from }),
        ...((suggestion.to ?? to) && { to: suggestion.to ?? to }),
        ...(poolId && { poolId: Number(poolId) }),
        ...(investorId && { investorId: Number(investorId) }),
      };
      const duplicate = nextMetricBindings.findIndex((item) =>
        item.sheetId === binding.sheetId && item.row === binding.row && item.column === binding.column);
      if (duplicate >= 0) nextMetricBindings[duplicate] = binding;
      else nextMetricBindings.push(binding);
    });

    const selectedReports = aiAnalysis.reportBindings.filter((suggestion) =>
      selectedAiSuggestions.has(aiReportSuggestionKey(suggestion)));
    const reportSuggestionsToApply = canManageAccess && aiReportTarget ? selectedReports : [];
    const appliedReports = reportSuggestionsToApply.length;
    if (appliedReports > 0) {
      setInvestorReportBindings((old) => {
        const next = [...old];
        reportSuggestionsToApply.forEach((suggestion) => {
          const binding: InvestorReportBinding = {
            targetType: aiReportTarget!.type,
            targetId: aiReportTarget!.id,
            field: suggestion.field,
            sheetId: suggestion.sheetId,
            row: suggestion.row,
            column: suggestion.column,
          };
          const key = investorReportBindingKey(binding);
          const duplicate = next.findIndex((item) => investorReportBindingKey(item) === key);
          if (duplicate >= 0) next[duplicate] = binding;
          else next.push(binding);
        });
        return next;
      });
    }

    setBindings(nextMetricBindings);
    if (selectedMetrics.length - skippedMetrics > 0) {
      await refreshMetrics(nextMetricBindings, false, true);
    }
    const reportNote = aiAnalysis.reportBindings.length > 0 && !aiReportTarget
      ? " Выберите инвестора или пул и запустите анализ ещё раз, чтобы найти именно его итоговые ячейки."
      : appliedReports ? ` Привязано итогов к отчёту: ${appliedReports}.` : "";
    const notSelected = aiAnalysis.metricBindings.length + aiAnalysis.reportBindings.length - selectedAiSuggestions.size;
    const metricNote = skippedMetrics ? ` Пропущено показателей: ${skippedMetrics} — выберите нужного инвестора.` : "";
    const selectionNote = notSelected > 0 ? ` Не применено сомнительных или отключённых привязок: ${notSelected}.` : "";
    setMessage(`ИИ-настройка применена. Нажмите «Сохранить».${reportNote}${metricNote}${selectionNote}`);
  };

  const toggleAiSuggestion = (key: string) => setSelectedAiSuggestions((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const exportXlsx = async () => {
    if (sourceWorkbook) {
      setBusy(true);
      setMessage("Пересчитываем исходный Excel перед экспортом…");
      try {
        const currentSheets = workbookRef.current?.getAllSheets() ?? sheets;
        const exact = await recalculateExactly(currentSheets, sourceWorkbook);
        setSheets(exact.sheets);
        void replaceWorkbook(exact.sheets);
        downloadWorkbookBase64(exact.result.workbookBase64, sourceWorkbook.fileName);
        setMessage(`Excel пересчитан через ${exact.result.engine} и сохранён без замены исходной структуры`);
        return;
      } catch (error) {
        setMessage(`${requestErrorMessage(error, "Точный экспорт недоступен")}. Создан совместимый резервный экспорт`);
      } finally {
        setBusy(false);
      }
    }
    const book = XLSX.utils.book_new();
    (workbookRef.current?.getAllSheets() ?? sheets).forEach((sheet) =>
      XLSX.utils.book_append_sheet(book, sheetToXlsx(sheet), sheet.name.slice(0, 31))
    );
    XLSX.writeFile(book, `${name || "WayPay"}.xlsx`);
  };

  const importXlsx = async (file?: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setMessage("Для совместимого и безопасного пересчёта загрузите файл .xlsx без макросов");
      return;
    }
    if (file.size > MAX_SOURCE_WORKBOOK_BYTES) {
      setMessage("Excel-файл больше 8 МБ. Уменьшите книгу или удалите лишние изображения");
      return;
    }
    setBusy(true);
    setMessage("Импортируем Excel…");
    try {
      const buffer = await file.arrayBuffer();
      const storedSource: SourceWorkbook = {
        fileName: file.name,
        contentBase64: arrayBufferToBase64(buffer),
        importedAt: new Date().toISOString(),
      };
      const next = await xlsxToSheets(buffer);
      const importedCells = next.reduce((total, sheet) => total +
        (sheet.data ?? []).reduce((sheetTotal, row) => sheetTotal +
          (row ?? []).filter(Boolean).length, 0), 0);
      if (!importedCells) {
        setMessage("В Excel-файле не найдено заполненных ячеек");
        return;
      }
      const detection = detectTemplateVariables(next, metrics, metricOptions, {
        ...(from && { from }),
        ...(to && { to }),
        groupBy,
      });
      const ready = replaceWorkbook(next);
      setBindings(detection.bindings);
      setInvestorReportBindings([]);
      setVerificationHistory([]);
      setSourceWorkbook(storedSource);
      setExactRecalculation(undefined);
      setAiAnalysis(undefined);
      setSelectedAiSuggestions(new Set());
      setReportTargetId("");
      const details = [
        `Excel импортирован: ${next.length} листов, ${importedCells} заполненных ячеек`,
        detection.bindings.length ? `переменных WayPay: ${detection.bindings.length}` : "",
        detection.unknown.length ? `неизвестных переменных: ${detection.unknown.length}` : "",
        detection.issues[0] ?? "",
      ].filter(Boolean).join(" · ");
      setMessage(details);
      await ready;
      if (detection.bindings.length && !detection.unknown.length && !detection.issues.length) {
        await refreshMetrics(detection.bindings, true, true, [], storedSource);
      }
    } catch (error) {
      const details = error instanceof Error ? error.message : "неизвестная ошибка";
      setMessage(`Не удалось импортировать Excel: ${details}`);
    } finally {
      setBusy(false);
    }
  };

  const addAccessRule = () => {
    const employeeId = Number(selectedEmployeeId);
    const employee = employees.find((item) => item.id === employeeId);
    if (!employee) return setMessage("Выберите сотрудника");
    setAccessRules((old) => [
      ...old.filter((rule) => rule.employeeId !== employeeId),
      { employeeId, employeeName: employee.fullName, level: selectedAccessLevel, sheetIds: sheets.map((sheet) => sheet.id).filter(Boolean) as string[] },
    ]);
    setSelectedEmployeeId("");
  };

  const bindInvestorReportCell = () => {
    if (!canManageAccess) return;

    const target = reportTargets.find((item) => item.id.toString() === reportTargetId);
    if (!target) return setMessage("Выберите инвестора или пул для отчёта");

    const workbook = workbookRef.current;
    const selection = workbook?.getSelection();
    const sheetId = workbook?.getSheet()?.id;
    const [row, rowEnd] = selection?.[0]?.row ?? [];
    const [column, columnEnd] = selection?.[0]?.column ?? [];
    if (!sheetId || selection?.length !== 1 ||
      !Number.isInteger(row) || row < 0 || row !== rowEnd ||
      !Number.isInteger(column) || column < 0 || column !== columnEnd) {
      return setMessage("Выделите одну ячейку в таблице");
    }

    const binding: InvestorReportBinding = {
      targetType: reportTargetType, targetId: target.id, field: reportField, sheetId, row, column,
    };
    const key = investorReportBindingKey(binding);
    setInvestorReportBindings((items) => [...items.filter((item) => investorReportBindingKey(item) !== key), binding]);
    setMessage("Ячейка привязана к отчёту. Нажмите «Сохранить»");
  };

  const removeInvestorReportBinding = (key: string) => {
    setInvestorReportBindings((items) => items.filter((item) => investorReportBindingKey(item) !== key));
    setMessage("Привязка к отчёту удалена. Нажмите «Сохранить»");
  };

  const bindCalculationField = () => {
    const selection = workbookRef.current?.getSelection()?.[0];
    const activeSheet = workbookRef.current?.getSheet();
    if (!selection || !activeSheet?.id) return setMessage("Выберите диапазон в таблице");
    const rowStart = finiteIndex(selection.row?.[0]);
    const columnStart = finiteIndex(selection.column?.[0]);
    const binding: CellRangeBinding = {
      sheetId: activeSheet.id,
      rowStart,
      rowEnd: finiteIndex(selection.row?.[1], rowStart),
      columnStart,
      columnEnd: finiteIndex(selection.column?.[1], columnStart),
    };
    setCalculationFields((old) => ({ ...old, [calculationField]: binding }));
    setMessage("Диапазон привязан к переменной");
  };

  const saveInvestorCalculation = () => {
    if (!calculationName.trim() && !calculationFields.fullName) return setMessage("Укажите название карточки или привяжите ФИО");
    if (!calculationFields.investment && !calculationFields.profit) return setMessage("Привяжите инвестиции или прибыль");
    setInvestorCalculations((old) => [...old, {
      id: createSheetId(),
      name: calculationName.trim() || "Расчётный инвестор",
      ...(calculationPoolId && { poolId: Number(calculationPoolId) }),
      fields: calculationFields,
    }]);
    setCalculationName("");
    setCalculationPoolId("");
    setCalculationFields({});
    const selectedPool = metricOptions.pools.find((pool) => pool.id === Number(calculationPoolId));
    setMessage(selectedPool
      ? `Карточка создана и привязана к пулу «${selectedPool.name}». Нажмите «Сохранить»`
      : "Карточка создана без привязки к пулу. Нажмите «Сохранить»");
  };

  const changeCalculationPool = (calculationId: string, value: string) => {
    const nextPoolId = value ? Number(value) : undefined;
    setInvestorCalculations((old) => old.map((calculation) => calculation.id === calculationId
      ? { ...calculation, poolId: nextPoolId }
      : calculation));
    const pool = metricOptions.pools.find((item) => item.id === nextPoolId);
    setMessage(pool
      ? `Расчёт привязан к пулу «${pool.name}». Нажмите «Сохранить»`
      : "Привязка расчёта к пулу удалена. Нажмите «Сохранить»");
  };

  if (loadingInitialSheets) {
    return <Page $fullscreen={false}>
      <Notice role="status">Загружаем сохранённые таблицы…</Notice>
    </Page>;
  }

  return <Page $fullscreen={isFullscreen}>
    {!isFullscreen && <Header>
      <div><Title>Конструктор</Title><Subtitle>Таблицы, формулы и актуальные показатели WayPay</Subtitle></div>
      <Actions>
        <Button onClick={createNew} disabled={busy}>Новая</Button>
        <Button onClick={() => fileRef.current?.click()} disabled={busy}>Импорт XLSX</Button>
        <Button onClick={() => void exportXlsx()} disabled={busy}>Экспорт XLSX</Button>
        <Button onClick={() => setIsFullscreen((value) => !value)}>{isFullscreen ? "Выйти из полного экрана" : "На весь экран"}</Button>
        <DangerButton onClick={deleteSheet} disabled={busy || !currentId || !canManageAccess}>Удалить</DangerButton>
        <PrimaryButton onClick={save} disabled={busy || !canEdit}>{busy ? "Подождите…" : "Сохранить"}</PrimaryButton>
        <input ref={fileRef} hidden type="file" accept=".xlsx" onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          void importXlsx(file);
        }} />
      </Actions>
    </Header>}
    {isFullscreen && <FullscreenExitButton onClick={() => setIsFullscreen(false)}>Выйти из полного экрана</FullscreenExitButton>}
    {!isFullscreen && message && <Notice role="status">{message}</Notice>}
    {!isFullscreen && <DocumentBar>
      <Input value={name} onChange={(e) => setName(e.target.value)} disabled={openingSheet || !canManageAccess} aria-label="Название таблицы" />
      <label><input type="checkbox" checked={isShared} disabled={openingSheet || !canManageAccess} onChange={(e) => setIsShared(e.target.checked)} /> Доступна компании</label>
      <SavedSheetSelect>
        <CustomSelect
          value={currentId?.toString() ?? ""}
          placeholder={savedSheets.length ? "Открыть сохранённую…"
            : savedSheetsStatus === "loading" ? "Загружаем список…"
              : savedSheetsStatus === "error" ? "Список недоступен" : "Нет сохранённых таблиц"}
          disabled={busy || savedSheetsStatus === "loading" || !savedSheets.length}
          dropdownInPortal
          onChange={(e) => e.target.value && void openSheet(Number(e.target.value))}
          options={savedSheets.map((item) => ({
            value: item.id.toString(),
            label: `${item.name}${item.canEdit ? "" : " · общий"}`,
          }))}
        />
      </SavedSheetSelect>
      {savedSheetsStatus === "error" && <>
        <Hint role="status">Не удалось загрузить список таблиц</Hint>
        <Button onClick={() => void reloadList()} disabled={busy}>Повторить</Button>
      </>}
    </DocumentBar>}
    <Workspace $fullscreen={isFullscreen} inert={openingSheet || working}>
      <GridCard $fullscreen={isFullscreen}><Workbook
        key={workbookVersion}
        ref={workbookRef}
        data={workbookSheets}
        onChange={handleWorkbookChange}
        lang="ru"
        allowEdit={canEdit}
        hooks={{
          beforeUpdateCell: (row, column, value) => {
            if (updatingMetricsRef.current) return true;
            if (accessLevel === "formulas") {
              const current = workbookRef.current?.getCellsByRange({ row: [row, row], column: [column, column] })?.[0]?.[0];
              if (!value?.f && !current?.f) {
                setMessage("Для вас разрешено изменять только формулы");
                return false;
              }
            }
            const sheetId = workbookRef.current?.getSheet()?.id;
            const managed = bindings.some((x) => {
              if (x.sheetId !== sheetId) return false;
              if (x.mode === "series") {
                return row >= x.row && row < x.row + (x.rowCount ?? 1) &&
                  column >= x.column && column <= x.column + 1;
              }
              return x.row === row && x.column === column;
            });
            if (managed) setMessage("Ячейка связана с показателем WayPay. Удалите привязку, чтобы изменить её вручную");
            return !managed;
          },
        }}
      /></GridCard>
      {!isFullscreen && <Panel>
        <PanelTitle>Показатели WayPay</PanelTitle>
        <Hint>Выберите ячейку и показатель. Значение придёт с сервера и сможет обновляться.</Hint>
        <TemplateHint>
          В Excel укажите <code>{`{${templateCode}}`}</code> для одного значения или <code>{`{${templateCode}_series}`}</code> для отчёта.
          Внутри скобок можно добавить фильтры <code>{";pool=Название;investor=Имя"}</code>.
          После импорта переменные заполнятся автоматически, период берётся из полей «С» и «По».
        </TemplateHint>
        <Label>Как устроен расчёт в Excel *</Label>
        <CustomSelect<"" | "pool" | "investors">
          value={aiWorkbookScope}
          placeholder="Выберите тип расчёта"
          dropdownInPortal
          onChange={(event) => {
            setAiWorkbookScope(event.target.value);
            setAiTargetId("");
          }}
          options={[
            { value: "pool", label: "Пул" },
            { value: "investors", label: "Отдельные инвесторы" },
          ]}
        />
        {aiWorkbookScope && <>
          <Label>{aiWorkbookScope === "pool" ? "Пул *" : "Инвестор *"}</Label>
          <CustomSelect
            value={aiTargetId}
            placeholder={aiWorkbookScope === "pool" ? "Выберите пул" : "Выберите инвестора"}
            dropdownInPortal
            onChange={(event) => setAiTargetId(event.target.value)}
            options={(aiWorkbookScope === "pool" ? metricOptions.pools : metricOptions.investors)
              .map((item) => ({ value: item.id.toString(), label: item.name }))}
          />
          <Hint>{aiWorkbookScope === "pool"
            ? "Вся книга будет считаться моделью выбранного пула. Название пула внутри Excel искать не нужно."
            : "ИИ найдёт строку выбранного инвестора и перенесёт его расчёт отдельно от остальных."}</Hint>
        </>}
        <PrimaryButton onClick={() => void analyzeWithAi()} disabled={busy || !canEdit || !aiReportTarget}>
          {aiAnalyzing ? "ИИ анализирует…" : "Настроить формулы с ИИ"}
        </PrimaryButton>
        <Hint>ИИ найдёт ячейки с данными WayPay и результаты формул. Перед применением покажет найденные привязки.</Hint>
        {aiAnalysis && <AiAnalysisBox>
          <strong>{aiAnalysis.summary}</strong>
          {aiOmittedCells > 0 && <AiWarning>
            Большая таблица: однотипных ячеек вне анализа — {aiOmittedCells}. Формулы и подписи получили приоритет.
          </AiWarning>}
          {aiAnalysis.metricBindings.length > 0 && <>
            <AiGroupTitle>Данные WayPay</AiGroupTitle>
            {aiAnalysis.metricBindings.map((suggestion, index) => {
              const metric = metrics.find((item) => item.code === suggestion.code);
              const sheet = sheets.find((item) => item.id === suggestion.sheetId);
              const key = aiMetricSuggestionKey(suggestion);
              return <AiSuggestion key={`metric-${index}`}>
                <AiSuggestionHeader>
                  <input type="checkbox" checked={selectedAiSuggestions.has(key)} onChange={() => toggleAiSuggestion(key)} />
                  <span><b>{metric?.name ?? suggestion.code}</b> · {sheet?.name ?? suggestion.sheetId}!
                    {XLSX.utils.encode_cell({ r: suggestion.row, c: suggestion.column })}</span>
                </AiSuggestionHeader>
                <small>{cleanAiReason(suggestion.reason, suggestion.row, suggestion.column)}
                  {suggestion.from && suggestion.to ? ` · период ${suggestion.from} — ${suggestion.to}` : ""}
                  {` · ${suggestion.confidence === "high" ? "высокая уверенность" : "нужно проверить"}`}</small>
              </AiSuggestion>;
            })}
          </>}
          {aiAnalysis.reportBindings.length > 0 && <>
            <AiGroupTitle>Результаты отчёта</AiGroupTitle>
            {aiAnalysis.reportBindings.map((suggestion, index) => {
              const sheet = sheets.find((item) => item.id === suggestion.sheetId);
              const key = aiReportSuggestionKey(suggestion);
              return <AiSuggestion key={`report-${index}`}>
                <AiSuggestionHeader>
                  <input type="checkbox" checked={selectedAiSuggestions.has(key)} onChange={() => toggleAiSuggestion(key)} />
                  <span><b>{investorReportFieldLabels[suggestion.field]}</b> · {sheet?.name ?? suggestion.sheetId}!
                    {XLSX.utils.encode_cell({ r: suggestion.row, c: suggestion.column })}</span>
                </AiSuggestionHeader>
                <small>{cleanAiReason(suggestion.reason, suggestion.row, suggestion.column)} · {suggestion.confidence === "high" ? "высокая уверенность" : "нужно проверить"}</small>
              </AiSuggestion>;
            })}
          </>}
          {aiAnalysis.warnings.map((warning, index) => <AiWarning key={index}>{warning}</AiWarning>)}
          {!aiAnalysis.metricBindings.length && !aiAnalysis.reportBindings.length &&
            <AiWarning>Надёжные привязки не найдены. Формулы можно настроить вручную.</AiWarning>}
          <Hint>Привязки с высокой уверенностью выбраны автоматически. Сомнительные включайте только после проверки ячейки.</Hint>
          <Button onClick={() => void applyAiAnalysis()} disabled={busy || !canEdit || !selectedAiSuggestions.size}>
            Применить выбранные привязки ({selectedAiSuggestions.size})
          </Button>
        </AiAnalysisBox>}
        <Label>Показатель</Label>
        <CustomSelect
          value={metricCode}
          dropdownInPortal
          onChange={(e) => setMetricCode(e.target.value)}
          options={metrics.map((item) => ({ value: item.code, label: `${item.name}, ${item.unit}` }))}
        />
        <Label>Результат</Label>
        <CustomSelect<"value" | "series">
          value={insertMode}
          dropdownInPortal
          onChange={(e) => setInsertMode(e.target.value)}
          options={[
            { value: "value", label: "Одно значение" },
            { value: "series", label: "Отчёт по периодам" },
          ]}
        />
        {insertMode === "series" && <>
          <Label>Группировка</Label>
          <CustomSelect<"day" | "month">
            value={groupBy}
            dropdownInPortal
            onChange={(e) => setGroupBy(e.target.value)}
            options={[
              { value: "month", label: "По месяцам" },
              { value: "day", label: "По дням" },
            ]}
          />
        </>}
        <TwoColumns>
          <div><Label>С</Label><CustomCalendar prefix="" value={from} onChange={setFrom} /></div>
          <div><Label>По</Label><CustomCalendar prefix="" value={to} onChange={setTo} /></div>
        </TwoColumns>
        <Label>Пул (необязательно)</Label>
        <CustomSelect
          value={poolId}
          placeholder="Вся компания"
          dropdownInPortal
          onChange={(e) => { setPoolId(e.target.value); setInvestorId(""); }}
          options={[
            { value: "", label: "Вся компания" },
            ...metricOptions.pools.map((item) => ({ value: item.id.toString(), label: item.name })),
          ]}
        />
        <Label>Инвестор {selectedMetric?.requiresInvestor ? "*" : "(необязательно)"}</Label>
        <CustomSelect
          value={investorId}
          placeholder="Все инвесторы"
          dropdownInPortal
          onChange={(e) => setInvestorId(e.target.value)}
          options={[
            { value: "", label: "Все инвесторы" },
            ...metricOptions.investors.map((item) => ({ value: item.id.toString(), label: item.name })),
          ]}
        />
        <PrimaryButton onClick={insertMetric} disabled={busy || !canEdit}>{insertMode === "series" ? "Сформировать отчёт" : "Вставить в ячейку"}</PrimaryButton>
        <Button onClick={() => void refreshMetrics()} disabled={busy || !bindings.length}>Обновить все ({bindings.length})</Button>
        <Button onClick={() => void runExactRecalculation()} disabled={busy || !sourceWorkbook}>Точный пересчёт XLSX</Button>
        <Button onClick={runVerification} disabled={busy}>Проверить расчёт</Button>
        {sourceWorkbook && <ExactEngineBox $hasErrors={(exactRecalculation?.errorCount ?? sourceWorkbook.errorCount ?? 0) > 0}>
          <strong>{exactRecalculation?.engine ?? sourceWorkbook.engine ?? "Исходный XLSX сохранён"}</strong>
          <small>{sourceWorkbook.recalculatedAt
            ? `Последний точный пересчёт: ${new Date(sourceWorkbook.recalculatedAt).toLocaleString("ru-RU")}`
            : "Нажмите «Точный пересчёт XLSX», чтобы проверить сложные формулы"}</small>
          {(exactRecalculation || sourceWorkbook.engine) && <small>
            Формул {exactRecalculation?.formulaCount ?? sourceWorkbook.formulaCount ?? 0} · ошибок {exactRecalculation?.errorCount ?? sourceWorkbook.errorCount ?? 0} · внешних ссылок {exactRecalculation?.externalLinkCount ?? sourceWorkbook.externalLinkCount ?? 0}
          </small>}
          {(exactRecalculation?.warnings ?? sourceWorkbook.warnings ?? []).map((warning, index) =>
            <small key={index}>{warning}</small>)}
        </ExactEngineBox>}
        {latestVerification && <VerificationBox $status={latestVerification.status}>
          <strong>{latestVerification.status === "passed"
            ? "Расчёт проверен"
            : latestVerification.status === "warning"
              ? "Нужна проверка предупреждений"
              : "Расчёт содержит ошибки"}</strong>
          <small>{new Date(latestVerification.createdAt).toLocaleString("ru-RU")} · формул {latestVerification.formulaCount} · ошибок {latestVerification.errorCount} · предупреждений {latestVerification.warningCount}</small>
          {latestVerification.values.length > 0 && <VerificationValues>
            {latestVerification.values.map((value, index) => <span key={`${value.kind}-${value.sheetId}-${value.address}-${index}`}>
              <b>{value.kind === "input" ? "Источник" : "Итог"}: {value.label}</b>
              <small>{value.sheetName}!{value.address} = {value.value == null || value.value === "" ? "нет значения" : String(value.value)}</small>
            </span>)}
          </VerificationValues>}
          {latestVerification.issues.length > 0 && <VerificationIssues>
            {latestVerification.issues.slice(0, 20).map((issue, index) => <span key={`${issue.code}-${issue.sheetId}-${issue.address}-${index}`}>
              <b>{issue.sheetName}!{issue.address}</b> — {issue.message}
            </span>)}
            {latestVerification.issues.length > 20 && <small>Показаны первые 20 из {latestVerification.issues.length} проблем</small>}
          </VerificationIssues>}
          {verificationHistory.length > 1 && <small>Сохранено проверок в истории: {verificationHistory.length}</small>}
        </VerificationBox>}
        {canManageAccess && <AccessSection>
          <PanelTitle>Доступ сотрудников</PanelTitle>
          <Hint>Можно разрешить просмотр, полное редактирование или только изменение формул. Для каждого сотрудника выбираются доступные листы.</Hint>
          <CustomSelect value={selectedEmployeeId} placeholder="Сотрудник" dropdownInPortal onChange={(e) => setSelectedEmployeeId(e.target.value)} options={employees.map((employee) => ({ value: employee.id.toString(), label: employee.fullName }))} />
          <CustomSelect value={selectedAccessLevel} dropdownInPortal onChange={(e) => setSelectedAccessLevel(e.target.value as "edit" | "formulas" | "view")} options={[
            { value: "edit", label: "Может редактировать" },
            { value: "formulas", label: "Может менять формулы" },
            { value: "view", label: "Только просмотр" },
          ]} />
          <Button onClick={addAccessRule}>Добавить доступ</Button>
          <AccessList>{accessRules.map((rule) => <AccessRule key={rule.employeeId}>
            <strong>{rule.employeeName ?? `Сотрудник №${rule.employeeId}`}</strong>
            <small>{rule.level === "edit" ? "Редактирование" : rule.level === "formulas" ? "Только формулы" : "Просмотр"}</small>
            <SheetChecks>{sheets.map((sheet) => sheet.id && <label key={sheet.id}><input type="checkbox" checked={rule.sheetIds.includes(sheet.id)} onChange={(event) => setAccessRules((old) => old.map((item) => item.employeeId === rule.employeeId ? { ...item, sheetIds: event.target.checked ? [...item.sheetIds, sheet.id!] : item.sheetIds.filter((id) => id !== sheet.id) } : item))} />{sheet.name}</label>)}</SheetChecks>
            <button onClick={() => setAccessRules((old) => old.filter((item) => item.employeeId !== rule.employeeId))}>Убрать</button>
          </AccessRule>)}</AccessList>
        </AccessSection>}
        {canManageAccess && (metricOptions.investors.length > 0 || metricOptions.pools.length > 0 || activeReportBindings.length > 0) && <AccessSection>
          <PanelTitle>Ячейки для отчётов инвесторов</PanelTitle>
          <Hint>Выделите одну ячейку. Её значение появится в выбранном отчёте после сохранения таблицы.</Hint>
          <CustomSelect<InvestorReportTargetType>
            value={reportTargetType}
            aria-label="Тип отчёта"
            dropdownInPortal
            onChange={(event) => { setReportTargetType(event.target.value); setReportTargetId(""); }}
            options={[
              { value: "investor", label: "Отчёт инвестора" },
              { value: "pool", label: "Отчёт пула" },
            ]}
          />
          <CustomSelect
            value={reportTargetId}
            aria-label={reportTargetType === "investor" ? "Инвестор" : "Пул"}
            placeholder={reportTargetType === "investor" ? "Выберите инвестора" : "Выберите пул"}
            dropdownInPortal
            disabled={busy || !reportTargets.length}
            onChange={(event) => setReportTargetId(event.target.value)}
            options={reportTargets.map((target) => ({ value: target.id.toString(), label: target.name }))}
          />
          <CustomSelect<InvestorReportCellField>
            value={reportField}
            aria-label="Показатель отчёта"
            dropdownInPortal
            onChange={(event) => setReportField(event.target.value)}
            options={investorReportFields}
          />
          <Button onClick={bindInvestorReportCell} disabled={busy || !reportTargetId}>Привязать ячейку к отчёту</Button>
          {activeReportBindings.length > 0 && <AccessList>
            {activeReportBindings.map((binding) => {
              const key = investorReportBindingKey(binding);
              const targets = binding.targetType === "investor" ? metricOptions.investors : metricOptions.pools;
              const targetName = targets.find((target) => target.id === binding.targetId)?.name ?? `№${binding.targetId}`;
              const sheetName = sheets.find((sheet) => sheet.id === binding.sheetId)?.name;
              const cell = XLSX.utils.encode_cell({ r: binding.row, c: binding.column });

              return <AccessRule key={key}>
                <strong>{investorReportFieldLabels[binding.field]}</strong>
                <small>{binding.targetType === "investor" ? "Инвестор" : "Пул"} {targetName} · {sheetName}!{cell}</small>
                <button disabled={busy} onClick={() => removeInvestorReportBinding(key)}>Убрать привязку</button>
              </AccessRule>;
            })}
          </AccessList>}
        </AccessSection>}
        {canEdit && <AccessSection>
          <PanelTitle>Расчётный инвестор</PanelTitle>
          <Hint>Выделите диапазон в Excel и укажите, какие данные в нём находятся.</Hint>
          <Input value={calculationName} onChange={(event) => setCalculationName(event.target.value)} placeholder="Название карточки или ФИО" />
          <CustomSelect value={calculationPoolId} placeholder="Без привязки к пулу" dropdownInPortal onChange={(event) => setCalculationPoolId(event.target.value)} options={[
            { value: "", label: "Без привязки к пулу" },
            ...metricOptions.pools.map((item) => ({ value: item.id.toString(), label: item.name })),
          ]} />
          <CustomSelect value={calculationField} dropdownInPortal onChange={(event) => setCalculationField(event.target.value as InvestorCalculationField)} options={[
            { value: "fullName", label: "ФИО" },
            { value: "period", label: "Месяц или дата" },
            { value: "investment", label: "Инвестиции" },
            { value: "profit", label: "Прибыль" },
            { value: "payout", label: "Выплаты" },
            { value: "balance", label: "Баланс кассы" },
          ]} />
          <Button onClick={bindCalculationField}>Привязать выделенный диапазон</Button>
          <MappedFields>{Object.entries(calculationFields).map(([field, range]) => range && <span key={field}>{field} · R{range.rowStart + 1}:R{range.rowEnd + 1} C{range.columnStart + 1}:C{range.columnEnd + 1}</span>)}</MappedFields>
          <PrimaryButton onClick={saveInvestorCalculation}>Создать карточку и кассу</PrimaryButton>
          <AccessList>{investorCalculations.map((calculation) => <AccessRule key={calculation.id}>
            <strong>{calculation.name}</strong>
            <small>{Object.keys(calculation.fields).length} переменных · {calculation.poolId
              ? `пул «${metricOptions.pools.find((pool) => pool.id === calculation.poolId)?.name ?? `№${calculation.poolId}`}»`
              : "пул не выбран"}</small>
            <Label>Пул для отчёта</Label>
            <CustomSelect
              value={calculation.poolId?.toString() ?? ""}
              placeholder="Без привязки к пулу"
              dropdownInPortal
              onChange={(event) => changeCalculationPool(calculation.id, event.target.value)}
              options={[
                { value: "", label: "Без привязки к пулу" },
                ...metricOptions.pools.map((pool) => ({ value: pool.id.toString(), label: pool.name })),
              ]}
            />
            <button onClick={() => setInvestorCalculations((old) => old.filter((item) => item.id !== calculation.id))}>Удалить расчёт</button>
          </AccessRule>)}</AccessList>
        </AccessSection>}
        {accessLevel !== "owner" && <Hint>Ваш режим: {accessLevel === "edit" ? "редактирование" : accessLevel === "formulas" ? "изменение формул" : "только просмотр"}</Hint>}
        <BindingList>{bindings.map((binding, index) => <Binding key={`${binding.sheetId}-${binding.row}-${binding.column}`}><span>{binding.label}<small>{binding.mode === "series" ? `Отчёт · ${binding.groupBy === "day" ? "по дням" : "по месяцам"}` : "Значение"} · R{binding.row + 1}C{binding.column + 1}</small></span>{canEdit && <button onClick={() => setBindings((old) => old.filter((_, i) => i !== index))}>×</button>}</Binding>)}</BindingList>
      </Panel>}
    </Workspace>
    {!isFullscreen && !!calculatedInvestors.length && <InvestorReportSection>
      <ReportHeader>
        <div><PanelTitle>Расчётные инвесторы</PanelTitle><Hint>Карточки автоматически пересчитываются из связанных диапазонов Excel.</Hint></div>
        <SummaryValue>Общая касса {formatMoney(calculatedInvestors.reduce((sum, investor) => sum + investor.balance, 0))}</SummaryValue>
      </ReportHeader>
      <InvestorCards>{calculatedInvestors.map((investor) => <InvestorCard key={`${investor.calculationId}-${investor.fullName}`}>
        <InvestorCardTitle>{investor.fullName}</InvestorCardTitle>
        <MetricGrid>
          <Metric><small>Инвестиции</small><strong>{formatMoney(investor.investment)}</strong></Metric>
          <Metric><small>Прибыль</small><strong>{formatMoney(investor.profit)}</strong></Metric>
          <Metric><small>Выплаты</small><strong>{formatMoney(investor.payout)}</strong></Metric>
          <Metric><small>Касса</small><strong>{formatMoney(investor.balance)}</strong></Metric>
        </MetricGrid>
        <HistoryTable><thead><tr><th>Период</th><th>Инвестиции</th><th>Прибыль</th><th>Выплаты</th><th>Баланс</th></tr></thead><tbody>{investor.entries.map((entry, index) => <tr key={`${entry.period}-${index}`}><td>{entry.period}</td><td>{formatMoney(entry.investment)}</td><td>{formatMoney(entry.profit)}</td><td>{formatMoney(entry.payout)}</td><td>{entry.balance == null ? "—" : formatMoney(entry.balance)}</td></tr>)}</tbody></HistoryTable>
      </InvestorCard>)}</InvestorCards>
    </InvestorReportSection>}
  </Page>;
}

const formatMoney = (value: number) => `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value)} ₽`;

const Page = styled.div<{ $fullscreen: boolean }>`
  padding:24px; min-height:100%; box-sizing:border-box; color:#182033; background:#f8fafc;
  ${({ $fullscreen }) => $fullscreen && "position:fixed; inset:0; z-index:1200; overflow:hidden; padding:0 0 20px; background:#fff;"}
`;
const Header = styled.div`display:flex; justify-content:space-between; gap:20px; align-items:center; margin-bottom:16px; flex-wrap:wrap;`;
const Title = styled.h1`font-size:28px; margin:0 0 4px; text-align:left;`;
const Subtitle = styled.div`color:#8b95a7;`;
const Actions = styled.div`display:flex; gap:8px; flex-wrap:wrap;`;
const Button = styled.button`border:1px solid #d8dee7; border-radius:8px; background:#fff; padding:10px 14px; cursor:pointer; color:#354052; &:disabled{opacity:.5;cursor:default;}`;
const PrimaryButton = styled(Button)`background:#078b94; border-color:#078b94; color:#fff;`;
const DangerButton = styled(Button)`color:#e5484d; border-color:#f2c7c9;`;
const Notice = styled.div`background:#eaf8f8; color:#116970; border-radius:8px; padding:10px 14px; margin-bottom:12px;`;
const DocumentBar = styled.div`display:flex; align-items:center; gap:16px; background:#fff; border:1px solid #e3e7ed; border-radius:12px; padding:12px; margin-bottom:16px; flex-wrap:wrap;`;
const SavedSheetSelect = styled.div`width:220px;`;
const Input = styled.input`min-width:0; border:1px solid #d8dee7; border-radius:8px; padding:10px 12px; box-sizing:border-box; background:#fff;`;
const Workspace = styled.div<{ $fullscreen: boolean }>`display:grid; grid-template-columns:minmax(0,1fr) 310px; gap:16px; @media(max-width:1100px){grid-template-columns:1fr;} ${({ $fullscreen }) => $fullscreen && "grid-template-columns:1fr;gap:0;width:100vw;height:calc(100vh - 20px);min-height:0;"}`;
const GridCard = styled.div<{ $fullscreen: boolean }>`height:${({ $fullscreen }) => $fullscreen ? "100%" : "calc(100vh - 230px)"}; min-height:${({ $fullscreen }) => $fullscreen ? "0" : "520px"}; border:${({ $fullscreen }) => $fullscreen ? "0" : "1px solid #e3e7ed"}; border-radius:${({ $fullscreen }) => $fullscreen ? "0" : "12px"}; overflow:hidden; background:#fff;`;
const FullscreenExitButton = styled.button`position:fixed;right:18px;bottom:28px;z-index:1300;border:1px solid #cfd7df;border-radius:8px;background:rgba(255,255,255,.94);padding:9px 13px;color:#354052;box-shadow:0 4px 14px rgba(15,23,42,.14);cursor:pointer;`;
const Panel = styled.aside`background:#fff; border:1px solid #e3e7ed; border-radius:12px; padding:16px; display:flex; flex-direction:column; gap:10px; align-self:start;`;
const PanelTitle = styled.h2`font-size:18px; margin:0;`;
const Hint = styled.p`font-size:13px; line-height:1.45; color:#8b95a7; margin:0 0 4px;`;
const TemplateHint = styled.div`
  font-size:12px; line-height:1.45; color:#5f697b; background:#f5f7f9;
  border-radius:8px; padding:9px 10px; overflow-wrap:anywhere;
  code{color:#078b94;font-family:monospace}
`;
const AiAnalysisBox = styled.div`
  display:flex; flex-direction:column; gap:7px; padding:10px; border:1px solid #b9dfe1;
  border-radius:9px; background:#f2fbfb; font-size:12px; color:#354052;
`;
const AiGroupTitle = styled.div`font-weight:700;color:#078b94;margin-top:3px;`;
const AiSuggestion = styled.div`
  display:flex;flex-direction:column;gap:2px;padding:7px;background:#fff;border-radius:7px;
  border:1px solid #dcebed;overflow-wrap:anywhere;
  small{color:#738094;line-height:1.35}
`;
const AiSuggestionHeader = styled.label`
  display:flex;align-items:flex-start;gap:7px;cursor:pointer;
  input{margin:2px 0 0;accent-color:#078b94;flex:0 0 auto}
`;
const AiWarning = styled.div`padding:7px;border-radius:7px;background:#fff8e7;color:#815d16;line-height:1.35;`;
const VerificationBox = styled.div<{ $status: "passed" | "warning" | "failed" }>`
  display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:9px;font-size:12px;
  border:1px solid ${({ $status }) => $status === "passed" ? "#a9dfc0" : $status === "warning" ? "#efd189" : "#efb1b1"};
  background:${({ $status }) => $status === "passed" ? "#f0fbf5" : $status === "warning" ? "#fff9eb" : "#fff3f3"};
  color:#354052;
  >small{color:#738094}
`;
const ExactEngineBox = styled.div<{ $hasErrors: boolean }>`
  display:flex;flex-direction:column;gap:4px;padding:9px 10px;border-radius:8px;
  border:1px solid ${({ $hasErrors }) => $hasErrors ? "#efb1b1" : "#b9dfe1"};
  background:${({ $hasErrors }) => $hasErrors ? "#fff3f3" : "#f2fbfb"};font-size:12px;color:#354052;
  small{color:#667085;line-height:1.35}
`;
const VerificationValues = styled.div`
  display:flex;flex-direction:column;gap:4px;
  span{display:flex;flex-direction:column;gap:2px;padding:6px;border-radius:6px;background:rgba(255,255,255,.75)}
  small{color:#667085;overflow-wrap:anywhere}
`;
const VerificationIssues = styled.div`
  display:flex;flex-direction:column;gap:4px;max-height:180px;overflow:auto;
  span{padding:6px;border-radius:6px;background:rgba(255,255,255,.75);line-height:1.35;overflow-wrap:anywhere}
  small{color:#738094}
`;
const Label = styled.label`font-size:13px; color:#5f697b; margin-bottom:-4px;`;
const TwoColumns = styled.div`display:grid; grid-template-columns:1fr; gap:10px; >div{display:flex; flex-direction:column; gap:6px;}`;
const BindingList = styled.div`display:flex; flex-direction:column; gap:6px; margin-top:4px; max-height:180px; overflow:auto;`;
const Binding = styled.div`display:flex; align-items:center; justify-content:space-between; background:#f5f7f9; border-radius:7px; padding:7px 9px; font-size:13px; small{display:block;color:#8b95a7;margin-top:2px} button{border:0;background:transparent;font-size:20px;cursor:pointer;color:#8b95a7}`;
const AccessSection = styled.section`display:flex; flex-direction:column; gap:8px; border-top:1px solid #e3e7ed; padding-top:14px; margin-top:6px;`;
const AccessList = styled.div`display:flex; flex-direction:column; gap:8px; max-height:240px; overflow:auto;`;
const AccessRule = styled.div`display:flex; flex-direction:column; gap:5px; padding:9px; border-radius:8px; background:#f5f7f9; font-size:13px; small{color:#8b95a7} >button{align-self:flex-start;border:0;background:transparent;color:#d64545;cursor:pointer;padding:0}`;
const SheetChecks = styled.div`display:flex; flex-wrap:wrap; gap:5px 10px; label{display:flex;align-items:center;gap:4px;font-size:12px}`;
const MappedFields = styled.div`display:flex;flex-direction:column;gap:4px;font-size:11px;color:#667085;span{padding:5px 7px;border-radius:6px;background:#f5f7f9}`;
const InvestorReportSection = styled.section`margin-top:18px;padding:18px;border:1px solid #e3e7ed;border-radius:12px;background:#fff;`;
const ReportHeader = styled.div`display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:14px;flex-wrap:wrap;`;
const SummaryValue = styled.strong`font-size:18px;color:#078b94;`;
const InvestorCards = styled.div`display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:14px;@media(max-width:650px){grid-template-columns:1fr}`;
const InvestorCard = styled.article`min-width:0;padding:16px;border:1px solid #e3e7ed;border-radius:10px;background:#fbfcfd;`;
const InvestorCardTitle = styled.h3`margin:0 0 12px;font-size:17px;`;
const MetricGrid = styled.div`display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:12px;@media(max-width:650px){grid-template-columns:repeat(2,1fr)}`;
const Metric = styled.div`padding:9px;border-radius:8px;background:#fff;border:1px solid #edf0f3;small{display:block;color:#8b95a7;margin-bottom:3px}strong{font-size:14px}`;
const HistoryTable = styled.table`width:100%;border-collapse:collapse;font-size:12px;th,td{padding:7px 8px;border-bottom:1px solid #e8ecf0;text-align:right}th:first-child,td:first-child{text-align:left}th{color:#667085;font-weight:600}`;
