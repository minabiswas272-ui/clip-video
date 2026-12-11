import { AlertCircle, CalendarClock, Clock, Moon, Sparkles, X } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  computePresetScheduleMs,
  formatHourLabel,
  formatScheduledTimeLabel,
  type OffPeakPresetId,
  type OffPeakWindowConfig,
  type ScheduleDraftItem,
  type ScheduledDownloadItem,
  type ScheduledJobPriority,
  toDateTimeLocalValue,
} from '../lib/downloadScheduler';
import { buildApiDownloadUrl } from '../lib/mediaExtractor';
import {
  buildUniversalApiDownloadUrl,
  detectLinkPlatform,
  normalizeUserUrl,
} from '../lib/universalLink';
import { formatFileSize, parseYouTubeUrl } from '../lib/youtube';

export interface ScheduleSubmitPayload {
  drafts: ScheduleDraftItem[];
  scheduledForMs: number;
  offPeakPreset: OffPeakPresetId;
  priority: ScheduledJobPriority;
  editingJobId?: string;
}

interface ScheduleDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  drafts: ScheduleDraftItem[];
  editingJob: ScheduledDownloadItem | null;
  offPeakConfig: OffPeakWindowConfig;
  onConfirm: (payload: ScheduleSubmitPayload) => void;
}

type ManualFormatChoice = 'mp4-2160' | 'mp4-1080' | 'mp4-720' | 'mp3-320' | 'original';

const MANUAL_FORMAT_OPTIONS: Array<{
  value: ManualFormatChoice;
  label: string;
  estSizeLabel: string;
}> = [
  { value: 'mp4-2160', label: '4K Ultra HD MP4', estSizeLabel: '~850 MB' },
  { value: 'mp4-1080', label: '1080p Full HD MP4', estSizeLabel: '~260 MB' },
  { value: 'mp4-720', label: '720p HD MP4', estSizeLabel: '~120 MB' },
  { value: 'mp3-320', label: 'MP3 Audio (320 kbps)', estSizeLabel: '~12 MB' },
  { value: 'original', label: 'Original File / Auto', estSizeLabel: 'Size auto' },
];

export function ScheduleDownloadModal({
  isOpen,
  onClose,
  drafts,
  editingJob,
  offPeakConfig,
  onConfirm,
}: ScheduleDownloadModalProps) {
  const isManualMode = !editingJob && drafts.length === 0;
  const isBatchMode = !editingJob && drafts.length > 1;

  const [preset, setPreset] = useState<OffPeakPresetId>('overnight');
  const [customDateTime, setCustomDateTime] = useState('');
  const [priority, setPriority] = useState<ScheduledJobPriority>('normal');
  const [manualUrl, setManualUrl] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualFormat, setManualFormat] = useState<ManualFormatChoice>('mp4-2160');
  const [validationError, setValidationError] = useState<string | null>(null);

  const nowMs = Date.now();

  useEffect(() => {
    if (!isOpen) return;
    setValidationError(null);

    if (editingJob) {
      setPreset(editingJob.offPeakPreset);
      setCustomDateTime(toDateTimeLocalValue(editingJob.scheduledForMs));
      setPriority(editingJob.priority);
    } else {
      const defaultStartMs = computePresetScheduleMs('overnight', Date.now(), offPeakConfig);
      setPreset('overnight');
      setCustomDateTime(toDateTimeLocalValue(defaultStartMs));
      setPriority('normal');
      setManualUrl('');
      setManualTitle('');
      setManualFormat('mp4-2160');
    }
  }, [isOpen, editingJob, offPeakConfig]);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const presetOptions = useMemo(() => {
    const overnightMs = computePresetScheduleMs('overnight', nowMs, offPeakConfig);
    const lateNightMs = computePresetScheduleMs('late-night', nowMs, offPeakConfig);
    const earlyMorningMs = computePresetScheduleMs('early-morning', nowMs, offPeakConfig);
    const inOneHourMs = computePresetScheduleMs('in-1-hour', nowMs, offPeakConfig);

    return [
      {
        id: 'overnight' as const,
        label: 'Next Off-Peak',
        sublabel: formatScheduledTimeLabel(overnightMs, nowMs),
        targetMs: overnightMs,
      },
      {
        id: 'late-night' as const,
        label: 'Late Night (11 PM)',
        sublabel: formatScheduledTimeLabel(lateNightMs, nowMs),
        targetMs: lateNightMs,
      },
      {
        id: 'early-morning' as const,
        label: 'Early Morning (3 AM)',
        sublabel: formatScheduledTimeLabel(earlyMorningMs, nowMs),
        targetMs: earlyMorningMs,
      },
      {
        id: 'in-1-hour' as const,
        label: 'In 1 Hour',
        sublabel: formatScheduledTimeLabel(inOneHourMs, nowMs),
        targetMs: inOneHourMs,
      },
      {
        id: 'custom' as const,
        label: 'Custom Time',
        sublabel: 'Pick date & time',
        targetMs: Date.parse(customDateTime) || overnightMs,
      },
    ];
  }, [nowMs, offPeakConfig, customDateTime]);

  const computedTargetMs = useMemo(
    () => computePresetScheduleMs(preset, nowMs, offPeakConfig, customDateTime),
    [preset, nowMs, offPeakConfig, customDateTime]
  );

  const totalBatchBytes = useMemo(
    () => drafts.reduce((sum, item) => sum + (item.estimatedSizeBytes ?? 0), 0),
    [drafts]
  );

  if (!isOpen) return null;

  function handlePresetSelect(nextPreset: OffPeakPresetId) {
    setPreset(nextPreset);
    setValidationError(null);
    if (nextPreset !== 'custom') {
      const target = computePresetScheduleMs(nextPreset, Date.now(), offPeakConfig);
      setCustomDateTime(toDateTimeLocalValue(target));
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setValidationError(null);

    let targetMs = computedTargetMs;
    if (preset === 'custom') {
      const parsed = Date.parse(customDateTime);
      if (!Number.isFinite(parsed)) {
        setValidationError('Please choose a valid date and time.');
        return;
      }
      if (parsed < Date.now() - 60_000) {
        setValidationError('Scheduled time must be in the future.');
        return;
      }
      targetMs = parsed;
    }

    if (editingJob) {
      onConfirm({
        drafts: [
          {
            title: editingJob.title,
            sourceUrl: editingJob.sourceUrl,
            downloadUrl: editingJob.downloadUrl,
            formatLabel: editingJob.formatLabel,
            platformName: editingJob.platformName,
            estimatedSizeLabel: editingJob.estimatedSizeLabel,
            estimatedSizeBytes: editingJob.estimatedSizeBytes,
          },
        ],
        scheduledForMs: targetMs,
        offPeakPreset: preset,
        priority,
        editingJobId: editingJob.id,
      });
      onClose();
      return;
    }

    if (isManualMode) {
      const rawUrl = manualUrl.trim();
      if (!rawUrl) {
        setValidationError('Please enter a video or file URL to schedule.');
        return;
      }

      const yt = parseYouTubeUrl(rawUrl);
      const normalized = yt ? yt.canonicalUrl : normalizeUserUrl(rawUrl);
      if (!normalized) {
        setValidationError(
          'Please enter a valid public web link (for example: youtube.com/watch?v=... or a direct .mp4 URL).'
        );
        return;
      }

      const selectedFmt =
        MANUAL_FORMAT_OPTIONS.find((opt) => opt.value === manualFormat) ?? MANUAL_FORMAT_OPTIONS[0];

      let downloadUrl = '';
      let platformName = 'Web Link';
      let formatLabel = selectedFmt.label;
      let estSizeLabel = selectedFmt.estSizeLabel;

      if (yt) {
        platformName = 'YouTube';
        const ytFormatKey = manualFormat === 'original' ? 'mp4-1080' : manualFormat;
        downloadUrl = buildApiDownloadUrl(yt.videoId, ytFormatKey);
        if (manualFormat === 'original') {
          formatLabel = '1080p Full HD MP4';
          estSizeLabel = '~260 MB';
        }
      } else {
        const detected = detectLinkPlatform(normalized);
        platformName = detected.name;
        const convertMode =
          manualFormat === 'mp3-320'
            ? 'mp3-320'
            : manualFormat.startsWith('mp4-')
              ? 'mp4'
              : 'original';
        downloadUrl = buildUniversalApiDownloadUrl(normalized, undefined, convertMode);
        if (convertMode === 'original') {
          formatLabel = 'Original File';
          estSizeLabel = 'Size auto';
        } else if (convertMode === 'mp4') {
          formatLabel = 'Converted MP4';
        }
      }

      let fallbackTitle = 'Scheduled Media Download';
      try {
        const parsedObj = new URL(normalized);
        const lastSeg = parsedObj.pathname.split('/').filter(Boolean).pop();
        fallbackTitle = yt
          ? `YouTube Video (${yt.videoId})`
          : lastSeg
            ? decodeURIComponent(lastSeg).slice(0, 120)
            : parsedObj.hostname.replace(/^www\./, '');
      } catch {
        // fallback stays generic
      }

      const resolvedTitle = manualTitle.trim() || fallbackTitle;

      onConfirm({
        drafts: [
          {
            title: resolvedTitle,
            sourceUrl: normalized,
            downloadUrl,
            formatLabel,
            platformName,
            estimatedSizeLabel: estSizeLabel,
          },
        ],
        scheduledForMs: targetMs,
        offPeakPreset: preset,
        priority,
      });
      onClose();
      return;
    }

    onConfirm({
      drafts,
      scheduledForMs: targetMs,
      offPeakPreset: preset,
      priority,
    });
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#111827] border border-[#263147] rounded-xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1E2636] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CalendarClock className="w-5 h-5 text-[#EF4444] shrink-0" aria-hidden="true" />
            <h2
              id="schedule-modal-title"
              className="font-display text-base sm:text-lg font-semibold text-white truncate"
            >
              {editingJob
                ? 'Reschedule Download'
                : isBatchMode
                  ? `Schedule ${drafts.length} Downloads for Off-Peak`
                  : 'Schedule Off-Peak Download'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close schedule dialog"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1E293D] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Item Preview or Manual Input */}
          {isManualMode ? (
            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="schedule-manual-url"
                  className="block text-xs font-semibold text-[#E2E8F0]"
                >
                  Video or File Link
                </label>
                <input
                  id="schedule-manual-url"
                  type="text"
                  value={manualUrl}
                  onChange={(e) => {
                    setManualUrl(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=... or direct .mp4 URL"
                  className="w-full min-h-[42px] px-3.5 py-2 bg-[#0B0F17] border border-[#263147] rounded-lg text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="schedule-manual-title"
                    className="block text-xs font-semibold text-[#E2E8F0]"
                  >
                    Label / Title (Optional)
                  </label>
                  <input
                    id="schedule-manual-title"
                    type="text"
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="e.g. 4K Documentary Cut"
                    maxLength={240}
                    className="w-full min-h-[42px] px-3 py-2 bg-[#0B0F17] border border-[#263147] rounded-lg text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="schedule-manual-format"
                    className="block text-xs font-semibold text-[#E2E8F0]"
                  >
                    Target Quality
                  </label>
                  <select
                    id="schedule-manual-format"
                    value={manualFormat}
                    onChange={(e) => setManualFormat(e.target.value as ManualFormatChoice)}
                    className="w-full min-h-[42px] px-3 py-2 bg-[#0B0F17] border border-[#263147] rounded-lg text-sm text-white focus:outline-none focus:border-[#EF4444]"
                  >
                    {MANUAL_FORMAT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          ) : (
            <div className="px-4 py-3 bg-[#0E1420] border border-[#1E2636] rounded-lg space-y-1">
              <p className="text-sm font-semibold text-white line-clamp-2">
                {editingJob
                  ? editingJob.title
                  : isBatchMode
                    ? `${drafts.length} selected videos queued in sequence`
                    : drafts[0]?.title}
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#94A3B8] tabular-nums">
                {editingJob ? (
                  <>
                    <span>{editingJob.platformName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#CBD5E1]">{editingJob.formatLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{editingJob.estimatedSizeLabel}</span>
                  </>
                ) : isBatchMode ? (
                  <>
                    <span>Staggered {offPeakConfig.staggerSeconds}s apart</span>
                    <span aria-hidden="true">·</span>
                    <span>{drafts[0]?.formatLabel}</span>
                    {totalBatchBytes > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">~{formatFileSize(totalBatchBytes)} total</span>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <span>{drafts[0]?.platformName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#CBD5E1]">{drafts[0]?.formatLabel}</span>
                    {drafts[0]?.estimatedSizeLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{drafts[0].estimatedSizeLabel}</span>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Off-Peak Time Presets */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#E2E8F0] inline-flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                <span>Start Time</span>
              </span>
              <span className="text-[#94A3B8] font-mono tabular-nums">
                Off-peak: {formatHourLabel(offPeakConfig.startHour)} –{' '}
                {formatHourLabel(offPeakConfig.endHour)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {presetOptions.map((opt) => {
                const selected = preset === opt.id;
                const isCustom = opt.id === 'custom';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handlePresetSelect(opt.id)}
                    aria-pressed={selected}
                    className={`flex flex-col items-start text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                      isCustom ? 'sm:col-span-2' : ''
                    } ${
                      selected
                        ? 'bg-[#1E293D] border-[#EF4444] text-white'
                        : 'bg-[#0E1420] border-[#1E2636] text-[#CBD5E1] hover:bg-[#141C2B] hover:border-[#2A374F]'
                    }`}
                  >
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-[11px] font-mono text-[#94A3B8] tabular-nums mt-0.5">
                      {opt.sublabel}
                    </span>
                  </button>
                );
              })}
            </div>

            {preset === 'custom' && (
              <div className="pt-1 space-y-1.5">
                <label
                  htmlFor="schedule-custom-datetime"
                  className="block text-xs font-medium text-[#CBD5E1]"
                >
                  Custom Local Date &amp; Time
                </label>
                <input
                  id="schedule-custom-datetime"
                  type="datetime-local"
                  value={customDateTime}
                  onChange={(e) => {
                    setCustomDateTime(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  className="w-full min-h-[42px] px-3.5 py-2 bg-[#0B0F17] border border-[#263147] rounded-lg font-mono text-sm text-white focus:outline-none focus:border-[#EF4444]"
                />
              </div>
            )}
          </div>

          {/* Queue Priority */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[#E2E8F0]">
              Queue Priority
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'high', label: 'High', hint: 'Runs first' },
                  { id: 'normal', label: 'Normal', hint: 'Standard order' },
                  { id: 'low', label: 'Low', hint: 'Runs last' },
                ] as const
              ).map((item) => {
                const active = priority === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPriority(item.id)}
                    aria-pressed={active}
                    className={`min-h-[42px] px-3 py-2 rounded-lg border text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                      active
                        ? 'bg-[#1E293D] border-[#EF4444] text-white'
                        : 'bg-[#0E1420] border-[#1E2636] text-[#94A3B8] hover:text-white hover:bg-[#141C2B]'
                    }`}
                  >
                    <span className="block text-xs font-semibold">{item.label}</span>
                    <span className="block text-[11px] text-[#94A3B8]">{item.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {validationError && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-[#7F1D1D]/30 border border-[#7F1D1D] text-xs text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#EF4444]" aria-hidden="true" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Footer Summary & Submit */}
          <div className="pt-3 border-t border-[#1E2636] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-xs text-[#94A3B8] font-mono tabular-nums whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" aria-hidden="true" />
              <span>Starts {formatScheduledTimeLabel(computedTargetMs, nowMs)}</span>
            </div>

            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] sm:min-h-[38px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-4 py-2 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {editingJob
                    ? 'Save Schedule'
                    : isBatchMode
                      ? `Queue ${drafts.length} Downloads`
                      : 'Add to Off-Peak Queue'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
