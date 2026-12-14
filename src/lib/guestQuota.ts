/**
 * Guest export quota state management and daily tracking (3 free exports per calendar day for guests).
 */

export const GUEST_EXPORT_QUOTA_KEY = 'clipvault.guestExportQuota.v1';
export const MAX_FREE_GUEST_EXPORTS = 3;

export interface GuestExportQuotaState {
  dateStr: string; // YYYY-MM-DD
  exportCount: number;
  updatedAt: string;
}

let memoryQuotaStore: GuestExportQuotaState | null = null;

function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function loadGuestExportQuota(): GuestExportQuotaState {
  const today = getTodayDateString();
  const defaults: GuestExportQuotaState = {
    dateStr: today,
    exportCount: 0,
    updatedAt: new Date().toISOString(),
  };

  let raw: string | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      raw = window.localStorage.getItem(GUEST_EXPORT_QUOTA_KEY);
    }
  } catch {
    // ignore
  }

  let parsed: Partial<GuestExportQuotaState> | null = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  const stored = parsed || memoryQuotaStore || defaults;

  const storedDate = typeof stored.dateStr === 'string' ? stored.dateStr.trim() : '';
  const storedCount =
    typeof stored.exportCount === 'number' && Number.isFinite(stored.exportCount) && stored.exportCount >= 0
      ? Math.floor(stored.exportCount)
      : 0;

  // Reset counter if calendar date changed
  if (storedDate !== today) {
    const fresh: GuestExportQuotaState = {
      dateStr: today,
      exportCount: 0,
      updatedAt: new Date().toISOString(),
    };
    saveGuestExportQuota(fresh);
    return fresh;
  }

  const result: GuestExportQuotaState = {
    dateStr: today,
    exportCount: Math.min(MAX_FREE_GUEST_EXPORTS, storedCount),
    updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : defaults.updatedAt,
  };
  memoryQuotaStore = result;
  return result;
}

export function saveGuestExportQuota(state: GuestExportQuotaState): void {
  memoryQuotaStore = state;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(GUEST_EXPORT_QUOTA_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore quota errors
  }
}

export function getRemainingGuestExports(isLoggedIn: boolean): {
  exportCount: number;
  remainingCount: number;
  maxExports: number;
  hasExhausted: boolean;
} {
  if (isLoggedIn) {
    return {
      exportCount: 0,
      remainingCount: 999,
      maxExports: MAX_FREE_GUEST_EXPORTS,
      hasExhausted: false,
    };
  }

  const quota = loadGuestExportQuota();
  const remainingCount = Math.max(0, MAX_FREE_GUEST_EXPORTS - quota.exportCount);
  return {
    exportCount: quota.exportCount,
    remainingCount,
    maxExports: MAX_FREE_GUEST_EXPORTS,
    hasExhausted: remainingCount <= 0,
  };
}

export function recordGuestExport(isLoggedIn: boolean): {
  nextQuota: GuestExportQuotaState;
  remainingCount: number;
  hasExhausted: boolean;
} {
  if (isLoggedIn) {
    return {
      nextQuota: loadGuestExportQuota(),
      remainingCount: 999,
      hasExhausted: false,
    };
  }

  const current = loadGuestExportQuota();
  const nextCount = Math.min(MAX_FREE_GUEST_EXPORTS, current.exportCount + 1);
  const nextQuota: GuestExportQuotaState = {
    dateStr: current.dateStr,
    exportCount: nextCount,
    updatedAt: new Date().toISOString(),
  };
  saveGuestExportQuota(nextQuota);
  const remainingCount = Math.max(0, MAX_FREE_GUEST_EXPORTS - nextCount);
  return {
    nextQuota,
    remainingCount,
    hasExhausted: remainingCount <= 0,
  };
}

export function formatRemainingExportsLabel(isLoggedIn: boolean): string {
  if (isLoggedIn) {
    return 'Unlimited cloud exports (Signed in)';
  }
  const { remainingCount, hasExhausted } = getRemainingGuestExports(false);
  if (hasExhausted) {
    return '0 guest exports remaining today';
  }
  if (remainingCount === 1) {
    return '1 guest export remaining today';
  }
  return `${remainingCount} guest exports remaining today`;
}
