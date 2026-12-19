import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppSettings, AttendanceRecord, AttendanceStatus, ReminderSettings } from '../types';
import {
  calcHours,
  computeSummary,
  currentMonthISO,
  detectShift,
  filterRecords,
  getInitials,
  todayISO,
} from '../utils/attendance';
import { buildMonthlyPdf, downloadIosCalendarReminders, shareMonthlyPdf } from '../utils/export';
import { PWAInstallCard } from './PWAInstallBanner';

interface AndroidBridgeApi {
  isNotificationSupported?: () => boolean;
  getNotificationPermissionStatus?: () => string;
  requestNotificationPermission?: () => void;
  sendNotification?: (title: string, body: string) => boolean;
  scheduleReminders?: (inEn: boolean, inTime: string, outEn: boolean, outTime: string) => void;
  saveBase64File?: (b64: string, fileName: string, mime: string) => void;
  shareBase64File?: (b64: string, fileName: string, mime: string, title: string, text: string) => void;
  saveTextFile?: (text: string, fileName: string, mime: string) => void;
}

declare global {
  interface Window {
    AndroidBridge?: AndroidBridgeApi;
    handleAndroidBack?: () => boolean;
    onAndroidNotificationPermissionResult?: (status: string, showFeedback?: boolean) => void;
  }
}

export function isAndroidNotifSupported(): boolean {
  return !!(
    window.AndroidBridge &&
    typeof window.AndroidBridge.isNotificationSupported === 'function' &&
    window.AndroidBridge.isNotificationSupported()
  );
}

export function syncAndroidReminders(reminders: ReminderSettings): void {
  if (window.AndroidBridge && typeof window.AndroidBridge.scheduleReminders === 'function') {
    try {
      window.AndroidBridge.scheduleReminders(
        !!reminders.checkInEnabled,
        reminders.checkInTime || '05:45',
        !!reminders.checkOutEnabled,
        reminders.checkOutTime || '17:30'
      );
    } catch {
      // ignore bridge error
    }
  }
}

const CloseIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
  </svg>
);

/* ---------------- Add / Edit Entry Modal ---------------- */
interface EntryModalProps {
  open: boolean;
  editingRecord: AttendanceRecord | null;
  initialDate?: string;
  stdHours: number;
  onClose: () => void;
  onSubmit: (entry: AttendanceRecord, isEdit: boolean) => void;
}

export const EntryModal: React.FC<EntryModalProps> = ({
  open,
  editingRecord,
  initialDate,
  stdHours,
  onClose,
  onSubmit,
}) => {
  const [date, setDate] = useState(todayISO());
  const [status, setStatus] = useState<AttendanceStatus>('Present');
  const [checkIn, setCheckIn] = useState('06:00');
  const [checkOut, setCheckOut] = useState('17:45');
  const [breakMin, setBreakMin] = useState('45');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingRecord) {
      setDate(editingRecord.date);
      setStatus(editingRecord.status);
      setCheckIn(editingRecord.checkIn || '06:00');
      setCheckOut(editingRecord.checkOut || '17:45');
      setBreakMin(String(editingRecord.breakMin ?? 45));
      setNotes(editingRecord.notes || '');
    } else {
      setDate(initialDate || todayISO());
      setStatus('Present');
      setCheckIn('06:00');
      setCheckOut('17:45');
      setBreakMin('45');
      setNotes('');
    }
  }, [open, editingRecord, initialDate]);

  if (!open) return null;

  const preview = calcHours(checkIn, checkOut, Number(breakMin) || 0, status, stdHours);
  const shift = detectShift(checkIn, checkOut);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(
      {
        id: editingRecord ? editingRecord.id : String(Date.now()),
        date,
        status,
        checkIn,
        checkOut,
        breakMin: Number(breakMin) || 0,
        notes: notes.trim(),
      },
      Boolean(editingRecord)
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 modal-backdrop flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet glass-strong rounded-3xl w-full max-w-lg flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 flex items-center justify-between shrink-0 bg-gradient-to-r from-violet-50/70 via-fuchsia-50/60 to-transparent">
          <h3 className="text-lg font-extrabold text-slate-900">
            {editingRecord ? 'Edit Attendance Entry' : 'Add Attendance Entry'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] p-2 rounded-xl hover:bg-slate-200/60 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <CloseIcon />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              >
                <option value="Present">Present</option>
                <option value="Late">Late</option>
                <option value="Half-Day">Half-Day</option>
                <option value="Absent">Absent</option>
                <option value="Leave">Leave</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Check In</label>
              <input
                type="time"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
              <div className="flex gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() => setCheckIn('06:00')}
                  className="flex-1 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-[11px] font-bold cursor-pointer"
                >
                  06:00
                </button>
                <button
                  type="button"
                  onClick={() => setCheckIn('18:00')}
                  className="flex-1 py-1.5 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[11px] font-bold cursor-pointer"
                >
                  18:00
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Check Out</label>
              <input
                type="time"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
              <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() => setCheckOut('16:45')}
                  className="py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-[10px] font-bold cursor-pointer"
                >
                  16:45
                </button>
                <button
                  type="button"
                  onClick={() => setCheckOut('17:45')}
                  className="py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-[10px] font-bold cursor-pointer"
                >
                  17:45
                </button>
                <button
                  type="button"
                  onClick={() => setCheckOut('04:45')}
                  className="py-1.5 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[10px] font-bold cursor-pointer"
                >
                  04:45
                </button>
                <button
                  type="button"
                  onClick={() => setCheckOut('05:45')}
                  className="py-1.5 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[10px] font-bold cursor-pointer"
                >
                  05:45
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Break (min)</label>
              <input
                type="number"
                min={0}
                max={240}
                value={breakMin}
                onChange={(e) => setBreakMin(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
              <div className="flex gap-1.5 mt-1.5">
                {['15', '30', '45'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setBreakMin(m)}
                    className="flex-1 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="px-4 py-3 rounded-2xl bg-gradient-to-r from-indigo-50 via-violet-50 to-fuchsia-50 border border-indigo-200/70 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-indigo-800">
            <span>
              Hours: <span>{preview.totalHrs.toFixed(2)} hrs</span>
            </span>
            <span>
              Overtime: <span>{preview.overtimeHrs.toFixed(2)} hrs</span>
            </span>
            <span
              className={
                shift === 'Night'
                  ? 'px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800'
                  : 'px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800'
              }
            >
              {shift} Shift
            </span>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Notes</label>
            <textarea
              rows={2}
              placeholder="Optional shift note..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 hover:from-violet-500 hover:to-pink-500 text-white text-sm font-bold shadow-md shadow-fuchsia-500/25 cursor-pointer"
            >
              Save Entry
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ---------------- Settings Modal ---------------- */
interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  recordCount: number;
  onClose: () => void;
  onSaveSettings: (next: AppSettings) => void;
  onOpenDrawSig: () => void;
  onBackup: () => void;
  onRestore: (file: File) => void;
  onRestoreSample: () => void;
  onClearAll: () => void;
  onShowToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  recordCount,
  onClose,
  onSaveSettings,
  onOpenDrawSig,
  onBackup,
  onRestore,
  onRestoreSample,
  onClearAll,
  onShowToast,
}) => {
  const [userName, setUserName] = useState(settings.userName);
  const [employeeId, setEmployeeId] = useState(settings.employeeId);
  const [location, setLocation] = useState(settings.location);
  const [stdHours, setStdHours] = useState(String(settings.stdHours || 8));
  const [sigTab, setSigTab] = useState<'upload' | 'create'>('upload');
  const [devPhotoErr, setDevPhotoErr] = useState(false);

  useEffect(() => {
    if (!open) return;
    setUserName(settings.userName || 'MD Saiful Islam');
    setEmployeeId(settings.employeeId || '');
    setLocation(settings.location || '');
    setStdHours(String(settings.stdHours || 8));
  }, [open, settings]);

  if (!open) return null;

  const handleSaveProfile = () => {
    onSaveSettings({
      ...settings,
      userName: userName.trim() || 'MD Saiful Islam',
      employeeId: employeeId.trim(),
      location: location.trim(),
      stdHours: Math.max(1, parseFloat(stdHours) || 8),
    });
    onShowToast('Profile saved!', 'success');
  };

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onSaveSettings({ ...settings, signatureData: String(reader.result) });
      onShowToast('Signature uploaded for PDF!', 'success');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 modal-backdrop flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet glass-strong rounded-3xl w-full max-w-3xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 flex items-center justify-between shrink-0 bg-gradient-to-r from-violet-50/70 via-fuchsia-50/60 to-transparent">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900">Settings</h3>
            <p className="text-xs text-slate-500">Manage profile, signature for PDF, and backup/restore</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] p-2 rounded-xl hover:bg-slate-200/60 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5 rounded-2xl bg-gradient-to-br from-indigo-600 via-fuchsia-600 to-rose-500 text-white p-4 flex flex-col justify-between shadow-lg shadow-violet-500/25">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-white/25 backdrop-blur flex items-center justify-center text-lg font-extrabold shrink-0 border border-white/30">
                  {getInitials(settings.userName || 'MD Saiful Islam')}
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-white/80">
                    Current Profile
                  </p>
                  <p className="text-base font-extrabold truncate">
                    {settings.userName || 'MD Saiful Islam'}
                  </p>
                </div>
              </div>
              <div className="mt-4 space-y-1.5 text-xs bg-white/15 backdrop-blur rounded-xl p-3 border border-white/20">
                <div className="flex justify-between gap-2">
                  <span className="text-white/80">Employee ID:</span>
                  <strong className="truncate">{settings.employeeId || 'Not set'}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-white/80">Location:</span>
                  <strong className="truncate">{settings.location || 'Not set'}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-white/80">Std. Hours/Day:</span>
                  <strong>{settings.stdHours || 8} hrs</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-white/80">Saved Records:</span>
                  <strong>{recordCount}</strong>
                </div>
              </div>
            </div>

            <div className="md:col-span-7 rounded-2xl bg-white/80 border border-white p-4 space-y-3 shadow-sm">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-violet-700">
                Create / Edit Profile
              </h4>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Employee / User Name
                </label>
                <input
                  type="text"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="MD Saiful Islam"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Employee ID Number
                  </label>
                  <input
                    type="text"
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    placeholder="e.g. EMP-1024"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Location / Site
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Dhaka / Site A"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex-1 min-w-[140px]">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Standard Work Hours/Day
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="16"
                    value={stdHours}
                    onChange={(e) => setStdHours(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  className="min-h-[42px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 hover:from-violet-500 hover:to-pink-500 text-white text-sm font-bold shadow-md cursor-pointer"
                >
                  Save Profile
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white/80 border border-white p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                  Contractor Signature (PDF)
                </h4>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                  Auto-fit Cell
                </span>
              </div>
              <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 gap-1">
                <button
                  type="button"
                  onClick={() => setSigTab('upload')}
                  className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    sigTab === 'upload'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Upload
                </button>
                <button
                  type="button"
                  onClick={() => setSigTab('create')}
                  className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    sigTab === 'create'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create Signature
                </button>
              </div>
              <div className="h-20 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden p-2">
                {settings.signatureData ? (
                  <img
                    src={settings.signatureData}
                    alt="Signature preview"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-xs font-medium text-slate-400">No signature uploaded</span>
                )}
              </div>
              <div className="flex gap-2">
                {sigTab === 'upload' ? (
                  <label className="flex-1 min-h-[40px] flex items-center justify-center cursor-pointer py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold text-center transition">
                    Upload Signature
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleSignatureUpload}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenDrawSig}
                    className="flex-1 min-h-[40px] py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold text-center transition cursor-pointer"
                  >
                    Draw Signature
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onSaveSettings({ ...settings, signatureData: '' });
                    onShowToast('Signature removed', 'info');
                  }}
                  className="min-h-[40px] py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-bold cursor-pointer"
                >
                  Remove
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Automatically resizes to match the exact signature row &amp; column size in your PDF.
              </p>
            </div>

            <div className="rounded-2xl bg-white/80 border border-white p-4 space-y-3 shadow-sm flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-sky-700">
                    Google Backup &amp; Restore
                  </h4>
                  <svg className="w-4 h-4 text-sky-600" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
                  </svg>
                </div>
                <p className="text-xs text-slate-600">
                  Save a complete backup (profile, signature &amp; all records) to upload to your{' '}
                  <strong>Google Drive</strong>, or restore a saved backup file anytime.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onBackup}
                    className="min-h-[42px] py-2.5 px-3 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white text-xs font-bold shadow-sm cursor-pointer"
                  >
                    Backup File
                  </button>
                  <label className="min-h-[42px] flex items-center justify-center cursor-pointer py-2.5 px-3 rounded-xl bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold text-center transition">
                    Restore File
                    <input
                      type="file"
                      accept="application/json,.json"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onRestore(f);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-200/70 flex gap-2">
                <button
                  type="button"
                  onClick={onRestoreSample}
                  className="flex-1 min-h-[38px] py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                >
                  Restore Sample
                </button>
                <button
                  type="button"
                  onClick={onClearAll}
                  className="flex-1 min-h-[38px] py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold cursor-pointer"
                >
                  Clear All Data
                </button>
              </div>
            </div>
          </div>

          <PWAInstallCard />

          {/* Developer Information Card */}
          <div className="rounded-2xl bg-gradient-to-r from-violet-50/90 via-fuchsia-50/90 to-sky-50/90 border border-violet-200/80 p-4 shadow-sm">
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="relative shrink-0">
                {!devPhotoErr ? (
                  <img
                    src="/dev_photo.jpg"
                    alt="MD Saiful Islam"
                    onError={() => setDevPhotoErr(true)}
                    className="w-16 h-16 rounded-2xl object-cover border-2 border-white shadow-md"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-pink-500 text-white flex items-center justify-center text-xl font-extrabold border-2 border-white shadow-md">
                    MS
                  </div>
                )}
              </div>
              <div className="flex-1 text-center sm:text-left min-w-0">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-violet-100 text-violet-700 border border-violet-200 mb-1">
                  Developer Information
                </span>
                <h4 className="text-base font-extrabold text-slate-900 truncate">MD Saiful Islam</h4>
                <p className="text-xs text-slate-600">
                  Creator &amp; Developer of <strong>My Attendance</strong>
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <a
                  href="https://instagram.com/mdwhereru"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 via-pink-600 to-amber-500 hover:opacity-90 active:scale-95 text-white text-xs font-bold shadow-md transition"
                >
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2zm0 1.5A4.25 4.25 0 0 0 3.5 7.75v8.5A4.25 4.25 0 0 0 7.75 20.5h8.5a4.25 4.25 0 0 0 4.25-4.25v-8.5a4.25 4.25 0 0 0-4.25-4.25h-8.5zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 1.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm5.25-2.25a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5z" />
                  </svg>
                  @mdwhereru
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Draw Signature Modal ---------------- */
interface DrawSigModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (dataUrl: string) => void;
  onShowToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export const DrawSigModal: React.FC<DrawSigModalProps> = ({ open, onClose, onSave, onShowToast }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasDrawn, setHasDrawn] = useState(false);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, rect.width * dpr);
      canvas.height = Math.max(1, rect.height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      setHasDrawn(false);
    }, 30);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open) return null;

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  return (
    <div
      className="fixed inset-0 z-[60] modal-backdrop flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet glass-strong rounded-3xl w-full max-w-md flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 flex items-center justify-between shrink-0 bg-gradient-to-r from-emerald-50/70 via-teal-50/60 to-transparent">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900">Create Signature</h3>
            <p className="text-xs text-slate-500">Draw your signature below with finger, stylus, or mouse</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] p-2 rounded-xl hover:bg-slate-200/60 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="rounded-2xl border-2 border-dashed border-emerald-300 bg-white overflow-hidden touch-none">
            <canvas
              ref={canvasRef}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const ctx = canvasRef.current?.getContext('2d');
                if (!ctx) return;
                drawingRef.current = true;
                setHasDrawn(true);
                const { x, y } = getPos(e);
                ctx.beginPath();
                ctx.moveTo(x, y);
              }}
              onPointerMove={(e) => {
                if (!drawingRef.current) return;
                const ctx = canvasRef.current?.getContext('2d');
                if (!ctx) return;
                const { x, y } = getPos(e);
                ctx.lineTo(x, y);
                ctx.stroke();
              }}
              onPointerUp={() => {
                drawingRef.current = false;
              }}
              onPointerCancel={() => {
                drawingRef.current = false;
              }}
              className="w-full h-44 block cursor-crosshair touch-none"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                const canvas = canvasRef.current;
                const ctx = canvas?.getContext('2d');
                if (!canvas || !ctx) return;
                const rect = canvas.getBoundingClientRect();
                ctx.clearRect(0, 0, rect.width, rect.height);
                setHasDrawn(false);
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (!hasDrawn || !canvasRef.current) {
                  onShowToast('Please draw your signature first', 'error');
                  return;
                }
                onSave(canvasRef.current.toDataURL('image/png'));
                onClose();
              }}
              className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-md cursor-pointer"
            >
              Save Signature
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Phone Notifications / Reminders Modal ---------------- */
interface NotifModalProps {
  open: boolean;
  reminders: ReminderSettings;
  onClose: () => void;
  onSave: (next: ReminderSettings) => void;
  onShowToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export const NotifModal: React.FC<NotifModalProps> = ({
  open,
  reminders,
  onClose,
  onSave,
  onShowToast,
}) => {
  const [inEnabled, setInEnabled] = useState(reminders.checkInEnabled);
  const [inTime, setInTime] = useState(reminders.checkInTime);
  const [outEnabled, setOutEnabled] = useState(reminders.checkOutEnabled);
  const [outTime, setOutTime] = useState(reminders.checkOutTime);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    setInEnabled(!!reminders.checkInEnabled);
    setInTime(reminders.checkInTime || '05:45');
    setOutEnabled(!!reminders.checkOutEnabled);
    setOutTime(reminders.checkOutTime || '17:30');
  }, [open, reminders]);

  if (!open) return null;

  const androidSupported = isAndroidNotifSupported();
  let statusText = 'Not supported in this browser';
  let btnLabel = 'Enable';
  let btnGranted = false;

  if (androidSupported) {
    const s = window.AndroidBridge?.getNotificationPermissionStatus?.() || 'default';
    statusText =
      s === 'granted'
        ? 'Enabled (phone notifications active)'
        : s === 'denied'
          ? 'Disabled (tap Open Settings to allow)'
          : 'Ready (tap Enable to allow)';
    btnLabel = s === 'granted' ? 'Enabled' : s === 'denied' ? 'Open Settings' : 'Enable';
    btnGranted = s === 'granted';
  } else if ('Notification' in window) {
    statusText =
      Notification.permission === 'granted'
        ? 'Granted (notifications enabled)'
        : Notification.permission === 'denied'
          ? 'Denied (enable in browser settings)'
          : 'Default (tap Enable)';
    btnLabel = Notification.permission === 'granted' ? 'Enabled' : 'Enable';
    btnGranted = Notification.permission === 'granted';
  }

  const handleRequestPerm = async () => {
    if (androidSupported) {
      window.AndroidBridge?.requestNotificationPermission?.();
      return;
    }
    if (!('Notification' in window)) {
      onShowToast('Notifications not supported on this browser', 'error');
      return;
    }
    const res = await Notification.requestPermission();
    setTick((n) => n + 1);
    onShowToast(
      res === 'granted' ? 'Notifications enabled!' : 'Permission not granted',
      res === 'granted' ? 'success' : 'info'
    );
  };

  const handleTest = () => {
    if (androidSupported) {
      const sent = window.AndroidBridge?.sendNotification?.(
        'My Attendance',
        'Test reminder: Time to check your attendance!'
      );
      onShowToast(
        sent
          ? 'Test notification sent to your phone!'
          : 'Allow notification permission to receive alerts',
        sent ? 'success' : 'info'
      );
      return;
    }
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('My Attendance', {
        body: 'Test reminder: Time to check your attendance!',
      });
      onShowToast('Test notification sent!', 'success');
    } else {
      onShowToast('Enable notifications first to receive alerts', 'info');
    }
  };

  const handleSave = () => {
    const next: ReminderSettings = {
      ...reminders,
      checkInEnabled: inEnabled,
      checkInTime: inTime,
      checkOutEnabled: outEnabled,
      checkOutTime: outTime,
    };
    onSave(next);
    syncAndroidReminders(next);
    if (
      androidSupported &&
      (next.checkInEnabled || next.checkOutEnabled) &&
      window.AndroidBridge?.getNotificationPermissionStatus?.() !== 'granted'
    ) {
      window.AndroidBridge?.requestNotificationPermission?.();
    }
    onClose();
    onShowToast(androidSupported ? 'Phone reminders scheduled!' : 'Reminders saved!', 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 modal-backdrop flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet glass-strong rounded-3xl w-full max-w-md flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 flex items-center justify-between shrink-0 bg-gradient-to-r from-violet-50/70 via-fuchsia-50/60 to-transparent">
          <h3 className="text-lg font-extrabold text-slate-900">Phone Notifications</h3>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] p-2 rounded-xl hover:bg-slate-200/60 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-violet-50/90 border border-violet-200/70 gap-3">
            <div>
              <p className="text-xs font-bold text-slate-700">Permission Status</p>
              <p className="text-xs font-semibold text-violet-700">{statusText}</p>
            </div>
            <button
              type="button"
              onClick={handleRequestPerm}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-white text-xs font-bold shrink-0 cursor-pointer ${
                btnGranted ? 'bg-emerald-600' : 'bg-violet-600 hover:bg-violet-500'
              }`}
            >
              {btnLabel}
            </button>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label className="text-sm font-semibold text-slate-700 flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inEnabled}
                  onChange={(e) => setInEnabled(e.target.checked)}
                  className="w-4 h-4 accent-violet-600 rounded"
                />
                Check-In Reminder
              </label>
              <input
                type="time"
                value={inTime}
                onChange={(e) => setInTime(e.target.value)}
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-sm"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <label className="text-sm font-semibold text-slate-700 flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={outEnabled}
                  onChange={(e) => setOutEnabled(e.target.checked)}
                  className="w-4 h-4 accent-violet-600 rounded"
                />
                Check-Out Reminder
              </label>
              <input
                type="time"
                value={outTime}
                onChange={(e) => setOutTime(e.target.value)}
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-sm"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const ok = downloadIosCalendarReminders({
                ...reminders,
                checkInEnabled: inEnabled,
                checkInTime: inTime,
                checkOutEnabled: outEnabled,
                checkOutTime: outTime,
              });
              onShowToast(
                ok
                  ? 'iOS Calendar reminder file (.ics) downloaded!'
                  : 'Enable at least one reminder first',
                ok ? 'success' : 'error'
              );
            }}
            className="w-full min-h-[40px] py-2 rounded-xl bg-violet-100 hover:bg-violet-200 text-violet-800 text-xs font-bold cursor-pointer"
          >
            Add Daily Alarms to iOS Calendar (.ics)
          </button>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleTest}
              className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-800 text-xs font-bold cursor-pointer"
            >
              Send Test Notification
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-bold shadow-md cursor-pointer"
            >
              Save Reminders
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------- Export PDF & Share Modal ---------------- */
interface ExportModalProps {
  open: boolean;
  defaultMonth: string;
  records: AttendanceRecord[];
  settings: AppSettings;
  onClose: () => void;
  onShowToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  defaultMonth,
  records,
  settings,
  onClose,
  onShowToast,
}) => {
  const [month, setMonth] = useState(defaultMonth || currentMonthISO());
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [shift, setShift] = useState('');

  useEffect(() => {
    if (open) setMonth(defaultMonth || currentMonthISO());
  }, [open, defaultMonth]);

  const list = useMemo(
    () => filterRecords(records, { month, date: '', status, shift, search: '', from, to }),
    [records, month, status, shift, from, to]
  );
  const sum = useMemo(() => computeSummary(list, settings.stdHours), [list, settings.stdHours]);

  if (!open) return null;

  const handleDownloadPdf = () => {
    const { doc, fileName } = buildMonthlyPdf(list, settings, month);
    if (window.AndroidBridge && typeof window.AndroidBridge.saveBase64File === 'function') {
      const b64 = doc.output('datauristring').split(',')[1] || '';
      window.AndroidBridge.saveBase64File(b64, fileName, 'application/pdf');
      onShowToast('PDF saved to Downloads!', 'success');
      return;
    }
    doc.save(fileName);
    onShowToast('PDF downloaded!', 'success');
  };

  const handleSharePdf = async () => {
    const { doc, fileName, monthValue, summary } = buildMonthlyPdf(list, settings, month);
    const title = `My Attendance - ${monthValue}`;
    const text = `Attendance Report (${monthValue})\nName: ${settings.userName || 'MD Saiful Islam'}\nTotal Hours: ${summary.totalHrs.toFixed(2)} hrs | Overtime: ${summary.overtimeHrs.toFixed(2)} hrs`;

    if (window.AndroidBridge && typeof window.AndroidBridge.shareBase64File === 'function') {
      const b64 = doc.output('datauristring').split(',')[1] || '';
      window.AndroidBridge.shareBase64File(b64, fileName, 'application/pdf', title, text);
      return;
    }

    const res = await shareMonthlyPdf(list, settings, month);
    if (res === 'shared') onShowToast('PDF shared!', 'success');
    else if (res === 'downloaded')
      onShowToast('Direct sharing not supported here — PDF downloaded instead!', 'info');
  };

  return (
    <div
      className="fixed inset-0 z-50 modal-backdrop flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet glass-strong rounded-3xl w-full max-w-lg flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 flex items-center justify-between shrink-0 bg-gradient-to-r from-rose-50/70 via-pink-50/60 to-transparent">
          <h3 className="text-lg font-extrabold text-slate-900">Export PDF &amp; Share</h3>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] p-2 rounded-xl hover:bg-slate-200/60 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Month</label>
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm"
              >
                <option value="">All Statuses</option>
                <option value="Present">Present</option>
                <option value="Late">Late</option>
                <option value="Half-Day">Half-Day</option>
                <option value="Absent">Absent</option>
                <option value="Leave">Leave</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                From Date (optional)
              </label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                To Date (optional)
              </label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Shift</label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-sm"
            >
              <option value="">All Shifts</option>
              <option value="Day">Day Shift</option>
              <option value="Night">Night Shift</option>
            </select>
          </div>

          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-indigo-50 via-violet-50 to-fuchsia-50 border border-indigo-200/70 grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-[11px] font-bold text-indigo-600 uppercase">Entries</p>
              <p className="text-lg font-extrabold text-slate-900">{sum.daysLogged}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-indigo-600 uppercase">Total Hrs</p>
              <p className="text-lg font-extrabold text-slate-900">{sum.totalHrs.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-indigo-600 uppercase">Overtime</p>
              <p className="text-lg font-extrabold text-slate-900">{sum.overtimeHrs.toFixed(2)}</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="flex-1 min-h-[46px] py-3 rounded-xl bg-gradient-to-r from-rose-500 via-pink-600 to-orange-500 hover:from-rose-400 hover:to-orange-400 text-white text-sm font-bold shadow-md cursor-pointer"
            >
              Download PDF
            </button>
            <button
              type="button"
              onClick={handleSharePdf}
              className="flex-1 min-h-[46px] py-3 rounded-xl bg-gradient-to-r from-violet-600 to-sky-600 hover:from-violet-500 hover:to-sky-500 text-white text-sm font-bold shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
              </svg>
              Share PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
