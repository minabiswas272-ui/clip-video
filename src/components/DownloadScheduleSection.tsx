import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  Moon,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  computeNextOffPeakStartMs,
  formatCountdown,
  formatHourLabel,
  formatScheduledTimeLabel,
  isWithinOffPeakWindow,
  summarizeScheduleQueue,
  type OffPeakWindowConfig,
  type ScheduledDownloadItem,
  type ScheduledJobStatus,
} from '../lib/downloadScheduler';
import { formatFileSize } from '../lib/youtube';

type ScheduleFilterTab = 'all' | 'scheduled' | 'paused' | 'completed';

interface DownloadScheduleSectionProps {
  items: ScheduledDownloadItem[];
  offPeakConfig: OffPeakWindowConfig;
  nowMs: number;
  isSignedIn: boolean;
  syncError: string | null;
  onUpdateConfig: (patch: Partial<OffPeakWindowConfig>) => void;
  onOpenManualSchedule: () => void;
  onRunNow: (job: ScheduledDownloadItem) => void;
  onTogglePause: (job: ScheduledDownloadItem) => void;
  onReschedule: (job: ScheduledDownloadItem) => void;
  onRemoveJob: (jobId: string) => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onClearCompleted: () => void;
}

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => ({
  value: hour,
  label: formatHourLabel(hour),
}));

function renderStatusLabel(status: ScheduledJobStatus) {
  switch (status) {
    case 'downloading':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#38BDF8]">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          <span>Starting</span>
        </span>
      );
    case 'scheduled':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22C55E]">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Scheduled</span>
        </span>
      );
    case 'paused':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F59E0B]">
          <Pause className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Paused</span>
        </span>
      );
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#94A3B8]">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E] shrink-0" aria-hidden="true" />
          <span>Triggered</span>
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FCA5A5]">
          <AlertCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" aria-hidden="true" />
          <span>Failed</span>
        </span>
      );
    case 'canceled':
      return <span className="text-xs font-semibold text-[#64748B]">Canceled</span>;
  }
}

export function DownloadScheduleSection({
  items,
  offPeakConfig,
  nowMs,
  isSignedIn,
  syncError,
  onUpdateConfig,
  onOpenManualSchedule,
  onRunNow,
  onTogglePause,
  onReschedule,
  onRemoveJob,
  onPauseAll,
  onResumeAll,
  onClearCompleted,
}: DownloadScheduleSectionProps) {
  const [filter, setFilter] = useState<ScheduleFilterTab>('all');

  const summary = useMemo(() => summarizeScheduleQueue(items), [items]);
  const inOffPeakNow = useMemo(
    () => isWithinOffPeakWindow(nowMs, offPeakConfig),
    [nowMs, offPeakConfig]
  );
  const nextOffPeakStartMs = useMemo(
    () => computeNextOffPeakStartMs(nowMs, offPeakConfig),
    [nowMs, offPeakConfig]
  );

  const filteredItems = useMemo(() => {
    switch (filter) {
      case 'scheduled':
        return items.filter((item) => item.status === 'scheduled' || item.status === 'downloading');
      case 'paused':
        return items.filter((item) => item.status === 'paused' || item.status === 'failed');
      case 'completed':
        return items.filter((item) => item.status === 'completed' || item.status === 'canceled');
      default:
        return items;
    }
  }, [items, filter]);

  const priorityText: Record<ScheduledDownloadItem['priority'], string> = {
    high: 'High priority',
    normal: 'Normal priority',
    low: 'Low priority',
  };

  return (
    <section
      id="download-schedule"
      aria-label="Off-peak download scheduling queue"
      className="mt-14 pt-10 border-t border-[#1E2636] space-y-5 scroll-mt-24"
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
            Off-Peak Download Schedule
          </h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Queue large 4K videos, playlists, and heavy files to start automatically during low-traffic overnight hours.
            {isSignedIn ? ' Synced with your account.' : ' Saved locally on this browser.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenManualSchedule}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Schedule a Download</span>
        </button>
      </div>

      {/* Main Single-Elevation Panel */}
      <div className="bg-[#111827] border border-[#232D3F] rounded-xl overflow-hidden">
        {/* Off-Peak Window Settings Bar */}
        <div className="p-4 sm:px-6 border-b border-[#1E2636] flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-[#0E1420]">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <Moon className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                <span>Off-Peak Window</span>
              </span>
              <span className="text-[#64748B]" aria-hidden="true">
                ·
              </span>
              <span
                className={`font-mono tabular-nums ${
                  inOffPeakNow ? 'text-[#22C55E] font-semibold' : 'text-[#CBD5E1]'
                }`}
              >
                {inOffPeakNow
                  ? `Active now until ${formatHourLabel(offPeakConfig.endHour)}`
                  : `Starts in ${formatCountdown(nextOffPeakStartMs, nowMs)}`}
              </span>
            </div>
            <p className="text-xs text-[#94A3B8]">
              Configure your overnight window and concurrency limit for queued transfers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1.5">
              <label htmlFor="offpeak-start-hour" className="text-xs text-[#94A3B8] whitespace-nowrap">
                Start
              </label>
              <select
                id="offpeak-start-hour"
                aria-label="Off-peak start hour"
                value={offPeakConfig.startHour}
                onChange={(e) => onUpdateConfig({ startHour: Number(e.target.value) })}
                className="min-h-[38px] px-2.5 py-1.5 bg-[#0B0F17] border border-[#263147] rounded-lg font-mono text-xs text-white focus:outline-none focus:border-[#EF4444]"
              >
                {HOUR_OPTIONS.map((opt) => (
                  <option key={`start-${opt.value}`} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="offpeak-end-hour" className="text-xs text-[#94A3B8] whitespace-nowrap">
                End
              </label>
              <select
                id="offpeak-end-hour"
                aria-label="Off-peak end hour"
                value={offPeakConfig.endHour}
                onChange={(e) => onUpdateConfig({ endHour: Number(e.target.value) })}
                className="min-h-[38px] px-2.5 py-1.5 bg-[#0B0F17] border border-[#263147] rounded-lg font-mono text-xs text-white focus:outline-none focus:border-[#EF4444]"
              >
                {HOUR_OPTIONS.map((opt) => (
                  <option key={`end-${opt.value}`} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="offpeak-concurrency" className="text-xs text-[#94A3B8] whitespace-nowrap">
                Parallel
              </label>
              <select
                id="offpeak-concurrency"
                aria-label="Maximum parallel scheduled downloads"
                value={offPeakConfig.maxConcurrent}
                onChange={(e) => onUpdateConfig({ maxConcurrent: Number(e.target.value) })}
                className="min-h-[38px] px-2.5 py-1.5 bg-[#0B0F17] border border-[#263147] rounded-lg font-mono text-xs text-white focus:outline-none focus:border-[#EF4444]"
              >
                <option value={1}>1 file</option>
                <option value={2}>2 files</option>
                <option value={3}>3 files</option>
              </select>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={offPeakConfig.autoRunEnabled}
              onClick={() => onUpdateConfig({ autoRunEnabled: !offPeakConfig.autoRunEnabled })}
              className={`inline-flex items-center gap-2 min-h-[38px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                offPeakConfig.autoRunEnabled
                  ? 'bg-[#161E2E] border-[#22C55E]/50 text-white hover:bg-[#1E293D]'
                  : 'bg-[#161E2E] border-[#263147] text-[#94A3B8] hover:text-white'
              }`}
            >
              <span>Auto-Start: {offPeakConfig.autoRunEnabled ? 'On' : 'Paused'}</span>
            </button>
          </div>
        </div>

        {/* Queue Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#1E2636] border-b border-[#1E2636] bg-[#111827]">
          <div className="px-4 sm:px-6 py-3.5">
            <p className="text-xs text-[#94A3B8]">Queued Jobs</p>
            <p className="font-mono text-lg font-semibold text-white tabular-nums mt-0.5">
              {summary.scheduled + summary.downloading}
              {summary.paused > 0 && (
                <span className="text-xs font-normal text-[#F59E0B] ml-1.5">
                  ({summary.paused} paused)
                </span>
              )}
            </p>
          </div>

          <div className="px-4 sm:px-6 py-3.5">
            <p className="text-xs text-[#94A3B8]">Pending Volume</p>
            <p className="font-mono text-lg font-semibold text-white tabular-nums mt-0.5">
              {summary.pendingEstimatedBytes > 0
                ? formatFileSize(summary.pendingEstimatedBytes)
                : summary.scheduled + summary.paused > 0
                  ? 'Auto'
                  : '0 MB'}
            </p>
          </div>

          <div className="px-4 sm:px-6 py-3.5">
            <p className="text-xs text-[#94A3B8]">Next Scheduled Run</p>
            <p className="font-mono text-sm sm:text-base font-semibold text-white tabular-nums mt-1 truncate">
              {summary.nextRunMs !== null
                ? offPeakConfig.autoRunEnabled
                  ? formatCountdown(summary.nextRunMs, nowMs)
                  : 'Auto-Start off'
                : 'None queued'}
            </p>
          </div>

          <div className="px-4 sm:px-6 py-3.5">
            <p className="text-xs text-[#94A3B8]">Triggered</p>
            <p className="font-mono text-lg font-semibold text-white tabular-nums mt-0.5">
              {summary.completed}
            </p>
          </div>
        </div>

        {syncError && (
          <div
            role="alert"
            className="px-5 py-3 border-b border-[#7F1D1D] bg-[#7F1D1D]/20 text-xs text-[#FCA5A5] flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" aria-hidden="true" />
            <span>{syncError}</span>
          </div>
        )}

        {/* Filter Bar & Bulk Actions */}
        {items.length > 0 && (
          <div className="px-4 sm:px-6 py-3 border-b border-[#1E2636] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Filter scheduled downloads"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#0B0F17] border border-[#232D3F] rounded-lg self-start"
            >
              {(
                [
                  { id: 'all', label: `All (${summary.total})` },
                  { id: 'scheduled', label: `Scheduled (${summary.scheduled + summary.downloading})` },
                  { id: 'paused', label: `Paused (${summary.paused + summary.failed})` },
                  { id: 'completed', label: `Triggered (${summary.completed})` },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                      active
                        ? 'bg-[#1E293D] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {summary.scheduled > 0 && (
                <button
                  type="button"
                  onClick={onPauseAll}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pause All</span>
                </button>
              )}
              {summary.paused > 0 && (
                <button
                  type="button"
                  onClick={onResumeAll}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Resume All</span>
                </button>
              )}
              {summary.completed > 0 && (
                <button
                  type="button"
                  onClick={onClearCompleted}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#7F1D1D] border border-[#263147] hover:border-[#7F1D1D] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear Triggered</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Queue Rows or Empty State */}
        {items.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-3">
            <CalendarClock className="w-8 h-8 text-[#64748B] mx-auto" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">
                No off-peak downloads queued yet
              </p>
              <p className="text-xs sm:text-sm text-[#94A3B8] max-w-md mx-auto leading-relaxed">
                Click <span className="text-[#E2E8F0] font-medium">Schedule</span> on any 4K video, audio format, direct file, or batch selection to defer large transfers to {formatHourLabel(offPeakConfig.startHour)} – {formatHourLabel(offPeakConfig.endHour)}.
              </p>
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={onOpenManualSchedule}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <Plus className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                <span>Schedule First Download</span>
              </button>
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-6 text-center text-sm text-[#94A3B8]">
            No downloads in this filter view.
          </div>
        ) : (
          <div className="divide-y divide-[#1E2636]" data-testid="scheduled-queue-list">
            {filteredItems.map((job) => {
              const isTerminal = job.status === 'completed' || job.status === 'canceled';
              return (
                <div
                  key={job.id}
                  data-testid={`scheduled-job-${job.id}`}
                  className="px-4 sm:px-6 py-4 bg-[#0E1420] hover:bg-[#131A28] transition-colors duration-150 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  {/* Info */}
                  <div className="min-w-0 space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <p className="text-sm font-semibold text-white truncate max-w-full">
                        {job.title}
                      </p>
                      {renderStatusLabel(job.status)}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#94A3B8] tabular-nums">
                      <span className="text-[#CBD5E1]">{job.platformName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{job.formatLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{job.estimatedSizeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          job.priority === 'high' ? 'text-[#F87171] font-medium' : 'text-[#94A3B8]'
                        }
                      >
                        {priorityText[job.priority]}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-[#94A3B8]">
                      <span>{formatScheduledTimeLabel(job.scheduledForMs, nowMs)}</span>
                      {job.status === 'scheduled' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#E2E8F0]">
                            in {formatCountdown(job.scheduledForMs, nowMs)}
                          </span>
                        </>
                      )}
                      {job.errorMessage && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#FCA5A5] font-sans">{job.errorMessage}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isTerminal && (
                      <>
                        <button
                          type="button"
                          onClick={() => onRunNow(job)}
                          aria-label={`Run ${job.title} now`}
                          className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3.5 py-1.5 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                        >
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Run Now</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onTogglePause(job)}
                          aria-label={
                            job.status === 'paused'
                              ? `Resume ${job.title}`
                              : `Pause ${job.title}`
                          }
                          className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                        >
                          {job.status === 'paused' ? (
                            <>
                              <Play className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                              <span>Resume</span>
                            </>
                          ) : (
                            <>
                              <Pause className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
                              <span>Pause</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onReschedule(job)}
                          aria-label={`Reschedule ${job.title}`}
                          className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                        >
                          <Clock className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                          <span>Reschedule</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => onRemoveJob(job.id)}
                      aria-label={`Remove ${job.title} from schedule`}
                      className="inline-flex items-center justify-center min-h-[40px] sm:min-h-[36px] min-w-[40px] sm:min-w-[36px] px-2.5 bg-[#161E2E] hover:bg-[#7F1D1D] border border-[#263147] hover:border-[#7F1D1D] text-[#CBD5E1] hover:text-white rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Quiet Footer Note */}
        <div className="px-4 sm:px-6 py-3 border-t border-[#1E2636] bg-[#0B0F17] text-xs text-[#64748B] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
          <span>
            Keep ClipVault open in a tab or installed as an app so queued downloads trigger automatically at their scheduled time.
          </span>
          <span className="font-mono tabular-nums text-[#94A3B8] shrink-0">
            Local time: {new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </div>
    </section>
  );
}
