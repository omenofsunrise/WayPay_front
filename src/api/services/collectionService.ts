import apiClient from "../client";
import type { Collector, CollectionSchedulePage } from "../types/collection";

const collectionService = {
  getSchedules: async (params: { search?: string; page?: number; pageSize?: number }) =>
    (await apiClient.get<CollectionSchedulePage>("/Collection/schedules", { params })).data,
  getCollectors: async () => (await apiClient.get<Collector[]>("/Collection/collectors")).data,
  assign: async (scheduleId: number, collectorId: number) =>
    apiClient.put(`/Collection/schedules/${scheduleId}/assignment`, { collectorId }),
  revoke: async (scheduleId: number) => apiClient.delete(`/Collection/schedules/${scheduleId}/assignment`),
  createCollector: async (value: { fullName: string; phone: string }) =>
    (await apiClient.post<Collector>("/Collection/collectors", value)).data,
  updateCollector: async (id: number, value: { fullName: string; phone: string }) =>
    (await apiClient.put<Collector>(`/Collection/collectors/${id}`, value)).data,
  deleteCollector: async (id: number) => apiClient.delete(`/Collection/collectors/${id}`),
};
export default collectionService;
