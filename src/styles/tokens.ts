// Callers ERP Design Tokens
// Visual System for a calm, operations-focused internal ERP
// Strictly aligned with docs/CALLERS_ERP_UI_MASTER_PROMPT.md

export const colors = {
  // Exact Design System Palette Tokens
  page: '#F3F4F1',          // App background
  surface: '#FFFFFF',       // Cards, tables, panels
  line: '#E3E5E0',          // All borders and dividers (1px)
  ink: '#17202A',           // Main text
  muted: '#5C6670',         // Secondary text, labels
  navy: '#13283A',          // Sidebar, phone headers
  navy2: '#1C3549',         // Active sidebar item
  accent: '#1F3A56',        // Primary buttons, links, main chart line
  accentTint: '#E5EBF1',    // Selected rows, info notes
  gold: '#C98A24',          // Logo square, active marker, counts, bars, second chart line
  goldTint: '#F7EBD8',      // Final-payment badges, gold highlights
  
  // Status Tokens (Used strictly for statuses, never decoratively)
  ok: {
    text: '#1E7344',
    bg: '#E7F3EC',
    border: '#1E7344',
  },
  warn: {
    text: '#9A5B00',
    bg: '#FBF1E1',
    border: '#9A5B00',
  },
  bad: {
    text: '#A8271F',
    bg: '#FBEBEA',
    border: '#A8271F',
  },
  none: {
    text: '#5F6873',
    bg: '#EEF0F2',
    border: '#5F6873',
  },

  // Fixed Status Mapping Category Aliases
  status: {
    // Approved / Earned / Active / Completed
    green: {
      text: '#1E7344',
      bg: '#E7F3EC',
      border: '#1E7344',
      dot: '#1E7344',
    },
    // Waiting for approval / Pending
    amber: {
      text: '#9A5B00',
      bg: '#FBF1E1',
      border: '#9A5B00',
      dot: '#9A5B00',
    },
    // Rejected / Cancelled / Lost / Overdue
    red: {
      text: '#A8271F',
      bg: '#FBEBEA',
      border: '#A8271F',
      dot: '#A8271F',
    },
    // Not configured / Draft / Inactive / On Hold
    grey: {
      text: '#5F6873',
      bg: '#EEF0F2',
      border: '#5F6873',
      dot: '#5F6873',
    },
  },

  // Compatibility & Semantic Aliases
  border: '#E3E5E0',
  borderLight: '#EFEFEA',
  text: '#17202A',
  textSecondary: '#5C6670',
  textMuted: '#5C6670',
  navyAccent: '#1F3A56',
  goldLight: '#F7EBD8',
  brand: '#1F3A56',
  brandHover: '#13283A',
  brandLight: '#F7EBD8',
  brandBorder: '#E3E5E0',
} as const;

export const radii = {
  button: '6px',
  input: '6px',
  card: '10px',
  modal: '10px',
  pill: '9999px',
} as const;

export const spacing = {
  xs: '4px',
  sm: '8px',
  md: '16px',
  lg: '24px',
  xl: '32px',
} as const;

export const typography = {
  fontSans: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  fontMono: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
} as const;

/**
 * Format Indian Rupees consistently: ₹14,86,000
 */
export function formatRupees(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount)) return '₹0';
  return '₹' + Math.round(amount).toLocaleString('en-IN');
}

/**
 * Format Date in calm human readable format: "28 Oct 2026"
 */
export function formatDate(dateInput: string | number | Date | null | undefined): string {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Format DateTime in calm human readable format: "28 Oct 2026, 3:15 PM"
 */
export function formatDateTime(dateInput: string | number | Date | null | undefined): string {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Normalize arbitrary backend statuses to the fixed 4-colour mapping
 */
export type StatusCategory = 'green' | 'amber' | 'red' | 'grey';

export function getStatusCategory(statusRaw: string | null | undefined): {
  category: StatusCategory;
  label: string;
} {
  if (!statusRaw || !statusRaw.trim()) return { category: 'grey', label: '—' };
  const raw = statusRaw.trim();
  const s = raw.toUpperCase();

  // Green / ok: Approved, Earned, Active, Enrolled, Completed
  if (['APPROVED', 'EARNED', 'ACTIVE', 'ENROLLED', 'INITIAL_ADMISSION', 'COMPLETED', 'VERIFIED'].includes(s)) {
    let label = 'Approved';
    if (s === 'EARNED') label = 'Earned';
    if (s === 'ACTIVE') label = 'In progress';
    if (s === 'ENROLLED') label = 'Enrolled';
    if (s === 'INITIAL_ADMISSION') label = 'Seat paid';
    if (s === 'COMPLETED') label = 'Completed';
    return { category: 'green', label };
  }

  // Amber / warn: Waiting for approval, Pending review, Submitted
  if (['PENDING_REVIEW', 'PENDING_APPROVAL', 'PENDING', 'WAITING', 'SUBMITTED', 'PARTIALLY_APPROVED'].includes(s)) {
    let label = 'Waiting for approval';
    if (s === 'PARTIALLY_APPROVED') label = 'Partially approved';
    return { category: 'amber', label };
  }

  // Red / bad: Rejected, Cancelled, Lost, Overdue
  if (['REJECTED', 'CANCELLED', 'LOST', 'OVERDUE'].includes(s)) {
    let label = 'Rejected';
    if (s === 'CANCELLED') label = 'Cancelled';
    if (s === 'LOST') label = 'Lost';
    if (s === 'OVERDUE') label = 'Overdue';
    return { category: 'red', label };
  }

  // Known grey categories
  if (s === 'INACTIVE') return { category: 'grey', label: 'Inactive' };
  if (s === 'UNCONFIGURED' || s === 'NOT_CONFIGURED') return { category: 'grey', label: 'Not configured' };
  if (s === 'ON_HOLD') return { category: 'grey', label: 'On hold' };

  // Rule 13 & 14: No Draft fallback. Unknown values display raw value in grey.
  // Stage labels come dynamically from the workflow version stages.
  return { category: 'grey', label: raw };
}
