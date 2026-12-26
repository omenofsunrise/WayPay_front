import apiClient from "../client";
import type { WorkTimeReport, WorkTimeStatus } from "../types/workTime";

export const WORK_TIME_LOCK_EVENT = "work-time-lock-requested";
export const WORK_TIME_STATUS_CHANGED_EVENT = "work-time-status-changed";
export const START_SHIFT_AFTER_PIN_KEY = "work-time-start-after-pin";

const WorkTimeService = {
  async getCurrent(): Promise<WorkTimeStatus> {
    const response = await apiClient.get<WorkTimeStatus>("/WorkTime/current");
    return response.data;
  },

  async start(): Promise<WorkTimeStatus> {
    const response = await apiClient.post<WorkTimeStatus>("/WorkTime/start");
    return response.data;
  },

  async stop(): Promise<WorkTimeStatus> {
    const response = await apiClient.post<WorkTimeStatus>("/WorkTime/stop");
    return response.data;
  },

  async getMyReport(from: string, to: string): Promise<WorkTimeReport> {
    const response = await apiClient.get<WorkTimeReport>("/WorkTime/my", {
      params: { from, to },
    });
    return response.data;
  },

  async getCompanyReport(from: string, to: string): Promise<WorkTimeReport> {
    const response = await apiClient.get<WorkTimeReport>("/WorkTime/company", {
      params: { from, to },
    });
    return response.data;
  },
};

export default WorkTimeService;
