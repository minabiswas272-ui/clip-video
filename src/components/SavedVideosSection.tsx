import { type User } from 'firebase/auth';
import {
  Bookmark,
  Clock,
  ExternalLink,
  Film,
  HardDrive,
  Play,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { type RecentActivityRecord } from '../lib/localStorage';
import { type SavedVideoRecord } from '../lib/savedVideos';
import { LocalStorageUsageWidget } from './LocalStorageUsageWidget';

interface SavedVideosSectionProps {
  user: User | null;
  savedVideos: SavedVideoRecord[];
  recentActivity: RecentActivityRecord[];
  historyError: string | null;
  onSelectVideo: (canonicalUrl: string) => void;
  onRemoveVideo: (videoId: string) => void;
  onClearSavedVideos: () => void;
  onRemoveRecentItem: (videoId: string) => void;
  onClearRecentActivity: () => void;
}

type HistoryTab = 'saved' | 'recent';

export function SavedVideosSection({
  user,
  savedVideos,
  recentActivity,
  historyError,
  onSelectVideo,
  onRemoveVideo,
  onClearSavedVideos,
  onRemoveRecentItem,
  onClearRecentActivity,
}: SavedVideosSectionProps) {
  const [activeTab, setActiveTab] = useState<HistoryTab>('saved');

  return (
    <section
      id="saved-history"
      aria-label="Saved video history"
      className="mt-14 pt-10 border-t border-[#1E2636] scroll-mt-24 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-lg font-semibold text-white">
              Saved Video History &amp; Local Library
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#161E2E] border border-[#263147] text-[11px] font-medium text-[#CBD5E1]">
              <HardDrive className="w-3 h-3 text-[#EF4444]" aria-hidden="true" />
              <span>
                {user ? 'Local Storage + Cloud Sync' : 'Saved in Local Storage'}
              </span>
            </span>
          </div>
          <p className="text-sm text-[#94A3B8]">
            Your bookmarked videos, recent fetches, and download activity are automatically saved in your browser&apos;s Local Storage.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <div
            role="tablist"
            aria-label="Local library views"
            className="inline-flex items-center p-1 rounded-lg bg-[#0B0F17] border border-[#1E2636]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'saved'}
              onClick={() => setActiveTab('saved')}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                activeTab === 'saved'
                  ? 'bg-[#161E2E] text-white border border-[#2A364F]'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Saved Bookmarks ({savedVideos.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'recent'}
              onClick={() => setActiveTab('recent')}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                activeTab === 'recent'
                  ? 'bg-[#161E2E] text-white border border-[#2A364F]'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Recent Activity ({recentActivity.length})</span>
            </button>
          </div>

          {activeTab === 'saved' && savedVideos.length > 0 && (
            <button
              type="button"
              onClick={onClearSavedVideos}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-[#94A3B8] hover:text-[#FCA5A5] bg-[#111827] hover:bg-[#1E1B24] border border-[#232D3F] rounded-lg transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Saved</span>
            </button>
          )}

          {activeTab === 'recent' && recentActivity.length > 0 && (
            <button
              type="button"
              onClick={onClearRecentActivity}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-[#94A3B8] hover:text-[#FCA5A5] bg-[#111827] hover:bg-[#1E1B24] border border-[#232D3F] rounded-lg transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Recent</span>
            </button>
          )}
        </div>
      </div>

      {historyError && (
        <div
          role="alert"
          className="bg-[#111827] border border-[#7F1D1D] rounded-xl p-3.5 text-xs text-[#FCA5A5]"
        >
          Cloud sync notice: {historyError} Your bookmarks remain safely stored in Local Storage.
        </div>
      )}

      <LocalStorageUsageWidget
        savedVideos={savedVideos}
        recentActivity={recentActivity}
      />

      {activeTab === 'saved' ? (
        savedVideos.length === 0 ? (
          <div className="border border-dashed border-[#232D3F] rounded-xl p-6 text-center space-y-1.5">
            <p className="text-sm font-medium text-[#E2E8F0]">
              No saved video bookmarks in Local Storage yet
            </p>
            <p className="text-xs sm:text-sm text-[#94A3B8]">
              Fetch any YouTube video above and click <strong className="text-[#E2E8F0]">Save Video</strong> (or <strong className="text-[#E2E8F0]">Save Selected</strong> in Batch mode) to save it directly in your browser&apos;s Local Storage.
            </p>
          </div>
        ) : (
          <div className="border border-[#1E2636] rounded-xl overflow-hidden divide-y divide-[#1E2636] bg-[#111827]">
            {savedVideos.map((item) => (
              <div
                key={item.videoId}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-[#141C2B] transition-colors duration-150"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-20 aspect-video rounded-md overflow-hidden bg-[#0B0F17] border border-[#232D3F] shrink-0 flex items-center justify-center">
                    {item.thumbnailUrl ? (
                      <img
                        src={item.thumbnailUrl}
                        alt={`Thumbnail for ${item.title}`}
                        loading="lazy"
                        width={160}
                        height={90}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Film className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-white truncate">
                      {item.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                      <span className="truncate max-w-[180px]">{item.channelName}</span>
                      <span aria-hidden="true">·</span>
                      <code className="font-mono text-[#CBD5E1]">{item.videoId}</code>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => onSelectVideo(item.canonicalUrl)}
                    aria-label={`Load ${item.title}`}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 bg-[#161E2E] hover:bg-[#DC2626] border border-[#263147] hover:border-[#DC2626] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Load</span>
                  </button>

                  <a
                    href={item.canonicalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${item.title} on YouTube`}
                    className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] min-w-[44px] sm:min-w-[38px] px-2.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>

                  <button
                    type="button"
                    onClick={() => onRemoveVideo(item.videoId)}
                    aria-label={`Remove ${item.title}`}
                    className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] min-w-[44px] sm:min-w-[38px] px-2.5 bg-[#161E2E] hover:bg-[#7F1D1D] border border-[#263147] hover:border-[#7F1D1D] text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : recentActivity.length === 0 ? (
        <div className="border border-dashed border-[#232D3F] rounded-xl p-6 text-center space-y-1.5">
          <p className="text-sm font-medium text-[#E2E8F0]">
            No recent fetches or downloads recorded yet
          </p>
          <p className="text-xs sm:text-sm text-[#94A3B8]">
            Whenever you fetch a YouTube link or download an MP4, MP3, M4A, SRT, VTT, or thumbnail, it will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="border border-[#1E2636] rounded-xl overflow-hidden divide-y divide-[#1E2636] bg-[#111827]">
          {recentActivity.map((item) => (
            <div
              key={item.videoId}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-[#141C2B] transition-colors duration-150"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-20 aspect-video rounded-md overflow-hidden bg-[#0B0F17] border border-[#232D3F] shrink-0 flex items-center justify-center">
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={`Thumbnail for ${item.title}`}
                      loading="lazy"
                      width={160}
                      height={90}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Film className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-white truncate">
                    {item.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                    <span className="truncate max-w-[160px]">{item.channelName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#161E2E] border border-[#263147] text-[11px] font-medium text-[#E2E8F0]">
                      {item.lastAction}
                    </span>
                    <span aria-hidden="true">·</span>
                    <code className="font-mono text-[#CBD5E1]">{item.videoId}</code>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => onSelectVideo(item.canonicalUrl)}
                  aria-label={`Load ${item.title}`}
                  className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 bg-[#161E2E] hover:bg-[#DC2626] border border-[#263147] hover:border-[#DC2626] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Load</span>
                </button>

                <a
                  href={item.canonicalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${item.title} on YouTube`}
                  className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] min-w-[44px] sm:min-w-[38px] px-2.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>

                <button
                  type="button"
                  onClick={() => onRemoveRecentItem(item.videoId)}
                  aria-label={`Remove ${item.title} from recent activity`}
                  className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] min-w-[44px] sm:min-w-[38px] px-2.5 bg-[#161E2E] hover:bg-[#7F1D1D] border border-[#263147] hover:border-[#7F1D1D] text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
