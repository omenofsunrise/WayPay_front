import apiClient from "../client";
import type {
  CollectionCaseDetails,
  CollectionComment,
  CollectionOperator,
  CollectionPageResult,
} from "../types/collection";

const collectionService = {
  async getCases(params: {
    search?: string;
    page?: number;
    pageSize?: number;
    onlyMine?: boolean;
  }): Promise<CollectionPageResult> {
    const response = await apiClient.get<CollectionPageResult>("/Collection", {
      params,
    });
    return response.data;
  },

  async getCase(creditId: number): Promise<CollectionCaseDetails> {
    const response = await apiClient.get<CollectionCaseDetails>(
      `/Collection/${creditId}`
    );
    return response.data;
  },

  async getOperators(): Promise<CollectionOperator[]> {
    const response = await apiClient.get<CollectionOperator[]>(
      "/Collection/operators"
    );
    return response.data;
  },

  async assign(creditId: number, employeeId: number | null): Promise<void> {
    await apiClient.put(`/Collection/${creditId}/assignment`, { employeeId });
  },

  async addComment(
    creditId: number,
    content: string
  ): Promise<CollectionComment> {
    const response = await apiClient.post<CollectionComment>(
      `/Collection/${creditId}/comments`,
      { content }
    );
    return response.data;
  },
};

export default collectionService;
