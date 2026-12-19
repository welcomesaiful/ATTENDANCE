import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AppSettings, AttendanceRecord, AttendanceSummary, ReminderSettings } from '../types';
import {
  calcHours,
  computeSummary,
  currentMonthISO,
  detectShift,
  EN_MONTHS,
  formatDateDMY,
  getDayName,
  PL_MONTHS,
} from './attendance';

export interface PdfBuildResult {
  doc: jsPDF;
  fileName: string;
  monthValue: string;
  summary: AttendanceSummary;
}

export function buildMonthlyPdf(
  records: AttendanceRecord[],
  settings: AppSettings,
  monthValue: string
): PdfBuildResult {
  const mVal = monthValue || currentMonthISO();
  const [year, month] = mVal.split('-').map(Number);
  const summary = computeSummary(records, settings.stdHours);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  doc.setFontSize(11.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Miesieczna ewidencja czasu pracy / Monthly working time records', 297.5, 28, {
    align: 'center',
  });

  const userLine =
    (settings.userName || 'MD SAIFUL ISLAM').toUpperCase() +
    (settings.employeeId ? `  (ID: ${settings.employeeId})` : '') +
    (settings.location ? `  |  ${settings.location}` : '');

  const headerBody = [
    [
      {
        content: 'Miesiac/Month',
        styles: { fontStyle: 'bold' as const, fontSize: 7.5, cellWidth: 68 },
      },
      {
        content: `${PL_MONTHS[month - 1]} ${year} / ${EN_MONTHS[month - 1]} ${year}`,
        colSpan: 6,
        styles: { halign: 'center' as const, fontStyle: 'bold' as const, fontSize: 9.5 },
      },
    ],
    [
      {
        content: 'Nazwisko i imie/\nSurname and name',
        styles: { fontStyle: 'bold' as const, fontSize: 7, cellWidth: 68 },
      },
      {
        content: userLine,
        colSpan: 6,
        styles: { halign: 'center' as const, fontStyle: 'bold' as const, fontSize: 8.5 },
      },
    ],
  ];

  const daysInMonth = new Date(year, month, 0).getDate();
  const rows: Array<unknown[]> = [];
  const rowHasWork: boolean[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const rec = records.find((r) => r.date === iso);
    if (!rec || rec.status === 'Absent' || rec.status === 'Leave') {
      rows.push([formatDateDMY(iso), getDayName(iso), rec ? rec.status : 'off', '', '', '', '']);
      rowHasWork.push(false);
    } else {
      const c = calcHours(rec.checkIn, rec.checkOut, rec.breakMin, rec.status, settings.stdHours);
      rows.push([
        formatDateDMY(iso),
        getDayName(iso),
        rec.checkIn || '',
        rec.checkOut || '',
        c.totalHrs.toFixed(0),
        '',
        '',
      ]);
      rowHasWork.push(true);
    }
  }

  rows.push([
    {
      content: 'Calkowite godziny pracy / Total Working Hours',
      colSpan: 4,
      styles: {
        fillColor: [155, 194, 230] as [number, number, number],
        fontStyle: 'bold' as const,
        halign: 'center' as const,
      },
    },
    {
      content: summary.totalHrs.toFixed(0),
      styles: {
        fillColor: [155, 194, 230] as [number, number, number],
        fontStyle: 'bold' as const,
        halign: 'center' as const,
      },
    },
    {
      content: '',
      colSpan: 2,
      styles: { fillColor: [155, 194, 230] as [number, number, number] },
    },
  ]);

  autoTable(doc, {
    startY: 38,
    margin: { top: 38, right: 20, bottom: 24, left: 20 },
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'firstPage',
    styles: {
      lineColor: [0, 0, 0],
      lineWidth: 0.5,
      fontSize: 7.5,
      textColor: [0, 0, 0],
      cellPadding: 2.5,
      minCellHeight: 19,
      valign: 'middle',
    },
    head: [
      [
        'Data/Date',
        'Dni/Days',
        'Godzina rozpoczecia\npracy/Work start time',
        'Godzina zakonczenia\npracy/Work end time',
        'Ilosc godzin/\nNumber of hours',
        "Podpis zleceniobiorcy\nContractor's signature",
        "Podpis kierownika/\nManager's signature",
      ],
    ],
    body: [...headerBody, ...rows] as never,
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      fontSize: 6.8,
      halign: 'center',
      minCellHeight: 24,
    },
    didDrawCell(data) {
      if (data.section === 'body' && data.column.index === 5 && settings.signatureData) {
        const workIdx = data.row.index - headerBody.length;
        if (workIdx >= 0 && workIdx < rowHasWork.length && rowHasWork[workIdx]) {
          const pad = 1.5;
          const imgW = Math.max(4, data.cell.width - pad * 2);
          const imgH = Math.max(4, data.cell.height - pad * 2);
          try {
            const fmt = settings.signatureData.includes('image/jpeg')
              ? 'JPEG'
              : settings.signatureData.includes('image/webp')
                ? 'WEBP'
                : 'PNG';
            doc.addImage(
              settings.signatureData,
              fmt,
              data.cell.x + pad,
              data.cell.y + pad,
              imgW,
              imgH,
              undefined,
              'FAST'
            );
          } catch {
            // ignore invalid signature image
          }
        }
      }
    },
  });

  return {
    doc,
    fileName: `Attendance_${mVal}.pdf`,
    monthValue: mVal,
    summary,
  };
}

export async function shareMonthlyPdf(
  records: AttendanceRecord[],
  settings: AppSettings,
  monthValue: string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const { doc, fileName, monthValue: mVal, summary } = buildMonthlyPdf(
    records,
    settings,
    monthValue
  );
  const blob = doc.output('blob');
  const file = new File([blob], fileName, { type: 'application/pdf' });
  const title = `My Attendance - ${mVal}`;
  const text = `Attendance Report (${mVal})\nName: ${settings.userName || 'MD Saiful Islam'}\nTotal Hours: ${summary.totalHrs.toFixed(2)} hrs | Overtime: ${summary.overtimeHrs.toFixed(2)} hrs`;

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ title, text, files: [file] });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
    }
  }

  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      doc.save(fileName);
      return 'downloaded';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
    }
  }

  doc.save(fileName);
  return 'downloaded';
}

export function exportAttendanceCsv(
  records: AttendanceRecord[],
  stdHours: number,
  monthLabel: string
): void {
  const header = [
    'Date',
    'Day',
    'Shift',
    'Status',
    'Check In',
    'Check Out',
    'Break (min)',
    'Overtime',
    'Total Hrs',
    'Notes',
  ];
  const rows = records.map((r) => {
    const c = calcHours(r.checkIn, r.checkOut, r.breakMin, r.status, stdHours);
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
  const blob = new Blob([[header.join(','), ...rows].join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Attendance_${monthLabel || 'export'}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadIosCalendarReminders(reminders: ReminderSettings): boolean {
  const events: string[] = [];
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');

  const makeEvent = (uid: string, summary: string, timeStr: string) => {
    const [hh, mm] = (timeStr || '06:00').split(':');
    const start = `${y}${m}${d}T${hh}${mm}00`;
    const endDate = new Date(y, today.getMonth(), today.getDate(), Number(hh), Number(mm) + 10);
    const end = `${endDate.getFullYear()}${String(endDate.getMonth() + 1).padStart(2, '0')}${String(endDate.getDate()).padStart(2, '0')}T${String(endDate.getHours()).padStart(2, '0')}${String(endDate.getMinutes()).padStart(2, '0')}00`;
    return [
      'BEGIN:VEVENT',
      `UID:${uid}@myattendance.app`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      'RRULE:FREQ=DAILY',
      `SUMMARY:${summary}`,
      'BEGIN:VALARM',
      'TRIGGER:PT0M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${summary}`,
      'END:VALARM',
      'END:VEVENT',
    ].join('\r\n');
  };

  if (reminders.checkInEnabled) {
    events.push(makeEvent('checkin-reminder', 'My Attendance — Shift Check-In', reminders.checkInTime));
  }
  if (reminders.checkOutEnabled) {
    events.push(makeEvent('checkout-reminder', 'My Attendance — Shift Check-Out', reminders.checkOutTime));
  }
  if (!events.length) return false;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//My Attendance//iOS Reminders//EN',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'MyAttendance_iOS_Reminders.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
