export type CalcAccessLevel = "owner" | "edit" | "formulas" | "view";

export type CalcSheetSummary = {
  id: number;
  name: string;
  isShared: boolean;
  canEdit: boolean;
  accessLevel: CalcAccessLevel;
  canManageAccess: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CalcSheet = CalcSheetSummary & { content: string };

export type CalcSheetAccessRule = {
  employeeId: number;
  employeeName?: string;
  level: Exclude<CalcAccessLevel, "owner">;
  sheetIds: string[];
};

export type SaveCalcSheetRequest = {
  name: string;
  content: string;
  isShared: boolean;
};

export type CalcMetricDefinition = {
  code: string;
  name: string;
  unit: string;
  requiresInvestor: boolean;
};

export type CalcMetric = CalcMetricDefinition & {
  value: number;
  calculatedAt: string;
};

export type CalcMetricQuery = {
  code: string;
  from?: string;
  to?: string;
  poolId?: number;
  investorId?: number;
};

export type CalcMetricSeriesPoint = {
  label: string;
  from: string;
  to: string;
  value: number;
};

export type CalcMetricSeries = {
  code: string;
  name: string;
  unit: string;
  groupBy: "day" | "month";
  points: CalcMetricSeriesPoint[];
  calculatedAt: string;
};

export type CalcMetricSeriesQuery = CalcMetricQuery & {
  from: string;
  to: string;
  groupBy: "day" | "month";
};

export type CalcMetricOption = { id: number; name: string };
export type CalcMetricOptions = {
  pools: CalcMetricOption[];
  investors: CalcMetricOption[];
};

export type CalcInvestorPeriod = {
  period: string;
  investment: number;
  profit: number;
  payout: number;
  balance?: number | null;
};

export type CalcInvestorReport = {
  sheetId: number;
  sheetName: string;
  calculationId: string;
  fullName: string;
  poolId?: number | null;
  investment: number;
  profit: number;
  payout: number;
  balance: number;
  entries: CalcInvestorPeriod[];
};

export type CalcFormulaAnalysisCell = {
  row: number;
  column: number;
  value?: string;
  formula?: string;
};

export type CalcFormulaAnalysisSheet = {
  id: string;
  name: string;
  rowCount: number;
  columnCount: number;
  cells: CalcFormulaAnalysisCell[];
};

export type CalcFormulaAnalysisRequest = {
  sheets: CalcFormulaAnalysisSheet[];
  workbookScope: "pool" | "investors";
  metricContext?: {
    from?: string;
    to?: string;
    poolId?: number;
    poolName?: string;
    investorId?: number;
    investorName?: string;
  };
  reportTarget?: {
    type: "investor" | "pool";
    id: number;
    name: string;
  };
};

export type CalcFormulaMetricSuggestion = {
  code: string;
  sheetId: string;
  row: number;
  column: number;
  mode: "value" | "series";
  groupBy: "day" | "month";
  confidence: "high" | "medium";
  reason: string;
  from?: string;
  to?: string;
};

export type CalcFormulaReportSuggestion = {
  field: "investment" | "balance" | "paymentIncome" | "investorPaymentIncome" | "selfPaymentIncome";
  sheetId: string;
  row: number;
  column: number;
  confidence: "high" | "medium";
  reason: string;
};

export type CalcFormulaAnalysis = {
  summary: string;
  metricBindings: CalcFormulaMetricSuggestion[];
  reportBindings: CalcFormulaReportSuggestion[];
  warnings: string[];
};

export type CalcWorkbookCellUpdate = {
  sheetName: string;
  address: string;
  value: string | number | boolean | null;
  formula?: string;
};

export type CalcWorkbookRecalculation = {
  workbookBase64: string;
  engine: string;
  formulaCount: number;
  errorCount: number;
  externalLinkCount: number;
  warnings: string[];
};
