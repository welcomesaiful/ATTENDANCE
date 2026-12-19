import {
  AppSettings,
  AttendanceFilters,
  AttendanceRecord,
  AttendanceStatus,
  AttendanceSummary,
  HoursBreakdown,
  LiveSession,
  ReminderSettings,
  SalaryData,
  ShiftType,
} from '../types';

export const STORAGE_KEYS = {
  RECORDS: 'my_attendance_records_v2',
  SETTINGS: 'my_attendance_settings_v2',
  REMINDERS: 'my_attendance_reminders_v2',
  LIVE: 'my_attendance_live_v2',
  SALARY: 'my_attendance_salary_v2',
  LINK: 'my_attendance_link_url_v1',
} as const;

export const DEFAULT_LINK_URL =
  'https://script.google.com/macros/s/AKfycbzYh7rhzq8FWOkko3EaqJ5VnnfXRetBzo6XwJCqvfnthfOQv1OVACovmaK7Fan21gEp7A/exec?token=ISL039emploee';

export const PL_MONTHS = [
  'Styczeń',
  'Luty',
  'Marzec',
  'Kwiecień',
  'Maj',
  'Czerwiec',
  'Lipiec',
  'Sierpień',
  'Wrzesień',
  'Październik',
  'Listopad',
  'Grudzień',
] as const;

export const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const EN_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const DEFAULT_SETTINGS: AppSettings = {
  userName: 'MD Saiful Islam',
  employeeId: '',
  location: '',
  stdHours: 8,
  signatureData: '',
  theme: 'system',
};

export const DEFAULT_REMINDERS: ReminderSettings = {
  checkInEnabled: false,
  checkInTime: '05:45',
  checkOutEnabled: false,
  checkOutTime: '17:30',
  lastFired: '',
};

export const DEFAULT_SALARY: SalaryData = {
  hourlyRate: '',
  totalHours: '',
  pit2: '',
  houseRent: '',
  busDeduction: '',
};

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function currentMonthISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function toMinutes(t: string): number | null {
  if (!t || !t.includes(':')) return null;
  const [h, m] = t.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

export function detectShift(checkIn: string, checkOut: string): ShiftType {
  const inMin = toMinutes(checkIn);
  const outMin = toMinutes(checkOut);
  if (inMin === null) return 'Day';
  if (inMin >= 16 * 60 || inMin < 5 * 60) return 'Night';
  if (outMin !== null && outMin < inMin) return 'Night';
  return 'Day';
}

export function calcHours(
  checkIn: string,
  checkOut: string,
  breakMin = 0,
  status: AttendanceStatus = 'Present',
  stdHours = 8
): HoursBreakdown {
  if (status === 'Absent' || status === 'Leave') {
    return { totalHrs: 0, regularHrs: 0, overtimeHrs: 0 };
  }
  const inMin = toMinutes(checkIn);
  const outMin = toMinutes(checkOut);
  if (inMin === null || outMin === null) {
    return { totalHrs: 0, regularHrs: 0, overtimeHrs: 0 };
  }
  let diff = outMin - inMin;
  if (diff <= 0) diff += 24 * 60; // overnight shift
  const netMin = Math.max(0, diff - (Number(breakMin) || 0));
  const totalHrs = +(netMin / 60).toFixed(2);
  const std = Number(stdHours) || 8;
  const regularHrs = +Math.min(totalHrs, std).toFixed(2);
  const overtimeHrs = +Math.max(0, totalHrs - std).toFixed(2);
  return { totalHrs, regularHrs, overtimeHrs };
}

export function formatDateDMY(iso: string): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function getDayName(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return '';
  return EN_DAYS[new Date(y, m - 1, d).getDay()] || '';
}

export function normalizeUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function createSampleRecords(): AttendanceRecord[] {
  const m = currentMonthISO();
  return [
    { id: '1', date: `${m}-01`, status: 'Present', checkIn: '06:00', checkOut: '17:45', breakMin: 45, notes: '' },
    { id: '2', date: `${m}-02`, status: 'Present', checkIn: '06:00', checkOut: '17:45', breakMin: 45, notes: '' },
    { id: '3', date: `${m}-03`, status: 'Present', checkIn: '18:00', checkOut: '05:45', breakMin: 45, notes: 'Night shift' },
    { id: '4', date: `${m}-04`, status: 'Late', checkIn: '06:30', checkOut: '17:45', breakMin: 45, notes: '' },
    { id: '5', date: `${m}-05`, status: 'Leave', checkIn: '', checkOut: '', breakMin: 0, notes: 'Approved leave' },
  ];
}

export function filterRecords(records: AttendanceRecord[], filters: AttendanceFilters): AttendanceRecord[] {
  const q = filters.search.trim().toLowerCase();
  return records
    .filter((r) => {
      if (filters.date) return r.date === filters.date;
      if (filters.from && r.date < filters.from) return false;
      if (filters.to && r.date > filters.to) return false;
      if (!filters.from && !filters.to && filters.month && !r.date.startsWith(filters.month)) {
        return false;
      }
      return true;
    })
    .filter((r) => !filters.status || r.status === filters.status)
    .filter((r) => !filters.shift || detectShift(r.checkIn, r.checkOut) === filters.shift)
    .filter((r) => {
      if (!q) return true;
      const day = getDayName(r.date).toLowerCase();
      const dmy = formatDateDMY(r.date).toLowerCase();
      const sh = detectShift(r.checkIn, r.checkOut).toLowerCase();
      return [r.date, dmy, day, r.status, r.checkIn, r.checkOut, r.notes, sh]
        .join(' ')
        .toLowerCase()
        .includes(q);
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function computeSummary(list: AttendanceRecord[], stdHours = 8): AttendanceSummary {
  let totalHrs = 0;
  let regularHrs = 0;
  let overtimeHrs = 0;
  for (const r of list) {
    const c = calcHours(r.checkIn, r.checkOut, r.breakMin, r.status, stdHours);
    totalHrs += c.totalHrs;
    regularHrs += c.regularHrs;
    overtimeHrs += c.overtimeHrs;
  }
  return {
    daysLogged: list.length,
    totalHrs,
    regularHrs,
    overtimeHrs,
  };
}

export function loadStoredRecords(): AttendanceRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RECORDS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage parse error
  }
  const sample = createSampleRecords();
  try {
    localStorage.setItem(STORAGE_KEYS.RECORDS, JSON.stringify(sample));
  } catch {
    // ignore
  }
  return sample;
}

export function loadStoredSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        userName: parsed.userName || DEFAULT_SETTINGS.userName,
        stdHours: Number(parsed.stdHours) || DEFAULT_SETTINGS.stdHours,
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_SETTINGS };
}

export function loadStoredReminders(): ReminderSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.REMINDERS);
    if (raw) return { ...DEFAULT_REMINDERS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return { ...DEFAULT_REMINDERS };
}

export function loadStoredLiveSession(): LiveSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LIVE);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return null;
}

export function loadStoredSalary(): SalaryData {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SALARY);
    if (raw) return { ...DEFAULT_SALARY, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return { ...DEFAULT_SALARY };
}

export function loadStoredLinkUrl(): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LINK);
    return raw === null ? DEFAULT_LINK_URL : raw;
  } catch {
    return DEFAULT_LINK_URL;
  }
}

export function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || 'MS'
  );
}
