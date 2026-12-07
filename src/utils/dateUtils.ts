/**
 * Standard IST (Indian Standard Time, UTC+05:30) date & time formatting utilities
 */

/**
 * Formats an ISO string, Date, or date-string to Indian Standard Date format: DD-MM-YYYY (e.g. 17-10-2026)
 */
export function formatISTDate(dateInput?: string | Date | null): string {
  if (!dateInput) return '-';
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) {
      // If already in DD-MM-YYYY format, return it
      if (typeof dateInput === 'string' && /^\d{2}-\d{2}-\d{4}$/.test(dateInput)) {
        return dateInput;
      }
      return String(dateInput);
    }
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    }).replace(/\//g, '-');
  } catch {
    return String(dateInput || '-');
  }
}

/**
 * Formats an ISO string or time string to Indian Standard Time format: hh:mm A (e.g. 12:15 PM)
 */
export function formatISTTime(dateInput?: string | Date | null): string {
  if (!dateInput) return '-';
  try {
    // If it's already a formatted time string like "12:15 PM"
    if (typeof dateInput === 'string' && /^\d{1,2}:\d{2}\s?(AM|PM|am|pm)$/.test(dateInput.trim())) {
      return dateInput.trim();
    }
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) {
      return String(dateInput);
    }
    return d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).replace(/\u202f/g, ' ').toUpperCase();
  } catch {
    return String(dateInput || '-');
  }
}

/**
 * Get current date formatted for HTML date input: YYYY-MM-DD
 */
export function getCurrentInputDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Get current time formatted for HTML time input: HH:mm
 */
export function getCurrentInputTime(): string {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Convert HTML date input (YYYY-MM-DD) to display format: DD-MM-YYYY
 */
export function convertInputDateToDisplay(inputDate: string): string {
  if (!inputDate) return '-';
  const parts = inputDate.split('-');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return inputDate;
}

/**
 * Convert HTML time input (HH:mm, 24-hr) to 12-hr display: hh:mm A (e.g. 12:15 PM)
 */
export function convertInputTimeToDisplay(inputTime: string): string {
  if (!inputTime) return '-';
  const [hStr, mStr] = inputTime.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr || '0', 10);
  if (isNaN(h)) return inputTime;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const formattedH = h % 12 === 0 ? 12 : h % 12;
  const formattedM = String(m).padStart(2, '0');
  return `${formattedH}:${formattedM} ${ampm}`;
}

/**
 * Formats a date to readable format with short month: DD Mon YYYY (e.g. 15 Oct 2026)
 */
export function formatISTDateReadable(dateInput?: string | Date | null): string {
  if (!dateInput) return '-';
  try {
    if (typeof dateInput === 'string' && /^\d{2}-\d{2}-\d{4}$/.test(dateInput)) {
      const [dd, mm, yyyy] = dateInput.split('-');
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const mIdx = parseInt(mm, 10) - 1;
      return `${dd} ${monthNames[mIdx] || mm} ${yyyy}`;
    }
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return String(dateInput);
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    });
  } catch {
    return String(dateInput || '-');
  }
}

/**
 * Formats time with explicit IST designation: hh:mm A IST (e.g. 10:15 AM IST)
 */
export function formatISTTimeWithZone(dateInput?: string | Date | null): string {
  if (!dateInput) return '-';
  const t = formatISTTime(dateInput);
  if (t === '-') return '-';
  return `${t} IST`;
}

/**
 * Formats full timestamp to: DD Mon YYYY, hh:mm A IST (e.g. 15 Oct 2026, 10:15 AM IST)
 */
export function formatISTDateTime(dateInput?: string | Date | null): string {
  if (!dateInput) return '-';
  const dStr = formatISTDateReadable(dateInput);
  const tStr = formatISTTime(dateInput);
  if (dStr === '-' && tStr === '-') return '-';
  if (tStr === '-') return `${dStr} IST`;
  return `${dStr}, ${tStr} IST`;
}

/**
 * Computes the most recent meaningful activity date & time for an application:
 * Evaluates stage updates, submissions, approvals, cancellations, reviews, and updatedAt.
 */
export function getApplicationLastActivity(app: {
  createdAt?: string;
  updatedAt?: string;
  cancelledAt?: string;
  cancellationRequest?: { requestedAt?: string; reviewedAt?: string };
  stages?: Record<string, { completedAt?: string; submittedAt?: string; approvedAt?: string }>;
  stageHistory?: Array<{ completedAt?: string; submittedAt?: string; approvedAt?: string }>;
}): { date: string; time: string; fullDisplay: string; iso: string } {
  const timestamps: number[] = [];

  const addTime = (val?: string) => {
    if (!val) return;
    const t = new Date(val).getTime();
    if (!isNaN(t)) timestamps.push(t);
  };

  addTime(app.updatedAt);
  addTime(app.createdAt);
  addTime(app.cancelledAt);
  addTime(app.cancellationRequest?.requestedAt);
  addTime(app.cancellationRequest?.reviewedAt);

  if (app.stageHistory) {
    app.stageHistory.forEach((h) => {
      addTime(h.completedAt);
      addTime(h.submittedAt);
      addTime(h.approvedAt);
    });
  }

  if (app.stages) {
    Object.values(app.stages).forEach((s) => {
      addTime(s.completedAt);
      addTime(s.submittedAt);
      addTime(s.approvedAt);
    });
  }

  const latestTime = timestamps.length > 0 ? Math.max(...timestamps) : Date.now();
  const latestDate = new Date(latestTime);
  const iso = latestDate.toISOString();

  const date = formatISTDateReadable(iso);
  const time = formatISTTimeWithZone(iso);
  const fullDisplay = `${date}, ${time}`;

  return { date, time, fullDisplay, iso };
}

/**
 * Format audit timestamp in IST (Asia/Kolkata).
 * Displays: DD Mon YYYY, hh:mm A IST.
 * If timestamp is missing or unrecorded, strictly returns "Not recorded".
 */
export function formatAuditTimestamp(dateInput?: string | Date | null): string {
  if (!dateInput) return 'Not recorded';
  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    if (trimmed === '-' || trimmed === '—' || trimmed.toLowerCase() === 'not recorded') {
      return 'Not recorded';
    }
    if (trimmed.includes('IST')) {
      return trimmed;
    }
  }
  const formatted = formatISTDateTime(dateInput);
  if (!formatted || formatted === '-') return 'Not recorded';
  return formatted;
}

/**
 * Format actual event date and time in IST.
 * Resolves combinations of date string (DD-MM-YYYY), time string (hh:mm A), or ISO timestamp.
 * If unrecorded, strictly returns "Not recorded".
 */
export function formatISTEventDateTime(dateStr?: string, timeStr?: string, isoStr?: string): string {
  const d = dateStr && dateStr !== '-' && dateStr !== 'Timestamp unavailable' 
    ? (formatISTDateReadable(dateStr) !== '-' ? formatISTDateReadable(dateStr) : dateStr) 
    : '';
  const t = timeStr && timeStr !== '-' 
    ? (formatISTTime(timeStr) !== '-' ? formatISTTime(timeStr) : timeStr) 
    : '';

  if (d && t) return `${d}, ${t} IST`;
  if (d) return `${d} IST`;
  if (t) return `${t} IST`;

  if (isoStr) {
    const res = formatAuditTimestamp(isoStr);
    if (res !== 'Not recorded') return res;
  }

  return 'Not recorded';
}

/**
 * Returns time-of-day greeting strictly according to India Standard Time (Asia/Kolkata UTC+05:30):
 * - 05:00 to 11:59: "Good morning"
 * - 12:00 to 16:59: "Good afternoon"
 * - 17:00 to 04:59: "Good evening"
 */
export function getISTGreeting(): string {
  try {
    const istTimeStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    }).format(new Date());
    const [hourStr, minStr] = istTimeStr.split(':');
    const hour = parseInt(hourStr, 10);
    const minute = parseInt(minStr, 10);
    const timeVal = hour * 60 + (isNaN(minute) ? 0 : minute);

    if (timeVal >= 300 && timeVal < 720) {
      return 'Good morning';
    }
    if (timeVal >= 720 && timeVal < 1020) {
      return 'Good afternoon';
    }
    return 'Good evening';
  } catch {
    return 'Good day';
  }
}


