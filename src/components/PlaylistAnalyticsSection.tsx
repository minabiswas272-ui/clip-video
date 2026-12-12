import {
  AlertCircle,
  BarChart3,
  Bookmark,
  CalendarClock,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Film,
  Gauge,
  HardDrive,
  Layers,
  ListVideo,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { parseBatchYouTubeInput } from '../lib/batch';
import { buildDownloadTargets, type VideoPreviewData } from '../lib/downloader';
import {
  buildApiDownloadUrl,
  type VideoFormatKey,
} from '../lib/mediaExtractor';
import {
  buildPlaylistAnalyticsCsv,
  computePlaylistAnalytics,
  estimateBytesForFormat,
  filterVideosByResolutionTier,
  formatAggregateDuration,
  formatVideoRuntime,
  getResolutionShortLabel,
  type PlaylistAnalyticsSort,
  type PlaylistVideoMetric,
  sortPlaylistAnalyticsVideos,
} from '../lib/playlistAnalytics';
import { type SavedVideoRecord } from '../lib/savedVideos';
import { formatFileSize, sanitizeFilename } from '../lib/youtube';
import { type BatchQueueItem } from './BatchQueuePanel';

export interface PlaylistAnalyticsPayload {
  title: string;
  channelName: string;
  playlistId: string | null;
  canonicalUrl: string | null;
  totalInPlaylist: number;
  analyzedLimit: number;
  videos: PlaylistVideoMetric[];
}

interface PlaylistAnalyticsSectionProps {
  batchTitle: string;
  batchItems: BatchQueueItem[];
  savedVideos: SavedVideoRecord[];
  autoAnalyzeTrigger: number;
  onInspectVideo: (video: VideoPreviewData) => void;
  onScheduleBulk: (videos: VideoPreviewData[], formatKey: VideoFormatKey) => void;
  onDownloadStart: (label: string, video?: VideoPreviewData) => void;
}

const TIER_BAR_ACCENTS: Record<VideoFormatKey, string> = {
  'mp4-2160': 'bg-[#EF4444]',
  'mp4-1440': 'bg-amber-400',
  'mp4-1080': 'bg-emerald-400',
  'mp4-720': 'bg-sky-400',
  'mp4-480': 'bg-indigo-400',
  'mp4-360': 'bg-[#64748B]',
};

export function PlaylistAnalyticsSection({
  batchTitle,
  batchItems,
  savedVideos,
  autoAnalyzeTrigger,
  onInspectVideo,
  onScheduleBulk,
  onDownloadStart,
}: PlaylistAnalyticsSectionProps) {
  const [sourceInput, setSourceInput] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [payload, setPayload] = useState<PlaylistAnalyticsPayload | null>(null);
  const [lastRequestBody, setLastRequestBody] = useState<Record<string, unknown> | null>(null);

  const [targetFormat, setTargetFormat] = useState<VideoFormatKey>('mp4-1080');
  const [resolutionFilter, setResolutionFilter] = useState<'all' | VideoFormatKey>('all');
  const [sortBy, setSortBy] = useState<PlaylistAnalyticsSort>('order');
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

  const abortRef = useRef<AbortController | null>(null);
  const lastTriggerRef = useRef<number>(0);

  const runAnalyticsRequest = async (
    requestBody: Record<string, unknown>,
    refresh = false
  ) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus('loading');
    setErrorMessage(null);
    setLastRequestBody(requestBody);

    try {
      const response = await fetch('/api/playlist/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...requestBody, refresh }),
        signal: controller.signal,
      });

      const data = (await response.json().catch(() => null)) as {
        analytics?: PlaylistAnalyticsPayload;
        error?: string;
      } | null;

      if (!response.ok || !data?.analytics) {
        throw new Error(data?.error || 'Could not analyze this playlist right now.');
      }

      setPayload(data.analytics);
      setResolutionFilter('all');
      setSortBy('order');
      setStatus('success');

      // Select dominant resolution automatically if available, else 1080p
      const computed = computePlaylistAnalytics(data.analytics.videos);
      if (computed.dominantResolutionKey) {
        setTargetFormat(computed.dominantResolutionKey);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setStatus('error');
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to fetch playlist analytics right now.'
      );
    }
  };

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Automatically analyze active batch queue when user clicks "Playlist Analytics" from BatchQueuePanel
  useEffect(() => {
    if (autoAnalyzeTrigger > 0 && autoAnalyzeTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = autoAnalyzeTrigger;
      if (batchItems.length > 0) {
        void runAnalyticsRequest({
          videoIds: batchItems.map((item) => item.video.videoId),
          title: batchTitle || 'Active Batch Queue',
        });
      }
    }
  }, [autoAnalyzeTrigger, batchItems, batchTitle]);

  const summary = useMemo(
    () => (payload ? computePlaylistAnalytics(payload.videos) : null),
    [payload]
  );

  const visibleVideos = useMemo(() => {
    if (!payload) return [];
    const filtered = filterVideosByResolutionTier(payload.videos, resolutionFilter);
    return sortPlaylistAnalyticsVideos(filtered, sortBy);
  }, [payload, resolutionFilter, sortBy]);

  const activeTierSummary = useMemo(() => {
    if (!summary) return null;
    return (
      summary.resolutionBreakdown.find((tier) => tier.formatKey === targetFormat) ??
      summary.resolutionBreakdown[2] ??
      null
    );
  }, [summary, targetFormat]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = sourceInput.trim();
    if (!trimmed) {
      setErrorMessage('Paste a YouTube playlist URL or one or more YouTube video links.');
      setStatus('error');
      return;
    }

    const parsed = parseBatchYouTubeInput(trimmed);
    if (parsed.playlists.length > 0) {
      void runAnalyticsRequest({ playlistId: parsed.playlists[0].playlistId });
      return;
    }

    if (parsed.videos.length > 0) {
      void runAnalyticsRequest({
        videoIds: parsed.videos.map((v) => v.videoId),
        title:
          parsed.videos.length === 1
            ? 'Single Video Breakdown'
            : `Custom Batch (${parsed.videos.length} Videos)`,
      });
      return;
    }

    setErrorMessage(
      'No valid YouTube playlist or video URL was detected. Paste a playlist link like youtube.com/playlist?list=...'
    );
    setStatus('error');
  };

  const handleAnalyzeQueue = () => {
    if (batchItems.length === 0) return;
    void runAnalyticsRequest({
      videoIds: batchItems.map((item) => item.video.videoId),
      title: batchTitle || 'Active Batch Queue',
    });
  };

  const handleAnalyzeSaved = () => {
    if (savedVideos.length === 0) return;
    void runAnalyticsRequest({
      videoIds: savedVideos.map((v) => v.videoId),
      title: `Saved Library (${savedVideos.length} Videos)`,
    });
  };

  const handleExportCsv = () => {
    if (!payload || payload.videos.length === 0) return;
    const csv = buildPlaylistAnalyticsCsv(payload.title, payload.videos, targetFormat);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `${sanitizeFilename(payload.title || 'playlist-analytics', 'playlist-analytics')}-analytics.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(blobUrl);
  };

  const toPreviewData = (metric: PlaylistVideoMetric): VideoPreviewData => ({
    videoId: metric.videoId,
    canonicalUrl: metric.canonicalUrl,
    title: metric.title,
    channelName: metric.channelName,
    channelUrl: null,
    links: buildDownloadTargets(metric.videoId),
  });

  const handleScheduleFilteredBulk = () => {
    if (visibleVideos.length === 0) return;
    onScheduleBulk(
      visibleVideos.map((v) => toPreviewData(v)),
      targetFormat
    );
  };

  return (
    <section
      id="playlist-analytics"
      aria-labelledby="playlist-analytics-heading"
      className="mt-16 pt-12 border-t border-[#1E2636] scroll-mt-24 space-y-6"
    >
      {/* Header & Source Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#EF4444]">
            <BarChart3 className="w-4 h-4" aria-hidden="true" />
            <span>Playlist Intelligence</span>
          </div>
          <h2
            id="playlist-analytics-heading"
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white"
          >
            Playlist Analytics &amp; Resolution Breakdown
          </h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Measure aggregate runtime, playback speed watch times, per-tier resolution availability (4K to 360p), and estimated bulk download size before downloading.
          </p>
        </div>

        {(batchItems.length > 0 || savedVideos.length > 0) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {batchItems.length > 0 && (
              <button
                type="button"
                onClick={handleAnalyzeQueue}
                disabled={status === 'loading'}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <ListVideo className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                <span>Analyze Queue ({batchItems.length})</span>
              </button>
            )}

            {savedVideos.length > 0 && (
              <button
                type="button"
                onClick={handleAnalyzeSaved}
                disabled={status === 'loading'}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <Bookmark className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                <span>Analyze Saved ({savedVideos.length})</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Playlist URL / Multi-Link Analyzer Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-[#111827] border border-[#232D3F] rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row gap-3"
      >
        <input
          type="text"
          value={sourceInput}
          onChange={(e) => setSourceInput(e.target.value)}
          placeholder="Paste a YouTube playlist URL (youtube.com/playlist?list=...) or multiple video links"
          aria-label="YouTube playlist URL for analytics"
          className="flex-1 min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0B0F17] border border-[#263147] text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444]"
        />
        <button
          type="submit"
          disabled={status === 'loading'}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-50 text-sm font-semibold text-white transition-colors shrink-0 cursor-pointer"
        >
          {status === 'loading' ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Analyzing...</span>
            </>
          ) : (
            <>
              <BarChart3 className="w-4 h-4" aria-hidden="true" />
              <span>Analyze Playlist</span>
            </>
          )}
        </button>
      </form>

      {/* Error State */}
      {status === 'error' && errorMessage && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#1A1216] border border-[#7F1D1D] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-[#FCA5A5]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#EF4444]" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          {lastRequestBody && (
            <button
              type="button"
              onClick={() => void runAnalyticsRequest(lastRequestBody, true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2A171B] hover:bg-[#3A1E24] border border-[#7F1D1D] text-xs font-semibold text-white shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Loading Skeleton */}
      {status === 'loading' && (
        <div
          aria-live="polite"
          className="bg-[#111827] border border-[#232D3F] rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center gap-2.5 text-sm text-[#CBD5E1]">
            <Loader2 className="w-4 h-4 animate-spin text-[#EF4444]" aria-hidden="true" />
            <span>Inspecting playlist video durations, stream resolutions, and bulk file sizes...</span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-24 rounded-xl bg-[#0B0F17] border border-[#1E2636] animate-pulse"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 h-56 rounded-xl bg-[#0B0F17] border border-[#1E2636] animate-pulse" />
            <div className="lg:col-span-5 h-56 rounded-xl bg-[#0B0F17] border border-[#1E2636] animate-pulse" />
          </div>
        </div>
      )}

      {/* Empty Idle Guidance */}
      {status === 'idle' && !payload && (
        <div className="bg-[#0E1420] border border-dashed border-[#232D3F] rounded-xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-3 gap-4 text-left">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-white">
              <Clock className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
              <span>Aggregate Duration &amp; Speeds</span>
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Total playlist runtime, average &amp; median video length, plus instant 1.25x, 1.5x, and 2x watch-time totals.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-white">
              <Layers className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Bulk Resolution Breakdown</span>
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              See exact counts and share percentages across 4K, 2K, 1080p, 720p, 480p, and 360p streams—plus 60fps availability.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-white">
              <HardDrive className="w-4 h-4 text-sky-400" aria-hidden="true" />
              <span>Bulk Storage &amp; Off-Peak Plan</span>
            </div>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Estimate total download size for any resolution tier or MP3 audio archive, export CSV reports, or queue off-peak downloads.
            </p>
          </div>
        </div>
      )}

      {/* Active Analytics Dashboard */}
      {status === 'success' && payload && summary && (
        <div className="space-y-5">
          {/* Dataset Title Bar */}
          <div className="bg-[#111827] border border-[#232D3F] rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <h3 className="font-display text-lg font-bold text-white truncate">
                {payload.title}
              </h3>
              <p className="text-xs text-[#94A3B8] tabular-nums">
                <span>{payload.channelName}</span>
                <span aria-hidden="true"> · </span>
                <span>
                  {summary.analyzedVideos} of {summary.totalVideos} videos analyzed
                </span>
                {payload.totalInPlaylist > payload.videos.length && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="text-[#CBD5E1]">
                      Showing first {payload.videos.length} of {payload.totalInPlaylist} items
                    </span>
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {lastRequestBody && (
                <button
                  type="button"
                  onClick={() => void runAnalyticsRequest(lastRequestBody, true)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                  <span>Refresh</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                disabled={visibleVideos.length === 0}
                onClick={handleScheduleFilteredBulk}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-45 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Schedule {getResolutionShortLabel(targetFormat)} ({visibleVideos.length})
                </span>
              </button>
            </div>
          </div>

          {/* 4-Card Aggregate KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-[#111827] border border-[#232D3F] rounded-xl p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Aggregate Duration</span>
                <Clock className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
              </div>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {summary.formattedTotalDuration}
              </p>
              <p className="text-xs text-[#94A3B8] tabular-nums">
                Avg {summary.formattedAverageDuration} ·{' '}
                {summary.videosWithDuration < summary.totalVideos
                  ? `${summary.videosWithDuration}/${summary.totalVideos} runtimes`
                  : `Median ${summary.formattedMedianDuration}`}
              </p>
            </div>

            <div className="bg-[#111827] border border-[#232D3F] rounded-xl p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>HD &amp; 4K Availability</span>
                <Layers className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              </div>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {summary.hdOrHigherPct}% <span className="text-sm font-semibold text-emerald-400">1080p+</span>
              </p>
              <p className="text-xs text-[#94A3B8] tabular-nums">
                {summary.uhdCount} UHD (2K/4K) · {summary.highFrameRateCount} at 60fps
              </p>
            </div>

            <div className="bg-[#111827] border border-[#232D3F] rounded-xl p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Dominant Resolution</span>
                <Gauge className="w-4 h-4 text-amber-400" aria-hidden="true" />
              </div>
              <p className="font-display text-xl font-bold text-white truncate">
                {summary.dominantResolutionLabel}
              </p>
              <p className="text-xs text-[#94A3B8] tabular-nums">
                {summary.shortestVideo && summary.longestVideo
                  ? `Range ${formatVideoRuntime(summary.shortestVideo.durationSeconds)} – ${formatVideoRuntime(summary.longestVideo.durationSeconds)}`
                  : `${summary.analyzedVideos} videos scanned`}
              </p>
            </div>

            <div className="bg-[#111827] border border-[#232D3F] rounded-xl p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Bulk Size ({getResolutionShortLabel(targetFormat)})</span>
                <HardDrive className="w-4 h-4 text-sky-400" aria-hidden="true" />
              </div>
              <p className="font-display text-2xl font-bold text-white tabular-nums">
                {activeTierSummary?.estimatedBulkSizeLabel ?? '—'}
              </p>
              <p className="text-xs text-[#94A3B8] tabular-nums">
                Audio-only bulk: {summary.estimatedAudioBulkSizeLabel}
              </p>
            </div>
          </div>

          {/* Two-Column Breakdown: Resolution Tiers + Runtime & Playback Speeds */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Bulk Resolution Breakdown */}
            <div className="lg:col-span-7 bg-[#111827] border border-[#232D3F] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Bulk Resolution Breakdown
                  </h3>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Click any resolution tier to set the bulk storage target &amp; filter compatible videos below.
                  </p>
                </div>
                {resolutionFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setResolutionFilter('all')}
                    className="text-xs font-semibold text-[#EF4444] hover:underline cursor-pointer"
                  >
                    Clear tier filter
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {summary.resolutionBreakdown.map((tier) => {
                  const isTarget = targetFormat === tier.formatKey;
                  const isFiltered = resolutionFilter === tier.formatKey;

                  return (
                    <button
                      key={tier.formatKey}
                      type="button"
                      onClick={() => {
                        setTargetFormat(tier.formatKey);
                        setResolutionFilter((prev) =>
                          prev === tier.formatKey ? 'all' : tier.formatKey
                        );
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        isFiltered
                          ? 'bg-[#161E2E] border-[#EF4444]/60'
                          : isTarget
                            ? 'bg-[#0E1420] border-[#334155]'
                            : 'bg-[#0B0F17] border-[#1E2636] hover:border-[#2B374F]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">{tier.label}</span>
                          <span className="text-[#94A3B8] tabular-nums">
                            {tier.maxQualityCount} peak ({tier.maxQualitySharePct}%)
                          </span>
                        </div>
                        <div className="flex items-center gap-3 tabular-nums">
                          <span className="text-[#CBD5E1]">
                            {tier.supportedCount}/{summary.totalVideos} supported
                          </span>
                          <span className="font-mono font-semibold text-white min-w-[68px] text-right">
                            {tier.estimatedBulkSizeLabel}
                          </span>
                        </div>
                      </div>

                      <div className="h-2 w-full rounded-full bg-[#161E2E] overflow-hidden relative">
                        {/* Compatible video share background */}
                        <div
                          className="absolute inset-y-0 left-0 bg-[#334155]/60 rounded-full transition-all duration-300"
                          style={{ width: `${tier.supportedSharePct}%` }}
                        />
                        {/* Peak-resolution share foreground */}
                        <div
                          className={`absolute inset-y-0 left-0 rounded-full transition-all duration-300 ${TIER_BAR_ACCENTS[tier.formatKey]}`}
                          style={{ width: `${tier.maxQualitySharePct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#94A3B8]">
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2 rounded-sm bg-emerald-400 inline-block" />
                    <span>Peak quality share</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2 rounded-sm bg-[#334155] inline-block" />
                    <span>Total compatible videos</span>
                  </span>
                </div>
                <span>Bulk size uses real stream sizes + bitrate fallback</span>
              </div>
            </div>

            {/* Right Column: Playback Speed Calculator + Runtime Distribution */}
            <div className="lg:col-span-5 flex flex-col gap-5">
              {/* Playback Speed Watch Times */}
              <div className="bg-[#111827] border border-[#232D3F] rounded-xl p-5 space-y-3.5">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Watch Time by Playback Speed
                  </h3>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Aggregate playlist duration adjusted for faster review speeds.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {summary.playbackEstimates.map((est) => (
                    <div
                      key={est.label}
                      className="p-3 rounded-xl bg-[#0B0F17] border border-[#1E2636]"
                    >
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                        {est.label} Speed
                      </span>
                      <p className="font-mono text-sm font-bold text-white mt-1 tabular-nums">
                        {est.formatted}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Duration Distribution */}
              <div className="bg-[#111827] border border-[#232D3F] rounded-xl p-5 space-y-3.5 flex-1">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Duration Distribution
                  </h3>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Breakdown of video lengths across the playlist.
                  </p>
                </div>

                <div className="space-y-2.5">
                  {summary.durationBuckets.map((bucket) => (
                    <div key={bucket.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-[#E2E8F0] font-medium">
                          {bucket.label}{' '}
                          <span className="text-[#94A3B8]">({bucket.rangeLabel})</span>
                        </span>
                        <span className="text-[#94A3B8]">
                          <strong className="text-white">{bucket.count}</strong> ·{' '}
                          {bucket.totalSeconds > 0
                            ? formatAggregateDuration(bucket.totalSeconds)
                            : '0s'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#0B0F17] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#EF4444] transition-all duration-300"
                          style={{ width: `${bucket.sharePct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {summary.longestVideo && summary.shortestVideo && (
                  <div className="pt-3 border-t border-[#1E2636] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E2636] min-w-0">
                      <span className="text-[11px] text-[#94A3B8]">Shortest Video</span>
                      <p className="font-semibold text-white truncate mt-0.5">
                        {summary.shortestVideo.title}
                      </p>
                      <span className="font-mono text-[#CBD5E1] tabular-nums">
                        {formatVideoRuntime(summary.shortestVideo.durationSeconds)}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E2636] min-w-0">
                      <span className="text-[11px] text-[#94A3B8]">Longest Video</span>
                      <p className="font-semibold text-white truncate mt-0.5">
                        {summary.longestVideo.title}
                      </p>
                      <span className="font-mono text-[#CBD5E1] tabular-nums">
                        {formatVideoRuntime(summary.longestVideo.durationSeconds)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Per-Video Resolution & Duration Table */}
          <div className="bg-[#111827] border border-[#232D3F] rounded-xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#1E2636] flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  Per-Video Stream &amp; Runtime Details
                </h3>
                <p className="text-xs text-[#94A3B8] tabular-nums mt-0.5">
                  Showing {visibleVideos.length} of {payload.videos.length} videos
                  {resolutionFilter !== 'all'
                    ? ` supporting ${getResolutionShortLabel(resolutionFilter)}`
                    : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8]">
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <select
                    aria-label="Sort playlist analytics videos"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as PlaylistAnalyticsSort)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-[#263147] text-xs font-medium text-white focus:outline-none focus:border-[#EF4444]"
                  >
                    <option value="order">Playlist Order</option>
                    <option value="duration-desc">Longest First</option>
                    <option value="duration-asc">Shortest First</option>
                    <option value="resolution-desc">Highest Resolution</option>
                  </select>
                </div>

                <select
                  aria-label="Target bulk download resolution"
                  value={targetFormat}
                  onChange={(e) => setTargetFormat(e.target.value as VideoFormatKey)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-[#263147] text-xs font-medium text-white focus:outline-none focus:border-[#EF4444]"
                >
                  <option value="mp4-2160">Target: 4K (2160p)</option>
                  <option value="mp4-1440">Target: 2K (1440p)</option>
                  <option value="mp4-1080">Target: 1080p HD</option>
                  <option value="mp4-720">Target: 720p HD</option>
                  <option value="mp4-480">Target: 480p SD</option>
                  <option value="mp4-360">Target: 360p</option>
                </select>
              </div>
            </div>

            <div className="divide-y divide-[#1E2636] max-h-[520px] overflow-y-auto">
              {visibleVideos.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#94A3B8]">
                  No videos in this playlist support {getResolutionShortLabel(resolutionFilter === 'all' ? targetFormat : resolutionFilter)}.
                </div>
              ) : (
                visibleVideos.map((video, index) => {
                  const effectiveFormat = video.availableResolutions.includes(targetFormat)
                    ? targetFormat
                    : (video.highestResolution ?? 'mp4-720');
                  const estBytes = estimateBytesForFormat(video, effectiveFormat);
                  const thumbBroken = failedThumbs[video.videoId] === true;

                  return (
                    <div
                      key={video.videoId}
                      className="p-3.5 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-[#0E1420] hover:bg-[#131A28] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs text-[#64748B] tabular-nums w-5 text-right shrink-0">
                          {index + 1}
                        </span>
                        <div className="w-20 aspect-video rounded-md overflow-hidden bg-[#0B0F17] border border-[#232D3F] shrink-0 flex items-center justify-center">
                          {!thumbBroken ? (
                            <img
                              src={video.thumbnailUrl}
                              alt={`Thumbnail for ${video.title}`}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedThumbs((prev) => ({ ...prev, [video.videoId]: true }))
                              }
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Film className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-white truncate">{video.title}</p>
                          <p className="text-xs text-[#94A3B8] truncate">
                            {video.channelName}
                            {video.hasHighFrameRate ? ' · 60fps' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 md:gap-4 shrink-0 pl-8 md:pl-0">
                        <div className="text-xs tabular-nums flex items-center gap-3">
                          <span className="font-mono text-[#E2E8F0] min-w-[46px] text-right">
                            {formatVideoRuntime(video.durationSeconds)}
                          </span>
                          <span className="font-semibold text-emerald-300 min-w-[52px]">
                            {getResolutionShortLabel(video.highestResolution)}
                          </span>
                          <span className="font-mono text-[#94A3B8] min-w-[64px] text-right">
                            {estBytes > 0 ? formatFileSize(estBytes) : '—'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <a
                            href={buildApiDownloadUrl(video.videoId, effectiveFormat)}
                            download
                            onClick={() =>
                              onDownloadStart(
                                `MP4 (${getResolutionShortLabel(effectiveFormat)})`,
                                toPreviewData(video)
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-semibold text-white transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{getResolutionShortLabel(effectiveFormat)}</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => onInspectVideo(toPreviewData(video))}
                            aria-label={`Inspect ${video.title}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Inspect</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
