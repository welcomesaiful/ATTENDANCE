export type AttendanceStatus = 'Present' | 'Late' | 'Half-Day' | 'Absent' | 'Leave';

export type ShiftType = 'Day' | 'Night';

export type ThemeMode = 'system' | 'light' | 'dark';

export type AppTab = 'attendance' | 'salary' | 'portal' | 'settings';

export type RecordsViewMode = 'cards' | 'table' | 'calendar';

export interface AttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  checkIn: string; // HH:MM or ''
  checkOut: string; // HH:MM or ''
  breakMin: number;
  notes: string;
}

export interface AppSettings {
  userName: string;
  employeeId: string;
  location: string;
  stdHours: number;
  signatureData: string;
  theme: ThemeMode;
}

export interface ReminderSettings {
  checkInEnabled: boolean;
  checkInTime: string;
  checkOutEnabled: boolean;
  checkOutTime: string;
  lastFired: string;
}

export interface LiveSession {
  date: string;
  checkInTs: number;
  checkInTime: string;
  breakStartTs: number | null;
  totalBreakMs: number;
  isOnBreak: boolean;
}

export interface SalaryData {
  hourlyRate: string;
  totalHours: string;
  pit2: string;
  houseRent: string;
  busDeduction: string;
}

export interface AttendanceFilters {
  month: string;
  date: string;
  status: string;
  shift: string;
  search: string;
  from?: string;
  to?: string;
}

export interface HoursBreakdown {
  totalHrs: number;
  regularHrs: number;
  overtimeHrs: number;
}

export interface AttendanceSummary extends HoursBreakdown {
  daysLogged: number;
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error';
}
