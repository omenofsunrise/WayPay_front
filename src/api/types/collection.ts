export type CollectionStatus = "ToWork" | "InProgress" | "Unavailable" | "Available" | "Completed";
export interface Collector { id: number; fullName: string; phone: string; createdAt: string; }
export interface CollectionSchedule {
  scheduleId: number; creditId: number; clientId: number; clientFullName: string;
  clientPhone: string; registrationAddress: string | null; paymentAmount: number;
  paymentDate: string; overdueDays: number; scheduleComment: string | null;
  scheduleUserComment: string | null; collectorId: number | null;
  collectorName: string | null; status: CollectionStatus | null; assignedAt: string | null;
}
export interface CollectionSchedulePage { items: CollectionSchedule[]; page: number; pageSize: number; totalCount: number; totalOverdueAmount: number; }
