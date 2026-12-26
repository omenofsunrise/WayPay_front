export interface CollectionCase {
  creditId: number;
  clientId: number;
  clientFullName: string;
  clientPhone: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  overdueAmount: number;
  oldestOverdueDate: string | null;
  overdueDays: number;
  lastPaymentDate: string | null;
  lastPaymentAmount: number | null;
  assignedEmployeeId: number | null;
  assignedEmployeeName: string | null;
  assignedAt: string | null;
}

export interface CollectionPageResult {
  items: CollectionCase[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalOverdueAmount: number;
}

export interface CollectionPayment {
  id: number;
  amount: number;
  date: string;
  type: string;
}

export interface CollectionSchedule {
  id: number;
  amount: number;
  date: string;
}

export interface CollectionComment {
  id: number;
  employeeId: number;
  employeeName: string;
  content: string;
  createdAt: string;
}

export interface CollectionCaseDetails extends CollectionCase {
  registrationAddress: string | null;
  payments: CollectionPayment[];
  overdueSchedules: CollectionSchedule[];
  comments: CollectionComment[];
}

export interface CollectionOperator {
  id: number;
  fullName: string;
}
