import {
  BarChart3,
  BookmarkPlus,
  CalendarClock,
  Captions,
  CheckSquare,
  Copy,
  Download,
  Eye,
  ExternalLink,
  FileDown,
  Film,
  ImageDown,
  Loader2,
  Music,
  QrCode,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { type VideoPreviewData } from '../lib/downloader';
import { buildApiDownloadUrl, buildApiThumbnailUrl } from '../lib/mediaExtractor';
import { buildMobileQrTargets } from '../lib/qrShare';
import { buildApiSubtitleUrl } from '../lib/subtitles';
import { QRCodeModal } from './QRCodeModal';

export interface BatchQueueItem {
  video: VideoPreviewData;
  selected: boolean;
  metaStatus: 'loading' | 'ready' | 'error';
  saved?: boolean;
}

interface BatchQueuePanelProps {
  title: string;
  items: BatchQueueItem[];
  notice: string | null;
  activePreviewVideoId: string | null;
  isBulkSaving: boolean;
  onToggleSelect: (videoId: string) => void;
  onToggleSelectAll: () => void;
  onRemoveItem: (videoId: string) => void;
  onPreviewVideo: (video: VideoPreviewData) => void;
  onCopySelectedLinks: (selected: VideoPreviewData[]) => void;
  onExportSelectedTxt: (selected: VideoPreviewData[]) => void;
  onSaveSelected: (selected: VideoPreviewData[]) => void;
  onScheduleSelected?: (selected: VideoPreviewData[]) => void;
  onOpenAnalytics?: () => void;
  onDownloadStart: (label: string, video?: VideoPreviewData) => void;
  onCobaltDownload: (canonicalUrl: string) => void;
  onClearQueue: () => void;
}

export function BatchQueuePanel({
  title,
  items,
  notice,
  activePreviewVideoId,
  isBulkSaving,
  onToggleSelect,
  onToggleSelectAll,
  onRemoveItem,
  onPreviewVideo,
  onCopySelectedLinks,
  onExportSelectedTxt,
  onSaveSelected,
  onScheduleSelected,
  onOpenAnalytics,
  onDownloadStart,
  onCobaltDownload,
  onClearQueue,
}: BatchQueuePanelProps) {
  const [filterQuery, setFilterQuery] = useState('');
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const [qrVideo, setQrVideo] = useState<VideoPreviewData | null>(null);

  const qrOptions = useMemo(() => {
    if (!qrVideo) return [];
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return buildMobileQrTargets({ video: qrVideo, origin });
  }, [qrVideo]);

  const selectedItems = useMemo(
    () => items.filter((item) => item.selected).map((item) => item.video),
    [items]
  );

  const allSelected = items.length > 0 && selectedItems.length === items.length;

  const filteredItems = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.video.title.toLowerCase().includes(q) ||
        item.video.channelName.toLowerCase().includes(q) ||
        item.video.videoId.toLowerCase().includes(q)
    );
  }, [items, filterQuery]);

  if (items.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Batch download queue"
      className="bg-[#111827] border border-[#232D3F] rounded-xl overflow-hidden"
    >
      {/* Queue Header & Bulk Controls */}
      <div className="p-5 sm:p-6 border-b border-[#1E2636] space-y-4">
        <div className="space-y-1.5 min-w-0">
          <h2 className="font-display text-lg font-semibold text-white text-balance">
            {title}
          </h2>
          <p className="text-xs text-[#94A3B8] tabular-nums leading-relaxed">
            <span>{items.length} {items.length === 1 ? 'video' : 'videos'}</span>
            <span aria-hidden="true"> · </span>
            <span>{selectedItems.length} selected</span>
            {notice && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-[#CBD5E1]">{notice}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleSelectAll}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              {allSelected ? (
                <CheckSquare className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
              ) : (
                <Square className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              )}
              <span>{allSelected ? 'Deselect All' : 'Select All'}</span>
            </button>

            <button
              type="button"
              disabled={selectedItems.length === 0}
              onClick={() => onCopySelectedLinks(selectedItems)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <Copy className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              <span>Copy Links ({selectedItems.length})</span>
            </button>

            <button
              type="button"
              disabled={selectedItems.length === 0}
              onClick={() => onExportSelectedTxt(selectedItems)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <FileDown className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              <span>Export .TXT</span>
            </button>

            <button
              type="button"
              disabled={selectedItems.length === 0 || isBulkSaving}
              onClick={() => onSaveSelected(selectedItems)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              {isBulkSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#94A3B8]" aria-hidden="true" />
              ) : (
                <BookmarkPlus className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              )}
              <span>Save Selected</span>
            </button>

            {onScheduleSelected && (
              <button
                type="button"
                disabled={selectedItems.length === 0}
                onClick={() => onScheduleSelected(selectedItems)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <CalendarClock className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                <span>Schedule Off-Peak ({selectedItems.length})</span>
              </button>
            )}

            {onOpenAnalytics && (
              <button
                type="button"
                onClick={onOpenAnalytics}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <BarChart3 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Playlist Analytics</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClearQueue}
              aria-label="Clear batch queue"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#7F1D1D] border border-[#263147] hover:border-[#7F1D1D] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Queue</span>
            </button>
          </div>

          {items.length >= 4 && (
            <div className="relative w-full lg:w-64 shrink-0">
              <Search
                className="pointer-events-none w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filter queue..."
                aria-label="Filter queue"
                className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-[#0B0F17] border border-[#263147] rounded-lg text-xs sm:text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Queue Rows */}
      <div className="divide-y divide-[#1E2636]">
        {filteredItems.length === 0 ? (
          <div className="p-6 text-center text-sm text-[#94A3B8]">
            No queued videos match &ldquo;{filterQuery}&rdquo;.
          </div>
        ) : (
          filteredItems.map((item, idx) => {
            const { video } = item;
            const isActivePreview = activePreviewVideoId === video.videoId;
            const thumbBroken = failedThumbs[video.videoId] === true;

            return (
              <div
                key={video.videoId}
                className={`p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors duration-150 ${
                  isActivePreview ? 'bg-[#141C2B]' : 'bg-[#0E1420] hover:bg-[#131A28]'
                }`}
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={item.selected}
                    onChange={() => onToggleSelect(video.videoId)}
                    aria-label={`Select ${video.title}`}
                    className="mt-1 sm:mt-0 w-4 h-4 rounded border-[#334155] bg-[#0B0F17] accent-[#DC2626] shrink-0 cursor-pointer"
                  />

                  <span className="hidden sm:inline-block font-mono text-xs text-[#64748B] tabular-nums w-5 text-right shrink-0">
                    {idx + 1}
                  </span>

                  <div className="w-24 aspect-video rounded-md overflow-hidden bg-[#0B0F17] border border-[#232D3F] shrink-0 flex items-center justify-center">
                    {!thumbBroken ? (
                      <img
                        src={video.links.thumbnailPreviewUrl}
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

                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-white leading-snug line-clamp-2">
                      {video.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#94A3B8]">
                      <span className="truncate max-w-[180px]">{video.channelName}</span>
                      <span aria-hidden="true">·</span>
                      <code className="font-mono text-[#CBD5E1]">{video.videoId}</code>
                      {item.metaStatus === 'loading' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                            <span>Loading details</span>
                          </span>
                        </>
                      )}
                      {item.metaStatus === 'error' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#FCA5A5]">Metadata unavailable</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Per-item direct download & management controls */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 sm:pl-0">
                  <a
                    href={buildApiDownloadUrl(video.videoId, 'mp4-720')}
                    download
                    onClick={() => onDownloadStart('MP4 (720p)', video)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>MP4 (720p)</span>
                  </a>

                  <a
                    href={buildApiDownloadUrl(video.videoId, 'mp3-320')}
                    download
                    onClick={() => onDownloadStart('MP3 (320k)', video)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <Music className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                    <span>MP3 (320k)</span>
                  </a>

                  <a
                    href={buildApiThumbnailUrl(video.videoId, 'maxres')}
                    download={`${video.videoId}-thumbnail.jpg`}
                    onClick={() => onDownloadStart('HD Thumbnail', video)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <ImageDown className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                    <span>HD Thumb</span>
                  </a>

                  <a
                    href={buildApiSubtitleUrl(video.videoId, 'srt', 'en')}
                    download={`${video.videoId}.srt`}
                    aria-label={`Download SRT subtitles for ${video.title}`}
                    onClick={() => onDownloadStart('SRT Subtitles', video)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <Captions className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                    <span>SRT</span>
                  </a>

                  <a
                    href={video.links.cobaltUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onCobaltDownload(video.canonicalUrl)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                    <span>Cobalt</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setQrVideo(video)}
                    aria-label={`Share QR code for ${video.title}`}
                    title="Share download link via QR code"
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                    <span>QR</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onPreviewVideo(video)}
                    aria-label={`All formats & inspect ${video.title}`}
                    className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 border text-xs font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                      isActivePreview
                        ? 'bg-[#1E293D] border-[#EF4444]/60 text-white'
                        : 'bg-[#161E2E] hover:bg-[#1E293D] border-[#263147] text-[#CBD5E1] hover:text-white'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isActivePreview ? 'Inspecting' : 'All Formats'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveItem(video.videoId)}
                    aria-label={`Remove ${video.title} from queue`}
                    className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] min-w-[44px] sm:min-w-[36px] px-2.5 bg-[#161E2E] hover:bg-[#7F1D1D] border border-[#263147] hover:border-[#7F1D1D] text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <QRCodeModal
        isOpen={qrVideo !== null}
        onClose={() => setQrVideo(null)}
        title={qrVideo?.title ?? ''}
        options={qrOptions}
        initialOptionId="video:mp4-720"
      />
    </section>
  );
}
