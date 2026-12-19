/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DrawSigModal,
  EntryModal,
  ExportModal,
  NotifModal,
  SettingsModal,
  syncAndroidReminders,
} from './components/AppModals';
import { OfflineToast } from './components/PWAInstallBanner';
import { HeaderLogoBadge, SplashScreen } from './components/SplashAndBrand';
import {
  AppSettings,
  AttendanceFilters,
  AttendanceRecord,
  AttendanceStatus,
  LiveSession,
  RecordsViewMode,
  ReminderSettings,
  SalaryData,
  ToastItem,
} from './types';
import {
  calcHours,
  computeSummary,
  createSampleRecords,
  currentMonthISO,
  detectShift,
  EN_MONTHS,
  filterRecords,
  formatDateDMY,
  getDayName,
  loadStoredLinkUrl,
  loadStoredLiveSession,
  loadStoredRecords,
  loadStoredReminders,
  loadStoredSalary,
  loadStoredSettings,
  normalizeUrl,
  STORAGE_KEYS,
  todayISO,
} from './utils/attendance';
import { exportAttendanceCsv } from './utils/export';

type PageTab = 'attendance' | 'salary' | 'link';

const STATUS_BADGE_MAP: Record<AttendanceStatus, string> = {
  Present: 'bg-emerald-100/90 text-emerald-700 border-emerald-200',
  Late: 'bg-amber-100/90 text-amber-700 border-amber-200',
  Absent: 'bg-rose-100/90 text-rose-700 border-rose-200',
  Leave: 'bg-sky-100/90 text-sky-700 border-sky-200',
  'Half-Day': 'bg-violet-100/90 text-violet-700 border-violet-200',
};

const CARD_THEMES: Record<AttendanceStatus, string> = {
  Present: 'bg-gradient-to-br from-emerald-50/90 via-teal-50/80 to-cyan-100/80 border-emerald-200/90 shadow-emerald-500/10',
  Late: 'bg-gradient-to-br from-amber-50/90 via-orange-50/80 to-yellow-100/80 border-amber-200/90 shadow-amber-500/10',
  Absent: 'bg-gradient-to-br from-rose-50/90 via-pink-50/80 to-red-100/80 border-rose-200/90 shadow-rose-500/10',
  Leave: 'bg-gradient-to-br from-sky-50/90 via-blue-50/80 to-indigo-100/80 border-sky-200/90 shadow-sky-500/10',
  'Half-Day': 'bg-gradient-to-br from-violet-50/90 via-fuchsia-50/80 to-purple-100/80 border-violet-200/90 shadow-violet-500/10',
};

const CAL_STYLES: Record<AttendanceStatus, string> = {
  Present: 'bg-gradient-to-br from-emerald-50/95 to-teal-100/90 border-emerald-200 text-emerald-900',
  Late: 'bg-gradient-to-br from-amber-50/95 to-orange-100/90 border-amber-200 text-amber-900',
  Absent: 'bg-gradient-to-br from-rose-50/95 to-pink-100/90 border-rose-200 text-rose-900',
  Leave: 'bg-gradient-to-br from-sky-50/95 to-blue-100/90 border-sky-200 text-sky-900',
  'Half-Day': 'bg-gradient-to-br from-violet-50/95 to-fuchsia-100/90 border-violet-200 text-violet-900',
};

export default function App() {
  const [records, setRecords] = useState<AttendanceRecord[]>(loadStoredRecords);
  const [settings, setSettings] = useState<AppSettings>(loadStoredSettings);
  const [reminders, setReminders] = useState<ReminderSettings>(loadStoredReminders);
  const [liveSession, setLiveSession] = useState<LiveSession | null>(loadStoredLiveSession);
  const [salaryData, setSalaryData] = useState<SalaryData>(loadStoredSalary);
  const [savedLinkUrl, setSavedLinkUrl] = useState<string>(loadStoredLinkUrl);
  const [linkInput, setLinkInput] = useState<string>(loadStoredLinkUrl);
  const [iframeReloadKey, setIframeReloadKey] = useState(0);

  const [currentPage, setCurrentPage] = useState<PageTab>('attendance');
  const [currentView, setCurrentView] = useState<RecordsViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table'
  );
  const [filters, setFilters] = useState<AttendanceFilters>({
    month: currentMonthISO(),
    date: '',
    status: '',
    shift: '',
    search: '',
  });
  const [salMonthPicker, setSalMonthPicker] = useState<string>(currentMonthISO());

  // Live Clock Tick
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Modals State
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [entryInitialDate, setEntryInitialDate] = useState<string | undefined>(undefined);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawSigOpen, setDrawSigOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const [alreadyRecordedModal, setAlreadyRecordedModal] = useState<{
    open: boolean;
    message: string;
    existing: AttendanceRecord | null;
  }>({ open: false, message: '', existing: null });

  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{
    open: boolean;
    message: string;
    onConfirm: () => void;
  }>({ open: false, message: '', onConfirm: () => {} });

  const [over12Modal, setOver12Modal] = useState<{
    open: boolean;
    message: string;
    pendingEntry: AttendanceRecord | null;
    isEdit: boolean;
  }>({ open: false, message: '', pendingEntry: null, isEdit: false });

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  // Persistence
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.RECORDS, JSON.stringify(records));
  }, [records]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  }, [settings]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.REMINDERS, JSON.stringify(reminders));
  }, [reminders]);
  useEffect(() => {
    if (liveSession) localStorage.setItem(STORAGE_KEYS.LIVE, JSON.stringify(liveSession));
    else localStorage.removeItem(STORAGE_KEYS.LIVE);
  }, [liveSession]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.SALARY, JSON.stringify(salaryData));
  }, [salaryData]);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.LINK, savedLinkUrl);
  }, [savedLinkUrl]);

  // Sync Android reminders & back handler
  useEffect(() => {
    syncAndroidReminders(reminders);
  }, [reminders]);

  useEffect(() => {
    window.onAndroidNotificationPermissionResult = (status, showFeedback) => {
      if (showFeedback) {
        showToast(
          status === 'granted' ? 'Phone notifications enabled!' : 'Notification permission not granted',
          status === 'granted' ? 'success' : 'info'
        );
      }
    };
    window.handleAndroidBack = () => {
      if (drawSigOpen) { setDrawSigOpen(false); return true; }
      if (over12Modal.open) { setOver12Modal((p) => ({ ...p, open: false })); return true; }
      if (deleteConfirmModal.open) { setDeleteConfirmModal((p) => ({ ...p, open: false })); return true; }
      if (alreadyRecordedModal.open) { setAlreadyRecordedModal((p) => ({ ...p, open: false })); return true; }
      if (entryModalOpen) { setEntryModalOpen(false); return true; }
      if (settingsOpen) { setSettingsOpen(false); return true; }
      if (notifOpen) { setNotifOpen(false); return true; }
      if (exportOpen) { setExportOpen(false); return true; }
      if (currentPage !== 'attendance') { setCurrentPage('attendance'); return true; }
      return false;
    };
  }, [
    drawSigOpen,
    over12Modal.open,
    deleteConfirmModal.open,
    alreadyRecordedModal.open,
    entryModalOpen,
    settingsOpen,
    notifOpen,
    exportOpen,
    currentPage,
    showToast,
  ]);

  // Escape key closes open modals
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setDrawSigOpen(false);
      setOver12Modal((p) => ({ ...p, open: false }));
      setDeleteConfirmModal((p) => ({ ...p, open: false }));
      setAlreadyRecordedModal((p) => ({ ...p, open: false }));
      setEntryModalOpen(false);
      setSettingsOpen(false);
      setNotifOpen(false);
      setExportOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Filtered records & summary
  const filtered = useMemo(() => filterRecords(records, filters), [records, filters]);
  const summary = useMemo(
    () => computeSummary(filtered, settings.stdHours),
    [filtered, settings.stdHours]
  );

  const hasFilter =
    (filters.month && filters.month !== currentMonthISO()) ||
    Boolean(filters.date || filters.status || filters.shift || filters.search.trim());

  // Live Shift computations
  const clockStr = now.toLocaleTimeString([], { hour12: false });
  const liveDateStr = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  let liveElapsed = '00:00:00';
  if (liveSession) {
    let breakMs = liveSession.totalBreakMs || 0;
    if (liveSession.isOnBreak && liveSession.breakStartTs) {
      breakMs += now.getTime() - liveSession.breakStartTs;
    }
    const activeMs = Math.max(0, now.getTime() - liveSession.checkInTs - breakMs);
    const hrs = Math.floor(activeMs / 3600000);
    const mins = Math.floor((activeMs % 3600000) / 60000);
    const secs = Math.floor((activeMs % 60000) / 1000);
    liveElapsed = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  const startLiveCheckIn = () => {
    const d = new Date();
    const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    setLiveSession({
      date: todayISO(),
      checkInTs: Date.now(),
      checkInTime: t,
      breakStartTs: null,
      totalBreakMs: 0,
      isOnBreak: false,
    });
    showToast(`Checked in at ${t}`, 'success');
  };

  const handleCheckIn = () => {
    const t = todayISO();
    const existing = records.find((r) => r.date === t);
    if (existing) {
      setAlreadyRecordedModal({
        open: true,
        existing,
        message: `Data for today (${formatDateDMY(t)}) is already recorded (${existing.checkIn || existing.status} – ${existing.checkOut || ''}). Choose to modify the existing entry, start a new entry, or cancel.`,
      });
    } else {
      startLiveCheckIn();
    }
  };

  const handleToggleBreak = () => {
    if (!liveSession) return;
    if (liveSession.isOnBreak && liveSession.breakStartTs) {
      setLiveSession({
        ...liveSession,
        totalBreakMs: (liveSession.totalBreakMs || 0) + (Date.now() - liveSession.breakStartTs),
        breakStartTs: null,
        isOnBreak: false,
      });
    } else {
      setLiveSession({
        ...liveSession,
        breakStartTs: Date.now(),
        isOnBreak: true,
      });
    }
  };

  const handleCheckOut = () => {
    if (!liveSession) return;
    const d = new Date();
    const outTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    let breakMs = liveSession.totalBreakMs || 0;
    if (liveSession.isOnBreak && liveSession.breakStartTs) {
      breakMs += Date.now() - liveSession.breakStartTs;
    }
    setRecords((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        date: liveSession.date,
        status: 'Present',
        checkIn: liveSession.checkInTime,
        checkOut: outTime,
        breakMin: Math.round(breakMs / 60000),
        notes: '',
      },
    ]);
    setLiveSession(null);
    showToast(`Checked out at ${outTime}`, 'success');
  };

  const openAddEntry = (dateStr?: string) => {
    setEditingRecord(null);
    setEntryInitialDate(dateStr);
    setEntryModalOpen(true);
  };

  const openEditEntry = (rec: AttendanceRecord) => {
    setEditingRecord(rec);
    setEntryInitialDate(undefined);
    setEntryModalOpen(true);
  };

  const commitEntrySave = (entry: AttendanceRecord, isEdit: boolean) => {
    setRecords((prev) =>
      isEdit ? prev.map((r) => (r.id === entry.id ? entry : r)) : [...prev, entry]
    );
    setOver12Modal({ open: false, message: '', pendingEntry: null, isEdit: false });
    setEntryModalOpen(false);
    setEditingRecord(null);
    showToast(isEdit ? 'Entry updated!' : 'Entry added!', 'success');
  };

  const handleEntrySubmit = (entry: AttendanceRecord, isEdit: boolean) => {
    const c = calcHours(entry.checkIn, entry.checkOut, entry.breakMin, entry.status, settings.stdHours);
    if (c.totalHrs > 12) {
      setOver12Modal({
        open: true,
        pendingEntry: entry,
        isEdit,
        message: `This entry calculates to ${c.totalHrs.toFixed(2)} hours, which is more than the 12-hour daily limit. Please modify the times or break duration.`,
      });
      return;
    }
    commitEntrySave(entry, isEdit);
  };

  const handleDeleteEntry = (rec: AttendanceRecord) => {
    setDeleteConfirmModal({
      open: true,
      message: `Are you sure you want to delete the attendance record for ${formatDateDMY(rec.date)} (${getDayName(rec.date)})? This action cannot be undone.`,
      onConfirm: () => {
        setRecords((prev) => prev.filter((r) => r.id !== rec.id));
        setDeleteConfirmModal((p) => ({ ...p, open: false }));
        showToast('Entry deleted', 'info');
      },
    });
  };

  const handleExportCsv = () => {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveTextFile === 'function') {
      const header = ['Date', 'Day', 'Shift', 'Status', 'Check In', 'Check Out', 'Break (min)', 'Overtime', 'Total Hrs', 'Notes'];
      const rows = filtered.map((r) => {
        const c = calcHours(r.checkIn, r.checkOut, r.breakMin, r.status, settings.stdHours);
        return [
          r.date,
          getDayName(r.date),
          detectShift(r.checkIn, r.checkOut),
          r.status,
          r.checkIn,
          r.checkOut,
          r.breakMin,
          c.overtimeHrs.toFixed(2),
          c.totalHrs.toFixed(2),
          `"${(r.notes || '').replace(/"/g, '""')}"`,
        ].join(',');
      });
      window.AndroidBridge.saveTextFile(
        [header.join(','), ...rows].join('\n'),
        `Attendance_${filters.month || 'export'}.csv`,
        'text/csv'
      );
      showToast('CSV saved to Downloads!', 'success');
      return;
    }
    exportAttendanceCsv(filtered, settings.stdHours, filters.month || 'export');
    showToast('CSV exported!', 'success');
  };

  const handleBackup = () => {
    const payload = { version: 2, exportedAt: new Date().toISOString(), settings, reminders, records };
    const jsonStr = JSON.stringify(payload, null, 2);
    const fileName = `MyAttendance_Backup_${todayISO()}.json`;
    if (window.AndroidBridge && typeof window.AndroidBridge.saveTextFile === 'function') {
      window.AndroidBridge.saveTextFile(jsonStr, fileName, 'application/json');
      showToast('Backup saved to Downloads — upload to Google Drive!', 'success');
      return;
    }
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup file downloaded — upload to Google Drive!', 'success');
  };

  const handleRestore = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (Array.isArray(data.records)) setRecords(data.records);
        if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
        if (data.reminders) setReminders((prev) => ({ ...prev, ...data.reminders }));
        showToast('Backup restored successfully!', 'success');
      } catch {
        showToast('Invalid backup file', 'error');
      }
    };
    reader.readAsText(file);
  };

  // Salary Calculations
  const salRate = parseFloat(salaryData.hourlyRate) || 0;
  const salHrs = parseFloat(salaryData.totalHours) || 0;
  const salPit2 = parseFloat(salaryData.pit2) || 0;
  const salRent = parseFloat(salaryData.houseRent) || 0;
  const salBus = parseFloat(salaryData.busDeduction) || 0;
  const salGross = salRate * salHrs;
  const salTotalDed = salRent + salBus;
  const salNet = salGross + salPit2 - salTotalDed;

  // Calendar grid
  const calMonthVal = filters.month || currentMonthISO();
  const [calYear, calMonth] = calMonthVal.split('-').map(Number);
  const firstDay = new Date(calYear, calMonth - 1, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth, 0).getDate();
  const tISO = todayISO();

  const metaParts = [settings.employeeId, settings.location].filter(Boolean);
  const hasReminders = reminders.checkInEnabled || reminders.checkOutEnabled;

  const switchPage = (page: PageTab) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <SplashScreen />

      {/* Animated Vibrant Aurora Backdrop */}
      <div className="aurora-bg" aria-hidden="true">
        <div className="aurora-orb aurora-orb-1" />
        <div className="aurora-orb aurora-orb-2" />
        <div className="aurora-orb aurora-orb-3" />
      </div>

      {/* Fixed Glass Top Bar */}
      <header className="fixed top-0 left-0 right-0 z-30 glass-nav border-b border-white/75 safe-top safe-x">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 h-[52px] sm:h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <HeaderLogoBadge />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <h1 className="text-[15px] sm:text-base font-extrabold tracking-tight bg-gradient-to-r from-indigo-700 via-fuchsia-600 to-rose-600 bg-clip-text text-transparent truncate">
                  My Attendance
                </h1>
                <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-extrabold tracking-wide uppercase bg-gradient-to-r from-violet-500/15 via-fuchsia-500/15 to-rose-500/15 text-fuchsia-700 border border-fuchsia-300/60">
                  Live
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="group flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-violet-700 transition truncate max-w-[195px] sm:max-w-sm cursor-pointer"
                title="Click to edit name, ID & location"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 shrink-0" />
                <span className="truncate">{settings.userName || 'MD Saiful Islam'}</span>
                {metaParts.length > 0 && (
                  <span className="hidden md:inline text-[10px] font-medium text-slate-400 truncate">
                    • {metaParts.join(' · ')}
                  </span>
                )}
                <svg
                  className="w-2.5 h-2.5 shrink-0 opacity-65 group-hover:opacity-100 transition"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536M9 11l6-6 3 3-6 6H9v-3z" />
                </svg>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="w-9 h-9 p-2 rounded-xl bg-white/75 hover:bg-white text-violet-700 border border-white/90 shadow-sm hover:shadow-md hover:shadow-violet-500/15 active:scale-95 transition relative flex items-center justify-center cursor-pointer"
              title="Phone Reminders"
              aria-label="Phone Reminders"
            >
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.1" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
              {hasReminders && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white animate-pulse" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="w-9 h-9 p-2 rounded-xl bg-white/75 hover:bg-white text-fuchsia-700 border border-white/90 shadow-sm hover:shadow-md hover:shadow-fuchsia-500/15 active:scale-95 transition flex items-center justify-center cursor-pointer"
              title="Settings"
              aria-label="Settings"
            >
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.1" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-5 md:px-6 pt-4 sm:pt-6 space-y-4 sm:space-y-5 safe-x">
        {/* ================= ATTENDANCE PAGE ================= */}
        {currentPage === 'attendance' && (
          <>
            {/* Live Check-In / Check-Out Hero Dashboard */}
            <section className="animate-section hero-gradient rounded-[28px] p-5 sm:p-6 md:p-7 text-white relative overflow-hidden">
              <div className="absolute -top-20 -right-16 w-64 h-64 rounded-full bg-white/15 blur-3xl pointer-events-none" />
              <div className="absolute -bottom-20 -left-16 w-64 h-64 rounded-full bg-cyan-300/20 blur-3xl pointer-events-none" />
              <svg className="hidden md:block absolute right-6 -bottom-4 w-44 h-44 text-white/[0.08] pointer-events-none" viewBox="0 0 48 48" fill="none">
                <rect x="9" y="10" width="30" height="29" rx="8.5" stroke="currentColor" strokeWidth="2.6" />
                <path d="M16.5 7.5V13M31.5 7.5V13" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                <path d="M17.5 28.5L22 33L31.5 23.5" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>

              <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-5">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/20 border border-white/30 text-xs font-bold backdrop-blur-md shadow-sm">
                      <span
                        className={
                          !liveSession
                            ? 'w-2.5 h-2.5 rounded-full bg-amber-300 ring-4 ring-amber-300/25'
                            : liveSession.isOnBreak
                              ? 'w-2.5 h-2.5 rounded-full bg-amber-300 ring-4 ring-amber-300/30 animate-pulse'
                              : 'w-2.5 h-2.5 rounded-full bg-emerald-300 ring-4 ring-emerald-300/30 animate-pulse'
                        }
                      />
                      <span>
                        {!liveSession
                          ? 'Ready to Check In'
                          : liveSession.isOnBreak
                            ? 'On Break'
                            : `Checked In at ${liveSession.checkInTime}`}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/15 border border-white/15 text-xs font-semibold backdrop-blur-md">
                      <svg className="w-3.5 h-3.5 text-cyan-200" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span>
                        Elapsed:{' '}
                        <span className="font-extrabold tabular-nums text-cyan-100">{liveElapsed}</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-baseline gap-x-3.5 gap-y-1 flex-wrap">
                    <h2 className="text-4xl sm:text-5xl md:text-[54px] leading-none font-extrabold tracking-tight tabular-nums drop-shadow-sm">
                      {clockStr}
                    </h2>
                    <span className="text-sm sm:text-base font-semibold text-white/90">{liveDateStr}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
                  {!liveSession ? (
                    <button
                      type="button"
                      onClick={handleCheckIn}
                      className="flex-1 md:flex-none min-h-[48px] px-6 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-500 hover:from-emerald-300 hover:to-teal-400 active:scale-[0.97] text-white font-extrabold text-sm shadow-lg shadow-emerald-950/25 border border-white/30 transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
                      </svg>
                      Check In
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleToggleBreak}
                        className="flex-1 md:flex-none min-h-[48px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 active:scale-[0.97] text-white font-extrabold text-sm shadow-lg shadow-amber-950/25 border border-white/30 transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span>{liveSession.isOnBreak ? 'Resume Work' : 'Start Break'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCheckOut}
                        className="flex-1 md:flex-none min-h-[48px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 active:scale-[0.97] text-white font-extrabold text-sm shadow-lg shadow-rose-950/25 border border-white/30 transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                        </svg>
                        Check Out
                      </button>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Vibrant Colorful Glass KPI Summary Cards */}
            <section className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
              <div className="glass kpi-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 flex items-center gap-3">
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-cyan-400 via-sky-500 to-blue-600 opacity-85" />
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-cyan-400 via-sky-500 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/30 shrink-0">
                  <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-sky-700 truncate">Total Hours</p>
                  <p className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">{summary.totalHrs.toFixed(2)}</p>
                </div>
              </div>

              <div className="glass kpi-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 flex items-center gap-3">
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-400 via-teal-500 to-cyan-500 opacity-85" />
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-500 to-green-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/30 shrink-0">
                  <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 truncate">Regular Hrs</p>
                  <p className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">{summary.regularHrs.toFixed(2)}</p>
                </div>
              </div>

              <div className="glass kpi-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 flex items-center gap-3">
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 opacity-85" />
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 text-white flex items-center justify-center shadow-lg shadow-orange-500/30 shrink-0">
                  <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-orange-700 truncate">Overtime Hrs</p>
                  <p className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">{summary.overtimeHrs.toFixed(2)}</p>
                </div>
              </div>

              <div className="glass kpi-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 flex items-center gap-3">
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-fuchsia-500 via-violet-500 to-indigo-600 opacity-85" />
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-fuchsia-500 via-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-fuchsia-500/30 shrink-0">
                  <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-fuchsia-700 truncate">Days Logged</p>
                  <p className="text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums">{summary.daysLogged}</p>
                </div>
              </div>
            </section>

            {/* Toolbar: Filters, View Switcher & Attendance Records */}
            <section className="animate-section glass rounded-[28px] p-4 sm:p-5 md:p-6 space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-12 gap-2.5 sm:gap-3 items-end">
                <div className="lg:col-span-2">
                  <label className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-violet-700 mb-1">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    Month
                  </label>
                  <input
                    type="month"
                    value={filters.month}
                    onChange={(e) => setFilters({ ...filters, month: e.target.value })}
                    className="glass-input w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl border border-violet-200/90 text-sm font-semibold text-slate-800 focus:outline-none focus:border-violet-400"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-sky-700 mb-1">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Date
                  </label>
                  <input
                    type="date"
                    value={filters.date}
                    onChange={(e) => setFilters({ ...filters, date: e.target.value })}
                    className="glass-input w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl border border-sky-200/90 text-sm font-medium text-slate-800 focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 mb-1">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Status
                  </label>
                  <select
                    value={filters.status}
                    onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                    className="glass-input w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl border border-emerald-200/90 text-sm font-medium text-slate-800 focus:outline-none focus:border-emerald-400"
                  >
                    <option value="">All Statuses</option>
                    <option value="Present">Present</option>
                    <option value="Late">Late</option>
                    <option value="Half-Day">Half-Day</option>
                    <option value="Absent">Absent</option>
                    <option value="Leave">Leave</option>
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-700 mb-1">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
                    </svg>
                    Shift
                  </label>
                  <select
                    value={filters.shift}
                    onChange={(e) => setFilters({ ...filters, shift: e.target.value })}
                    className="glass-input w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl border border-amber-200/90 text-sm font-medium text-slate-800 focus:outline-none focus:border-amber-400"
                  >
                    <option value="">All Shifts</option>
                    <option value="Day">Day Shift</option>
                    <option value="Night">Night Shift</option>
                  </select>
                </div>

                <div className={`col-span-2 md:col-span-2 ${hasFilter ? 'lg:col-span-3' : 'lg:col-span-4'}`}>
                  <label className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-fuchsia-700 mb-1">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
                    </svg>
                    Quick Search
                  </label>
                  <input
                    type="text"
                    placeholder="Search day, date, time, status, notes..."
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                    className="glass-input w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-fuchsia-200/90 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-fuchsia-400"
                  />
                </div>

                {hasFilter && (
                  <div className="col-span-2 md:col-span-1 lg:col-span-1">
                    <button
                      type="button"
                      onClick={() =>
                        setFilters({ month: currentMonthISO(), date: '', status: '', shift: '', search: '' })
                      }
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-rose-50/90 hover:bg-rose-100 text-rose-700 border border-rose-200 text-sm font-bold transition flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {/* View Switcher & Primary Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                <div className="grid grid-cols-3 sm:inline-flex p-1 rounded-2xl bg-white/70 border border-white/90 shadow-inner gap-1">
                  {(['table', 'cards', 'calendar'] as RecordsViewMode[]).map((v) => {
                    const active = currentView === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setCurrentView(v)}
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center justify-center gap-1.5 capitalize cursor-pointer ${
                          active
                            ? 'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 text-white shadow-md shadow-fuchsia-500/25'
                            : 'text-slate-600 hover:bg-white/80 hover:text-violet-700'
                        }`}
                      >
                        {v === 'table' && (
                          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.1" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        )}
                        {v === 'cards' && (
                          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.1" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                          </svg>
                        )}
                        {v === 'calendar' && (
                          <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.1" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                        )}
                        {v}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openAddEntry()}
                    className="min-h-[44px] px-3 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 hover:from-violet-500 hover:to-pink-500 active:scale-[0.97] text-white text-xs sm:text-sm font-bold shadow-md shadow-fuchsia-500/25 transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.6" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    <span>Add</span>
                    <span className="hidden sm:inline">Entry</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportOpen(true)}
                    className="min-h-[44px] px-3 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 via-pink-600 to-orange-500 hover:from-rose-400 hover:to-orange-400 active:scale-[0.97] text-white text-xs sm:text-sm font-bold shadow-md shadow-rose-500/25 transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                    </svg>
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="min-h-[44px] px-3 sm:px-4 py-2.5 rounded-xl bg-white/85 hover:bg-white active:scale-[0.97] text-sky-700 border border-sky-200/90 text-xs sm:text-sm font-bold shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    CSV
                  </button>
                </div>
              </div>

              {/* TABLE VIEW */}
              {currentView === 'table' && (
                <div className="overflow-x-auto touch-scroll-x rounded-2xl border border-white/85 shadow-sm bg-white/55 backdrop-blur-md">
                  <table className="w-full text-left border-collapse min-w-[900px]">
                    <thead>
                      <tr className="bg-gradient-to-r from-violet-100/95 via-fuchsia-100/95 to-sky-100/95 text-[11px] font-extrabold uppercase tracking-wider text-violet-900 border-b border-violet-200/80">
                        <th className="px-3.5 py-3.5 border-r border-white/70">Date</th>
                        <th className="px-3.5 py-3.5 border-r border-white/70">Day &amp; Shift</th>
                        <th className="px-3.5 py-3.5 border-r border-white/70">Status</th>
                        <th className="px-3.5 py-3.5 border-r border-white/70">Check In</th>
                        <th className="px-3.5 py-3.5 border-r border-white/70">Check Out</th>
                        <th className="px-3.5 py-3.5 border-r border-white/70">Break</th>
                        <th className="px-3.5 py-3.5 border-r border-white/70">Overtime</th>
                        <th className="px-3.5 py-3.5 border-r border-white/70">Total Hrs</th>
                        <th className="px-3.5 py-3.5 border-r border-white/70">Actions</th>
                        <th className="px-3.5 py-3.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-violet-100/80 text-sm">
                      {filtered.map((r, i) => {
                        const c = calcHours(r.checkIn, r.checkOut, r.breakMin, r.status, settings.stdHours);
                        const shift = detectShift(r.checkIn, r.checkOut);
                        return (
                          <tr
                            key={r.id}
                            className={`${i % 2 === 0 ? 'bg-white/65' : 'bg-violet-50/45'} hover:bg-white/95 transition`}
                          >
                            <td className="px-3.5 py-3 font-bold text-slate-800 border-r border-white/70 whitespace-nowrap">
                              {formatDateDMY(r.date)}
                            </td>
                            <td className="px-3.5 py-3 border-r border-white/70 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span className="font-medium text-slate-700">{getDayName(r.date)}</span>
                                {r.checkIn && (
                                  <span
                                    className={
                                      shift === 'Night'
                                        ? 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100/90 text-indigo-700 border border-indigo-200'
                                        : 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100/90 text-amber-700 border border-amber-200'
                                    }
                                  >
                                    {shift}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3.5 py-3 border-r border-white/70">
                              <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${STATUS_BADGE_MAP[r.status]}`}>
                                {r.status}
                              </span>
                            </td>
                            <td className="px-3.5 py-3 font-mono text-xs font-semibold border-r border-white/70">
                              {r.checkIn || '—'}
                            </td>
                            <td className="px-3.5 py-3 font-mono text-xs font-semibold border-r border-white/70">
                              {r.checkOut || '—'}
                            </td>
                            <td className="px-3.5 py-3 text-xs border-r border-white/70">
                              {r.breakMin ? `${r.breakMin}m` : '—'}
                            </td>
                            <td className="px-3.5 py-3 font-bold text-orange-600 border-r border-white/70 tabular-nums">
                              {c.overtimeHrs.toFixed(2)}
                            </td>
                            <td className="px-3.5 py-3 font-extrabold text-violet-700 border-r border-white/70 tabular-nums">
                              {c.totalHrs.toFixed(2)}
                            </td>
                            <td className="px-3.5 py-3 border-r border-white/70 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditEntry(r)}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-700 text-xs font-bold transition cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEntry(r)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 text-xs font-bold transition cursor-pointer"
                                >
                                  Del
                                </button>
                              </div>
                            </td>
                            <td className="px-3.5 py-3 text-xs text-slate-600 max-w-[180px] truncate">
                              {r.notes || ''}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {filtered.length > 0 && (
                      <tfoot className="bg-gradient-to-r from-sky-100/95 via-indigo-100/95 to-fuchsia-100/95 font-bold text-slate-900 border-t-2 border-violet-200">
                        <tr>
                          <td colSpan={6} className="px-3.5 py-3.5 text-right text-xs uppercase tracking-wider text-slate-700">
                            Totals ({summary.daysLogged} entries)
                          </td>
                          <td className="px-3.5 py-3.5 text-orange-700 tabular-nums">{summary.overtimeHrs.toFixed(2)}</td>
                          <td className="px-3.5 py-3.5 text-violet-800 tabular-nums">{summary.totalHrs.toFixed(2)}</td>
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              )}

              {/* CARDS VIEW */}
              {currentView === 'cards' && filtered.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  {filtered.map((r) => {
                    const c = calcHours(r.checkIn, r.checkOut, r.breakMin, r.status, settings.stdHours);
                    const shift = detectShift(r.checkIn, r.checkOut);
                    return (
                      <div
                        key={r.id}
                        className={`rounded-2xl border p-4 backdrop-blur-md shadow-md space-y-3 transition hover:-translate-y-0.5 hover:shadow-lg ${CARD_THEMES[r.status]}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-extrabold text-slate-900">{formatDateDMY(r.date)}</p>
                            <p className="text-xs text-slate-600 flex items-center gap-1.5 mt-0.5">
                              {getDayName(r.date)}{' '}
                              {r.checkIn && (
                                <span
                                  className={
                                    shift === 'Night'
                                      ? 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100/90 text-indigo-700 border border-indigo-200'
                                      : 'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100/90 text-amber-700 border border-amber-200'
                                  }
                                >
                                  {shift}
                                </span>
                              )}
                            </p>
                          </div>
                          <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${STATUS_BADGE_MAP[r.status]}`}>
                            {r.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1.5 text-center bg-white/75 backdrop-blur rounded-xl p-2 text-xs border border-white/90">
                          <div>
                            <span className="block text-[10px] font-semibold text-slate-500">In</span>
                            <strong className="tabular-nums">{r.checkIn || '—'}</strong>
                          </div>
                          <div>
                            <span className="block text-[10px] font-semibold text-slate-500">Out</span>
                            <strong className="tabular-nums">{r.checkOut || '—'}</strong>
                          </div>
                          <div>
                            <span className="block text-[10px] font-semibold text-slate-500">OT</span>
                            <strong className="text-orange-600 tabular-nums">{c.overtimeHrs.toFixed(1)}h</strong>
                          </div>
                          <div>
                            <span className="block text-[10px] font-semibold text-slate-500">Total</span>
                            <strong className="text-violet-700 tabular-nums">{c.totalHrs.toFixed(2)}h</strong>
                          </div>
                        </div>
                        {r.notes && (
                          <p className="text-xs text-slate-600 truncate bg-white/55 px-2.5 py-1.5 rounded-lg border border-white/70">
                            {r.notes}
                          </p>
                        )}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => openEditEntry(r)}
                            className="flex-1 min-h-[40px] py-2 rounded-xl bg-white/85 hover:bg-white text-indigo-700 border border-indigo-200/80 text-xs font-bold shadow-sm active:scale-95 transition cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(r)}
                            className="flex-1 min-h-[40px] py-2 rounded-xl bg-white/85 hover:bg-white text-rose-700 border border-rose-200/80 text-xs font-bold shadow-sm active:scale-95 transition cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* CALENDAR VIEW */}
              {currentView === 'calendar' && (
                <div className="space-y-3.5 sm:space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-pink-500 text-white flex items-center justify-center shadow-md shadow-violet-500/25 shrink-0">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                      </div>
                      <div>
                        <h3 className="text-lg sm:text-xl font-extrabold bg-gradient-to-r from-violet-700 via-fuchsia-600 to-rose-600 bg-clip-text text-transparent">
                          {EN_MONTHS[calMonth - 1]} {calYear}
                        </h3>
                        <p className="text-xs text-slate-600">Tap any date to add or edit attendance</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10px] sm:text-[11px] font-bold">
                      <span className="px-2.5 py-1 rounded-full bg-emerald-100/90 text-emerald-700 border border-emerald-200">● Present</span>
                      <span className="px-2.5 py-1 rounded-full bg-amber-100/90 text-amber-700 border border-amber-200">● Late</span>
                      <span className="px-2.5 py-1 rounded-full bg-rose-100/90 text-rose-700 border border-rose-200">● Absent</span>
                      <span className="px-2.5 py-1 rounded-full bg-sky-100/90 text-sky-700 border border-sky-200">● Leave</span>
                      <span className="px-2.5 py-1 rounded-full bg-violet-100/90 text-violet-700 border border-violet-200">● Half-Day</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider">
                    <div className="py-1.5 rounded-xl bg-rose-100/85 text-rose-700 border border-rose-200/60">Sun</div>
                    <div className="py-1.5 rounded-xl bg-amber-100/85 text-amber-700 border border-amber-200/60">Mon</div>
                    <div className="py-1.5 rounded-xl bg-emerald-100/85 text-emerald-700 border border-emerald-200/60">Tue</div>
                    <div className="py-1.5 rounded-xl bg-sky-100/85 text-sky-700 border border-sky-200/60">Wed</div>
                    <div className="py-1.5 rounded-xl bg-indigo-100/85 text-indigo-700 border border-indigo-200/60">Thu</div>
                    <div className="py-1.5 rounded-xl bg-violet-100/85 text-violet-700 border border-violet-200/60">Fri</div>
                    <div className="py-1.5 rounded-xl bg-fuchsia-100/85 text-fuchsia-700 border border-fuchsia-200/60">Sat</div>
                  </div>
                  <div className="grid grid-cols-7 gap-1 sm:gap-2">
                    {Array.from({ length: firstDay }).map((_, idx) => (
                      <div key={`pad-${idx}`} />
                    ))}
                    {Array.from({ length: daysInMonth }).map((_, idx) => {
                      const d = idx + 1;
                      const iso = `${calYear}-${String(calMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                      const rec = records.find((r) => r.date === iso);
                      const isToday = iso === tISO;
                      const c = rec
                        ? calcHours(rec.checkIn, rec.checkOut, rec.breakMin, rec.status, settings.stdHours)
                        : null;
                      return (
                        <button
                          key={iso}
                          type="button"
                          onClick={() => (rec ? openEditEntry(rec) : openAddEntry(iso))}
                          className={`min-h-[64px] sm:min-h-[84px] md:min-h-[92px] p-1.5 sm:p-2 rounded-xl sm:rounded-2xl border text-left flex flex-col justify-between transition active:scale-95 hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
                            rec
                              ? CAL_STYLES[rec.status]
                              : 'bg-white/75 border-white/90 text-slate-700 hover:bg-violet-50/80'
                          } ${isToday ? 'ring-2 ring-fuchsia-500 shadow-md shadow-fuchsia-500/20' : ''}`}
                        >
                          <span
                            className={`inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-lg text-[11px] sm:text-xs font-extrabold ${
                              isToday ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white' : ''
                            }`}
                          >
                            {d}
                          </span>
                          {rec && c ? (
                            <div className="text-[9px] sm:text-xs font-bold leading-tight w-full">
                              <div className="tabular-nums">{c.totalHrs.toFixed(1)}h</div>
                              <div className="opacity-75 truncate hidden sm:block">
                                {rec.checkIn || rec.status}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[9px] sm:text-[10px] font-semibold text-violet-500/80">+</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* EMPTY STATE */}
              {currentView !== 'calendar' && filtered.length === 0 && (
                <div className="text-center py-12 px-4 rounded-2xl bg-white/50 border border-dashed border-violet-200 text-slate-500">
                  <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-gradient-to-br from-violet-100 to-fuchsia-100 text-violet-600 flex items-center justify-center">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <p className="font-bold text-slate-700">No attendance entries found for this filter.</p>
                  <p className="text-xs mt-1">
                    Tap <strong>Add Entry</strong> or clear filters to view more records.
                  </p>
                </div>
              )}
            </section>
          </>
        )}

        {/* ================= SALARY CALCULATION PAGE ================= */}
        {currentPage === 'salary' && (
          <section className="animate-section space-y-4 sm:space-y-5">
            <div className="salary-hero-gradient rounded-[28px] p-5 sm:p-7 text-white relative overflow-hidden">
              <div className="absolute -top-16 -right-16 w-60 h-60 rounded-full bg-white/15 blur-3xl pointer-events-none" />
              <div className="absolute -bottom-16 -left-16 w-60 h-60 rounded-full bg-emerald-300/20 blur-3xl pointer-events-none" />
              <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/20 border border-white/25 text-xs font-bold backdrop-blur-md">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Salary Calculation
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Net Salary Estimator</h2>
                  <p className="text-xs sm:text-sm text-white/90">
                    Calculate your take-home money after PIT-2 additions &amp; deductions.
                  </p>
                </div>
                <div className="bg-white/20 backdrop-blur-md rounded-2xl px-5 py-3.5 text-left sm:text-right border border-white/30 shadow-lg">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-white/85">
                    Total Money (Net)
                  </p>
                  <p className="text-3xl sm:text-4xl font-extrabold tabular-nums">{salNet.toFixed(2)}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5">
              <div className="md:col-span-7 glass rounded-[28px] p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <h3 className="text-base font-extrabold text-slate-900">Salary Inputs</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="month"
                      value={salMonthPicker}
                      onChange={(e) => setSalMonthPicker(e.target.value)}
                      title="Choose month to sync hours"
                      className="glass-input min-h-[40px] px-2.5 py-1.5 rounded-xl border border-violet-200 text-xs font-bold text-violet-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const chosenMonth = salMonthPicker || currentMonthISO();
                        const list = filterRecords(records, {
                          month: chosenMonth,
                          date: '',
                          status: '',
                          shift: '',
                          search: '',
                        });
                        const s = computeSummary(list, settings.stdHours);
                        setSalaryData((prev) => ({ ...prev, totalHours: s.totalHrs.toFixed(2) }));
                        showToast(`Synced ${s.totalHrs.toFixed(2)} hrs for ${chosenMonth}!`, 'success');
                      }}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 active:scale-95 text-white text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                      Use Attendance Hours
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-violet-800 mb-1">1. Hour Rate (Net)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={salaryData.hourlyRate}
                      onChange={(e) => setSalaryData({ ...salaryData, hourlyRate: e.target.value })}
                      className="glass-input w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-violet-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-sky-800 mb-1">2. Total Hours</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={salaryData.totalHours}
                      onChange={(e) => setSalaryData({ ...salaryData, totalHours: e.target.value })}
                      className="glass-input w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-sky-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-emerald-700 mb-1">
                      3. PIT-2 Payment / Addition (+)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={salaryData.pit2}
                      onChange={(e) => setSalaryData({ ...salaryData, pit2: e.target.value })}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-sm font-semibold text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-rose-700 mb-1">
                      4. House Rent Deduction (-)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={salaryData.houseRent}
                      onChange={(e) => setSalaryData({ ...salaryData, houseRent: e.target.value })}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-rose-50/80 border border-rose-200 text-sm font-semibold text-rose-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-amber-700 mb-1">
                      5. Bus Deduction (-)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={salaryData.busDeduction}
                      onChange={(e) => setSalaryData({ ...salaryData, busDeduction: e.target.value })}
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-amber-50/80 border border-amber-200 text-sm font-semibold text-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSalaryData({
                        hourlyRate: '',
                        totalHours: '',
                        pit2: '',
                        houseRent: '',
                        busDeduction: '',
                      });
                      showToast('Salary fields cleared', 'info');
                    }}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white/80 hover:bg-white border border-slate-200 text-slate-700 text-xs sm:text-sm font-bold shadow-sm active:scale-95 transition cursor-pointer"
                  >
                    Reset Fields
                  </button>
                </div>
              </div>

              <div className="md:col-span-5 glass rounded-[28px] p-5 sm:p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <h3 className="text-base font-extrabold text-slate-900">Summary Breakdown</h3>
                  <div className="space-y-2.5 text-sm">
                    <div className="flex items-center justify-between p-3 rounded-2xl bg-sky-50/85 border border-sky-200/70">
                      <span className="font-semibold text-sky-800">Gross Salary (Rate × Hours)</span>
                      <strong className="text-sky-900 tabular-nums">{salGross.toFixed(2)}</strong>
                    </div>
                    <div className="flex items-center justify-between p-3 rounded-2xl bg-emerald-50/85 border border-emerald-200/70">
                      <span className="font-semibold text-emerald-800">PIT-2 Payment / Addition</span>
                      <strong className="text-emerald-700 tabular-nums">+{salPit2.toFixed(2)}</strong>
                    </div>
                    <div className="flex items-center justify-between p-3 rounded-2xl bg-rose-50/85 border border-rose-200/70">
                      <span className="font-semibold text-rose-800">House Rent Deduction</span>
                      <strong className="text-rose-700 tabular-nums">-{salRent.toFixed(2)}</strong>
                    </div>
                    <div className="flex items-center justify-between p-3 rounded-2xl bg-amber-50/85 border border-amber-200/70">
                      <span className="font-semibold text-amber-800">Bus Deduction</span>
                      <strong className="text-amber-700 tabular-nums">-{salBus.toFixed(2)}</strong>
                    </div>
                    <div className="flex items-center justify-between p-3 rounded-2xl bg-white/75 border border-slate-200/80">
                      <span className="font-semibold text-slate-700">Total Deductions</span>
                      <strong className="text-slate-900 tabular-nums">-{salTotalDed.toFixed(2)}</strong>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-600 text-white shadow-lg shadow-emerald-500/25 flex items-center justify-between border border-white/25">
                  <div>
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-white/90">
                      6. Total Money
                    </p>
                    <p className="text-xs text-white/85">Final take-home amount</p>
                  </div>
                  <p className="text-2xl sm:text-3xl font-extrabold tabular-nums">{salNet.toFixed(2)}</p>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ================= LINK ATTENDANCE PAGE ================= */}
        {currentPage === 'link' && (
          <section className="animate-section space-y-4">
            <div className="hero-gradient rounded-[28px] p-5 sm:p-6 text-white relative overflow-hidden">
              <div className="absolute -top-16 -right-16 w-56 h-56 rounded-full bg-white/15 blur-3xl pointer-events-none" />
              <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 border border-white/25 text-xs font-semibold backdrop-blur">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                    </svg>
                    Link Attendance
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    Embedded Attendance Webpage
                  </h2>
                  <p className="text-xs sm:text-sm text-white/85">
                    Save any web link below to interact with it directly inside this page.
                  </p>
                </div>
              </div>
            </div>

            <div className="glass rounded-3xl p-4 sm:p-5 space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const u = normalizeUrl(linkInput);
                  if (!u) return;
                  setSavedLinkUrl(u);
                  setLinkInput(u);
                  showToast('Link saved & loaded!', 'success');
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="url"
                  required
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  placeholder="https://example.com/attendance"
                  className="glass-input flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-violet-200/80 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 hover:opacity-95 active:scale-95 text-white text-sm font-bold shadow-md shadow-violet-500/25 transition shrink-0 cursor-pointer"
                >
                  Save Link
                </button>
              </form>
              {savedLinkUrl && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <p className="text-slate-600 truncate max-w-full sm:max-w-[58%]">
                    Showing: <strong className="text-violet-700">{savedLinkUrl}</strong>
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIframeReloadKey((k) => k + 1);
                        showToast('Reloading webpage...', 'info');
                      }}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-700 font-bold transition cursor-pointer"
                    >
                      Reload
                    </button>
                    <a
                      href={savedLinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] inline-flex items-center px-3 py-1.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-emerald-700 font-bold transition"
                    >
                      Open Tab
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteConfirmModal({
                          open: true,
                          message: 'Are you sure you want to clear the saved attendance link?',
                          onConfirm: () => {
                            setSavedLinkUrl('');
                            setLinkInput('');
                            setDeleteConfirmModal((p) => ({ ...p, open: false }));
                            showToast('Saved link cleared', 'info');
                          },
                        })
                      }
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold transition cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="glass rounded-3xl overflow-hidden border border-white/80">
              {!savedLinkUrl ? (
                <div className="p-10 text-center text-slate-500 space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-violet-100 text-violet-600 flex items-center justify-center">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9" />
                    </svg>
                  </div>
                  <p className="font-bold text-slate-700">No link saved yet</p>
                  <p className="text-xs">
                    Paste a web address above and click <strong>Save Link</strong> to load it interactively right here.
                  </p>
                </div>
              ) : (
                <iframe
                  key={`${savedLinkUrl}-${iframeReloadKey}`}
                  src={savedLinkUrl}
                  title="Linked Attendance Webpage"
                  className="w-full h-[68vh] min-h-[420px] bg-white border-0 block"
                  allow="fullscreen; clipboard-read; clipboard-write; geolocation"
                  sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
                />
              )}
              <p className="px-4 py-2 text-[11px] text-slate-500 bg-white/60 border-t border-white/70">
                Note: Some websites block embedded viewing for security (<code>X-Frame-Options</code>). If a page stays blank, use <strong>Open Tab</strong> above.
              </p>
            </div>
          </section>
        )}
      </main>

      {/* Fixed Bottom Menu Bar (Exact 3 Tabs: Attendance, Salary & Link Attendance) */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 glass-nav border-t border-white/80 safe-bottom safe-x"
        aria-label="Primary Navigation"
      >
        <div className="max-w-lg mx-auto grid grid-cols-3 h-[54px] sm:h-14 px-2 py-1 gap-1.5">
          {(
            [
              { id: 'attendance', label: 'Attendance' },
              { id: 'salary', label: 'Salary' },
              { id: 'link', label: 'Link Attendance' },
            ] as Array<{ id: PageTab; label: string }>
          ).map((item) => {
            const active = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchPage(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] leading-tight transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-violet-600/15 via-fuchsia-500/15 to-pink-500/15 text-violet-700 border border-violet-300/60 font-extrabold shadow-sm'
                    : 'text-slate-600 hover:text-violet-700 hover:bg-white/60 border border-transparent font-semibold'
                }`}
              >
                {item.id === 'attendance' && (
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.3" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                )}
                {item.id === 'salary' && (
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                )}
                {item.id === 'link' && (
                  <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                  </svg>
                )}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <EntryModal
        open={entryModalOpen}
        editingRecord={editingRecord}
        initialDate={entryInitialDate}
        stdHours={settings.stdHours}
        onClose={() => {
          setEntryModalOpen(false);
          setEditingRecord(null);
        }}
        onSubmit={handleEntrySubmit}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        recordCount={records.length}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={setSettings}
        onOpenDrawSig={() => setDrawSigOpen(true)}
        onBackup={handleBackup}
        onRestore={handleRestore}
        onRestoreSample={() => {
          setRecords(createSampleRecords());
          showToast('Sample data restored', 'success');
        }}
        onClearAll={() => {
          setRecords([]);
          showToast('All records cleared', 'info');
        }}
        onShowToast={showToast}
      />

      <DrawSigModal
        open={drawSigOpen}
        onClose={() => setDrawSigOpen(false)}
        onSave={(dataUrl) => {
          setSettings((prev) => ({ ...prev, signatureData: dataUrl }));
          showToast('Signature saved for PDF!', 'success');
        }}
        onShowToast={showToast}
      />

      <NotifModal
        open={notifOpen}
        reminders={reminders}
        onClose={() => setNotifOpen(false)}
        onSave={setReminders}
        onShowToast={showToast}
      />

      <ExportModal
        open={exportOpen}
        defaultMonth={filters.month}
        records={records}
        settings={settings}
        onClose={() => setExportOpen(false)}
        onShowToast={showToast}
      />

      {/* Data Already Recorded Warning Modal */}
      {alreadyRecordedModal.open && (
        <div
          className="fixed inset-0 z-50 modal-backdrop flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget)
              setAlreadyRecordedModal((p) => ({ ...p, open: false }));
          }}
        >
          <div className="modal-dialog glass-strong rounded-3xl w-full max-w-md p-6 space-y-4 overflow-y-auto">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Data Already Recorded</h3>
                <p className="text-sm text-slate-600 mt-1">{alreadyRecordedModal.message}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  const rec = alreadyRecordedModal.existing;
                  setAlreadyRecordedModal((p) => ({ ...p, open: false }));
                  if (rec) openEditEntry(rec);
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold cursor-pointer"
              >
                Modify Existing
              </button>
              <button
                type="button"
                onClick={() => {
                  setAlreadyRecordedModal((p) => ({ ...p, open: false }));
                  startLiveCheckIn();
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer"
              >
                New Entry
              </button>
              <button
                type="button"
                onClick={() => setAlreadyRecordedModal((p) => ({ ...p, open: false }))}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Warning Modal */}
      {deleteConfirmModal.open && (
        <div
          className="fixed inset-0 z-[60] modal-backdrop flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteConfirmModal((p) => ({ ...p, open: false }));
          }}
        >
          <div className="modal-dialog glass-strong rounded-3xl w-full max-w-md p-6 space-y-4 overflow-y-auto">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Delete Entry?</h3>
                <p className="text-sm text-slate-600 mt-1">{deleteConfirmModal.message}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => setDeleteConfirmModal((p) => ({ ...p, open: false }))}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={deleteConfirmModal.onConfirm}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 12-Hour Limit Warning Modal */}
      {over12Modal.open && (
        <div
          className="fixed inset-0 z-[60] modal-backdrop flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOver12Modal((p) => ({ ...p, open: false }));
          }}
        >
          <div className="modal-dialog glass-strong rounded-3xl w-full max-w-md p-6 space-y-4 overflow-y-auto">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Exceeds 12 Hours</h3>
                <p className="text-sm text-slate-600 mt-1">{over12Modal.message}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => setOver12Modal((p) => ({ ...p, open: false }))}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold cursor-pointer"
              >
                Modify Entry
              </button>
              <button
                type="button"
                onClick={() => {
                  if (over12Modal.pendingEntry) {
                    commitEntrySave(over12Modal.pendingEntry, over12Modal.isEdit);
                  }
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-bold cursor-pointer"
              >
                Save Anyway
              </button>
              <button
                type="button"
                onClick={() => setOver12Modal((p) => ({ ...p, open: false }))}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Container */}
      <div
        className="fixed left-3 right-3 sm:left-auto sm:right-4 z-[70] space-y-2 pointer-events-none flex flex-col items-center sm:items-end"
        style={{ top: 'calc(var(--header-height) + var(--safe-top) + 0.5rem)' }}
      >
        {toasts.map((t) => {
          const colors =
            t.type === 'success'
              ? 'bg-gradient-to-r from-emerald-500 to-teal-600 border-emerald-300/60'
              : t.type === 'error'
                ? 'bg-gradient-to-r from-rose-500 to-pink-600 border-rose-300/60'
                : 'bg-gradient-to-r from-violet-600 to-fuchsia-600 border-violet-300/60';
          return (
            <div
              key={t.id}
              className={`${colors} text-white px-4 py-2.5 rounded-2xl shadow-xl border backdrop-blur-md text-sm font-semibold pointer-events-auto transition-all duration-300 flex items-center gap-2 max-w-sm`}
            >
              {t.type === 'success' ? (
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              )}
              <span>{t.message}</span>
            </div>
          );
        })}
      </div>

      <OfflineToast />
    </>
  );
}
