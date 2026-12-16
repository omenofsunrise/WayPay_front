import apiClient from "../client";
import type { Blacklist, BlacklistParams } from "../types/blacklist";
import type { PaginatedResponse } from "../types/common";
import { isVisibleBlackCatalogEntry } from "../utils/blackCatalogVisibility";

class BlacklistService {
  async getBlacklist(
    params?: BlacklistParams
  ): Promise<PaginatedResponse<Blacklist>> {
    const response = await apiClient.get<PaginatedResponse<Blacklist>>(
      "/Client/blacklist",
      { params }
    );
    return response.data;
  }

  async addBlacklist(id: number) {
    const response = await apiClient.put(`/Client/${id}/to_blacklist`);
    console.log(response);
    return response.data;
  }

  async deleteFromBlacklist(id: number) {
    const response = await apiClient.put(`Client/${id}/from_blacklist`);
    return response.data;
  }

  async getBlackCatalog(
    params?: BlacklistParams
  ): Promise<PaginatedResponse<Blacklist>> {
    const response = await apiClient.get<PaginatedResponse<Blacklist>>(
      "/BlackList",
      { params }
    );
    const items = response.data.items.filter(isVisibleBlackCatalogEntry);
    return {
      ...response.data,
      items,
      totalCount: items.length,
      totalPages: Math.ceil(items.length / Math.max(1, response.data.pageSize)),
    };
  }

  // GET /BlackList/count — без параметров, возвращает общее количество.
  // Бэкенд может отдавать как чистое число, так и объект вида { count: N } —
  // нормализуем к числу, иначе объект уходит в рендер и роняет страницу.
  async getBlackCatalogCount(): Promise<number> {
    const response = await apiClient.get<number | { count: number }>(
      "/BlackList/count"
    );
    const data = response.data;
    return typeof data === "number" ? data : Number(data?.count ?? 0);
  }

  async addBlackCatalog(clientData: Partial<Blacklist>) {
    const response = await apiClient.post(`/Blacklist`, clientData);
    return response.data;
  }

  async updateBlackCatalog(id: number, updateData: Partial<Blacklist>) {
    const response = await apiClient.put(`/BlackList/${id}`, updateData);
    return response.data;
  }

  async deleteFromBlackCatalog(id: number) {
    const response = await apiClient.put(`BlackList/${id}`);
    return response.data;
  }
}

export default new BlacklistService();
