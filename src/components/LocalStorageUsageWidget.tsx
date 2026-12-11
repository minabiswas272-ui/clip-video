import { AlertTriangle, CheckCircle2, HardDrive } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  calculateLocalStorageUsage,
  formatStorageBytes,
  type RecentActivityRecord,
  type StorageCategoryBreakdown,
} from '../lib/localStorage';
import { type SavedVideoRecord } from '../lib/savedVideos';

interface LocalStorageUsageWidgetProps {
  savedVideos: SavedVideoRecord[];
  recentActivity: RecentActivityRecord[];
}

const CATEGORY_BAR_COLOR: Record<StorageCategoryBreakdown['id'], string> = {
  bookmarks: 'bg-[#EF4444]',
  recent: 'bg-[#38BDF8]',
  workspace: 'bg-[#A78BFA]',
  prefs: 'bg-[#F59E0B]',
};

export function LocalStorageUsageWidget({
  savedVideos,
  recentActivity,
}: LocalStorageUsageWidgetProps) {
  const [storageTick, setStorageTick] = useState(0);

  useEffect(() => {
    function handleStorageChange() {
      setStorageTick((prev) => prev + 1);
    }
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const usage = useMemo(() => {
    void storageTick;
    return calculateLocalStorageUsage(undefined, savedVideos.length, recentActivity.length);
  }, [savedVideos, recentActivity, storageTick]);

  const statusMeta =
    usage.status === 'near-limit'
      ? {
          label: 'Near Capacity',
          textColor: 'text-[#FCA5A5]',
          barColor: 'bg-[#EF4444]',
          Icon: AlertTriangle,
        }
      : usage.status === 'moderate'
        ? {
            label: 'Moderate Usage',
            textColor: 'text-[#FCD34D]',
            barColor: 'bg-[#F59E0B]',
            Icon: AlertTriangle,
          }
        : {
            label: 'Healthy Capacity',
            textColor: 'text-[#86EFAC]',
            barColor: 'bg-[#DC2626]',
            Icon: CheckCircle2,
          };

  const StatusIcon = statusMeta.Icon;

  return (
    <div
      data-testid="local-storage-usage-widget"
      aria-label="Local storage usage and bookmark capacity"
      className="bg-[#111827] border border-[#1E2636] rounded-xl overflow-hidden divide-y divide-[#1E2636]"
    >
      {/* Bookmark Capacity Progress Header & Bar */}
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <HardDrive className="w-4 h-4 text-[#94A3B8] shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-white">
              Local Bookmark Capacity
            </h3>
            <span aria-hidden="true" className="text-[#475569]">
              ·
            </span>
            <span
              className={`inline-flex items-center gap-1 text-xs font-medium ${statusMeta.textColor}`}
            >
              <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{statusMeta.label}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#94A3B8] font-mono tabular-nums">
            <span className="text-white font-semibold">
              {usage.bookmarkCount} / {usage.bookmarkLimit} bookmarks
            </span>
            <span aria-hidden="true" className="text-[#475569]">
              ·
            </span>
            <span>{usage.bookmarkPercent}% full</span>
            <span aria-hidden="true" className="text-[#475569]">
              ·
            </span>
            <span>{usage.bookmarkRemaining} slots left</span>
          </div>
        </div>

        {/* Accessible Bookmark Capacity Progress Bar */}
        <div
          role="progressbar"
          aria-label="Local bookmark capacity"
          aria-valuenow={usage.bookmarkPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={`${usage.bookmarkCount} of ${usage.bookmarkLimit} local bookmarks used (${usage.bookmarkPercent}%)`}
          className="h-2.5 w-full rounded-full bg-[#0B0F17] border border-[#1E2636] overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-200 ease-out ${statusMeta.barColor}`}
            style={{
              width: `${usage.bookmarkCount > 0 ? Math.max(2, usage.bookmarkPercent) : 0}%`,
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
          <span>
            Estimated browser footprint:{' '}
            <strong className="font-mono text-[#E2E8F0] tabular-nums">
              {formatStorageBytes(usage.totalBytes)}
            </strong>{' '}
            of{' '}
            <span className="font-mono text-[#CBD5E1] tabular-nums">
              {formatStorageBytes(usage.quotaBytes)}
            </span>{' '}
            quota{' '}
            <span className="font-mono tabular-nums">
              ({usage.quotaPercent < 0.1 && usage.totalBytes > 0 ? '<0.1%' : `${usage.quotaPercent}%`})
            </span>
          </span>

          <span className="font-mono tabular-nums text-[#94A3B8]">
            ~{formatStorageBytes(usage.averageBytesPerBookmark)} / bookmark avg
          </span>
        </div>
      </div>

      {/* Estimated Storage Breakdown */}
      <div className="p-4 sm:p-5 bg-[#0E1420] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#CBD5E1]">
            Estimated Local Storage Breakdown
          </p>
          <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
            Total tracked: {formatStorageBytes(usage.totalBytes)}
          </span>
        </div>

        {/* Proportional Category Share Bar */}
        {usage.totalBytes > 0 && (
          <div
            aria-hidden="true"
            className="h-1.5 w-full rounded-full bg-[#0B0F17] overflow-hidden flex gap-0.5"
          >
            {usage.categories
              .filter((cat) => cat.bytes > 0)
              .map((cat) => (
                <div
                  key={cat.id}
                  className={`h-full ${CATEGORY_BAR_COLOR[cat.id]} transition-all duration-200`}
                  style={{ width: `${Math.max(2, cat.sharePercent)}%` }}
                />
              ))}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-0.5">
          {usage.categories.map((category) => (
            <div
              key={category.id}
              data-testid={`storage-breakdown-${category.id}`}
              className="space-y-1 min-w-0"
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-xs shrink-0 ${CATEGORY_BAR_COLOR[category.id]}`}
                />
                <span className="text-xs font-medium text-[#CBD5E1] truncate">
                  {category.label}
                </span>
              </div>
              <div className="flex items-baseline gap-2 pl-4">
                <span className="font-mono text-sm font-semibold text-white tabular-nums">
                  {formatStorageBytes(category.bytes)}
                </span>
                <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                  {category.sharePercent}%
                </span>
              </div>
              <p className="pl-4 text-[11px] text-[#64748B] font-mono tabular-nums truncate">
                {category.detailLabel}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
