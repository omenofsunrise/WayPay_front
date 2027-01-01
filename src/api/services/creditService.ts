import apiClient from '../client';
import type { PaginatedResponse, PaginationParams } from '../types/common';
import type { CreditDiscountBasis, Credit, CreditParams, CreateCreditRequest, CreditResponse, CreditDocs, UpdateCreditRequest, SetInvestmentSourceRequest, CreditListResponse, } from '../types/credit';

class CreditService {
  async updateDiscount(id: number, request: {
    discountBasis: CreditDiscountBasis;
    discountAmount: number;
    expectedTotalAmount: number;
  }): Promise<void> {
    await apiClient.patch(`/Credit/${id}/discount`, request);
  }

  async getCredits(params?: CreditParams, signal?: AbortSignal): Promise<CreditResponse> {
    const response = await apiClient.get<CreditResponse>('/Credit', { 
      params,
      signal // Передаем signal в axios
    });
    return response.data;
  }

  async exportMisafir(params?: Record<string, unknown>): Promise<void> {
    const response = await apiClient.get<Blob>('/Credit/export/misafir', {
      params,
      responseType: 'blob'
    });

    const url = window.URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `musafir_contracts_${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  }

  async getCreditsByInvestorId(
    investorId: number,
    page: number = 1,
    pageSize: number = 20
  ): Promise<PaginatedResponse<Credit>> {
    const response = await apiClient.get<PaginatedResponse<Credit>>(
      `/Credit/investor/${investorId}`,
      {
        params: {
          page,
          pageSize
        }
      }
    );
    return response.data;
  }

  async getCreditById(
    id: number,
  ): Promise<Credit> {
    const response = await apiClient.get<Credit>(
      `/Credit/${id}`
    );
    return response.data;
  }

  async createCredit(creditData: CreateCreditRequest): Promise<Credit> {
    try {
      const response = await apiClient.post<Credit>('/Credit', creditData);
      return response.data;
    }
    catch (err: any) {
      throw err;
    }
  }

  async updateCredit(creditData: UpdateCreditRequest): Promise<Credit> {
    try {
      const response = await apiClient.put<Credit>('/Credit', creditData);
      return response.data;
    }
    catch (err: any) {
      throw err;
    }
  }

  async updateCreditStartDate(
    creditId: number,
    startPaymentDay: Date,
  ): Promise<void> {
    await apiClient.patch(`/Credit/${creditId}/start-date`, {
      startPaymentDay,
    });
  }

  async toggleCredit(id: number) {
    await apiClient.put(`/Credit/${id}/toggle-favourite`);
  }

  async toggleTerminated(id: number) {
    await apiClient.patch(`/Credit/toggle/terminated/${id}`);
  }

  async acceptCredit(id: number) {
    await apiClient.patch(`/Credit/approve/${id}`);
  }

  async acceptCredits(params?: CreditParams) {
    await apiClient.patch('/Credit/confirm/list', params);
    return;
  }

  async setCategory(creditId: number, typeId?: number | null) {
    if (typeId === null)
      await apiClient.patch(`/Credit/set-category/${creditId}/`);
    else
      await apiClient.patch(`/Credit/set-category/${creditId}/${typeId}`);
  }

  async setCreditType(creditId: number, typeId?: number | null) {
    if (typeId === null)
      await apiClient.patch(`/Credit/set-credit-type/${creditId}/`);
    else
      await apiClient.patch(`/Credit/set-credit-type/${creditId}/${typeId}`);
  }

  async deleteCredit(id: number): Promise<void> {
    await apiClient.delete(`/Credit/${id}`);
  }

  async restoreArchivedCredit(id: number): Promise<void> {
    await apiClient.patch(`/Credit/${id}/restore`);
  }

  async getSpaData(id: number): Promise<CreditDocs> {
    const response = await apiClient.get<CreditDocs>(`/Credit/spa/${id}`);
    return response.data;
  }

  async getCreditCreateRequest(id: number): Promise<CreateCreditRequest> {
    const response = await apiClient.get<CreateCreditRequest>(`/Credit/create-request/${id}`);
    return response.data;
  }

  async setInvestmentSource(creditId: number, sourceRequest: SetInvestmentSourceRequest): Promise<void> {
    await apiClient.patch(`/Credit/investorment-source/${creditId}`, sourceRequest);
  }

  async getCreditListByClient(clientId: number, params?: PaginationParams): Promise<PaginatedResponse<CreditListResponse>> {
    const response = await apiClient.get<PaginatedResponse<CreditListResponse>>(`/Credit/list/${clientId}`);
    return response.data;
  }
}

export default new CreditService();
