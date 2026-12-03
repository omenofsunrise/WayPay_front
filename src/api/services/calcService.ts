import apiClient from "../client";
import type {
  CalcMetric,
  CalcMetricDefinition,
  CalcMetricQuery,
  CalcMetricOptions,
  CalcMetricSeries,
  CalcMetricSeriesQuery,
  CalcSheet,
  CalcSheetSummary,
  CalcInvestorReport,
  CalcFormulaAnalysis,
  CalcFormulaAnalysisRequest,
  CalcWorkbookCellUpdate,
  CalcWorkbookRecalculation,
  SaveCalcSheetRequest,
} from "../types/calc";

const calcService = {
  async list(signal?: AbortSignal): Promise<CalcSheetSummary[]> {
    return (await apiClient.get<CalcSheetSummary[]>("/calc/sheets", { signal })).data;
  },
  async get(id: number, signal?: AbortSignal): Promise<CalcSheet> {
    return (await apiClient.get<CalcSheet>(`/calc/sheets/${id}`, { signal })).data;
  },
  async create(request: SaveCalcSheetRequest): Promise<CalcSheet> {
    return (await apiClient.post<CalcSheet>("/calc/sheets", request)).data;
  },
  async update(id: number, request: SaveCalcSheetRequest): Promise<CalcSheet> {
    return (await apiClient.put<CalcSheet>(`/calc/sheets/${id}`, request)).data;
  },
  async remove(id: number): Promise<void> {
    await apiClient.delete(`/calc/sheets/${id}`);
  },
  async catalog(): Promise<CalcMetricDefinition[]> {
    return (await apiClient.get<CalcMetricDefinition[]>("/calc/metrics/catalog")).data;
  },
  async options(): Promise<CalcMetricOptions> {
    return (await apiClient.get<CalcMetricOptions>("/calc/metrics/options")).data;
  },
  async metric(query: CalcMetricQuery): Promise<CalcMetric> {
    return (await apiClient.get<CalcMetric>("/calc/metrics", { params: query })).data;
  },
  async metricSeries(query: CalcMetricSeriesQuery): Promise<CalcMetricSeries> {
    return (await apiClient.get<CalcMetricSeries>("/calc/metrics/series", { params: query })).data;
  },
  async investorReports(poolId?: number): Promise<CalcInvestorReport[]> {
    return (await apiClient.get<CalcInvestorReport[]>("/calc/investor-reports", {
      params: poolId ? { poolId } : undefined,
    })).data;
  },
  async analyzeTemplate(request: CalcFormulaAnalysisRequest): Promise<CalcFormulaAnalysis> {
    return (await apiClient.post<CalcFormulaAnalysis>("/calc/analyze-template", request, {
      // Анализ большой Excel-книги нейросетью занимает заметно дольше
      // стандартного десятисекундного таймаута API-клиента.
      timeout: 260_000,
    })).data;
  },
  async recalculateWorkbook(file: File, cells: CalcWorkbookCellUpdate[]): Promise<CalcWorkbookRecalculation> {
    const form = new FormData();
    form.append("file", file);
    form.append("cells", JSON.stringify(cells));
    return (await apiClient.post<CalcWorkbookRecalculation>("/calc/recalculate-workbook", form, {
      timeout: 180_000,
    })).data;
  },
};

export default calcService;
