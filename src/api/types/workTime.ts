export interface WorkShift {
  id: number;
  employeeId: number;
  employeeName: string;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  isActive: boolean;
}

export interface WorkTimeStatus {
  currentShift: WorkShift | null;
  todaySeconds: number;
  serverTimeUtc: string;
}

export interface WorkTimeReport {
  from: string;
  to: string;
  totalSeconds: number;
  items: WorkShift[];
}
