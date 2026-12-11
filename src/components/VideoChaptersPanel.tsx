import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  ListOrdered,
  Play,
  Scissors,
  Search,
  Sparkles,
} from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import {
  buildQuickJumpMarkers,
  buildYouTubeTimestampUrl,
  formatChaptersForClipboard,
  parseChapterTimestampToSeconds,
  type VideoChapterMarker,
} from '../lib/chapters';
import { formatDuration } from '../lib/youtube';

interface VideoChaptersPanelProps {
  videoId: string;
  videoTitle: string;
  durationSeconds: number | null;
  chapters: VideoChapterMarker[];
  activeStartSec: number | null;
  activeJumpLabel: string | null;
  onJumpToTimestamp: (startSec: number, label: string) => void;
  onClipChapter: (startSec: number, endSec: number | null, title: string) => void;
  onOpenAiChapters: () => void;
}

const DEFAULT_VISIBLE_CHAPTERS = 6;

export function VideoChaptersPanel({
  videoId,
  videoTitle,
  durationSeconds,
  chapters,
  activeStartSec,
  activeJumpLabel,
  onJumpToTimestamp,
  onClipChapter,
  onOpenAiChapters,
}: VideoChaptersPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [copied, setCopied] = useState(false);
  const [customTimeInput, setCustomTimeInput] = useState('');
  const [customTimeError, setCustomTimeError] = useState<string | null>(null);

  const quickJumps = useMemo(
    () => buildQuickJumpMarkers(durationSeconds),
    [durationSeconds]
  );

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chapters;
    return chapters.filter(
      (ch) =>
        ch.title.toLowerCase().includes(q) ||
        ch.startLabel.toLowerCase().includes(q) ||
        String(ch.index).includes(q)
    );
  }, [chapters, searchQuery]);

  const visibleChapters =
    showAll || searchQuery.trim().length > 0
      ? filteredChapters
      : filteredChapters.slice(0, DEFAULT_VISIBLE_CHAPTERS);

  const hasMoreChapters =
    !showAll &&
    searchQuery.trim().length === 0 &&
    filteredChapters.length > DEFAULT_VISIBLE_CHAPTERS;

  async function handleCopyChapters() {
    if (chapters.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatChaptersForClipboard(videoTitle, chapters));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission denial
    }
  }

  function handleCustomJumpSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const sec = parseChapterTimestampToSeconds(customTimeInput);
    if (sec === null) {
      setCustomTimeError('Use MM:SS or HH:MM:SS (for example 1:25).');
      return;
    }
    if (durationSeconds !== null && sec > durationSeconds) {
      setCustomTimeError(`Timestamp exceeds video length (${formatDuration(durationSeconds)}).`);
      return;
    }
    setCustomTimeError(null);
    onJumpToTimestamp(sec, `Timestamp ${formatDuration(sec)}`);
  }

  return (
    <section
      aria-label="Video chapter markers and timestamp jumps"
      data-testid="video-chapters-panel"
      className="px-5 sm:px-6 py-4 sm:py-5 border-b border-[#1E2636] bg-[#0E1420] space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <ListOrdered className="w-4 h-4 text-[#EF4444] shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-white">
              Chapter Markers &amp; Timestamp Jumps
            </h3>
            <span aria-hidden="true" className="text-[#475569]">·</span>
            <span className="text-xs text-[#94A3B8] font-mono tabular-nums">
              {chapters.length > 0
                ? `${chapters.length} chapters`
                : 'Quick timeline jumps'}
            </span>
            {activeStartSec !== null && (
              <>
                <span aria-hidden="true" className="text-[#475569]">·</span>
                <span className="text-xs text-[#F87171] font-mono tabular-nums">
                  Jumped to {formatDuration(activeStartSec)}
                  {activeJumpLabel ? ` (${activeJumpLabel})` : ''}
                </span>
              </>
            )}
          </div>
          <p className="text-xs text-[#94A3B8]">
            {chapters.length > 0
              ? 'Click any chapter marker or timeline segment to jump the preview player immediately, or set it as your clip range.'
              : 'No creator chapter list in description. Use quick timestamp jumps below, enter any time, or generate AI chapters.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {chapters.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => void handleCopyChapters()}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-medium text-[#CBD5E1] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                    <span>Copy Chapters</span>
                  </>
                )}
              </button>

              {activeStartSec !== null && (
                <a
                  href={buildYouTubeTimestampUrl(videoId, activeStartSec)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-medium text-[#CBD5E1] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <span>Open at {formatDuration(activeStartSec)}</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenAiChapters}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
              <span>Generate AI Chapters</span>
            </button>
          )}
        </div>
      </div>

      {/* Populated Creator Chapters Breakdown */}
      {chapters.length > 0 ? (
        <div className="space-y-3">
          {/* Interactive Proportional Timeline Bar */}
          <div className="space-y-1.5">
            <div
              role="group"
              aria-label="Interactive chapter timeline bar"
              className="flex items-stretch gap-0.5 h-3 w-full rounded overflow-hidden bg-[#0B0F17] p-0.5 border border-[#1E2636]"
            >
              {chapters.map((ch) => {
                const isActive = activeStartSec === ch.startSec;
                return (
                  <button
                    key={ch.index}
                    type="button"
                    onClick={() => onJumpToTimestamp(ch.startSec, ch.title)}
                    aria-label={`Jump to chapter ${ch.index}: ${ch.title} at ${ch.startLabel}`}
                    title={`${ch.startLabel} · ${ch.title}${ch.durationLabel ? ` (${ch.durationLabel})` : ''}`}
                    style={{ flexGrow: Math.max(2, ch.percentWidth) }}
                    className={`h-full rounded-[2px] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                      isActive
                        ? 'bg-[#EF4444]'
                        : 'bg-[#263147] hover:bg-[#475569]'
                    }`}
                  />
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B] tabular-nums">
              <span>{chapters[0].startLabel}</span>
              <span>
                {durationSeconds !== null
                  ? formatDuration(durationSeconds)
                  : chapters[chapters.length - 1].startLabel}
              </span>
            </div>
          </div>

          {/* Search Filter when >= 6 chapters */}
          {chapters.length >= 6 && (
            <div className="relative max-w-sm">
              <Search
                className="w-3.5 h-3.5 text-[#64748B] pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filter ${chapters.length} chapters by title or time...`}
                aria-label="Filter video chapters"
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 bg-[#0B0F17] border border-[#232D3F] rounded-lg text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444]"
              />
            </div>
          )}

          {/* Chapter Rows */}
          {visibleChapters.length === 0 ? (
            <div className="px-4 py-4 bg-[#0B0F17] border border-[#1E2636] rounded-lg text-xs text-[#94A3B8]">
              No chapters match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="border border-[#1E2636] rounded-lg overflow-hidden divide-y divide-[#1E2636] bg-[#0B0F17]">
              {visibleChapters.map((ch) => {
                const isActive = activeStartSec === ch.startSec;
                const pctRounded = Math.max(1, Math.round(ch.percentWidth));
                return (
                  <div
                    key={ch.index}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors duration-150 ${
                      isActive ? 'bg-[#161E2E]' : 'hover:bg-[#111827]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToTimestamp(ch.startSec, ch.title)}
                      aria-label={`Jump to ${ch.startLabel} ${ch.title}`}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] rounded-md py-0.5"
                    >
                      <span
                        className={`inline-flex items-center justify-center gap-1.5 min-w-[76px] min-h-[34px] px-2.5 py-1 rounded-md font-mono text-xs font-semibold tabular-nums shrink-0 transition-colors ${
                          isActive
                            ? 'bg-[#DC2626] text-white'
                            : 'bg-[#161E2E] group-hover:bg-[#DC2626] border border-[#263147] group-hover:border-[#DC2626] text-[#F87171] group-hover:text-white'
                        }`}
                      >
                        <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{ch.startLabel}</span>
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-sm font-medium text-white truncate">
                          <span className="font-mono text-[#64748B] mr-1.5 tabular-nums">
                            {String(ch.index).padStart(2, '0')}.
                          </span>
                          <span>{ch.title}</span>
                        </p>
                        {isActive && (
                          <p className="text-[11px] font-medium text-[#F87171]">
                            Active preview timestamp
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 pl-[88px] sm:pl-0">
                      {ch.durationLabel && (
                        <span className="font-mono text-xs text-[#94A3B8] tabular-nums whitespace-nowrap">
                          {ch.durationLabel}
                          <span className="text-[#475569]"> · </span>
                          {pctRounded}%
                        </span>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onClipChapter(ch.startSec, ch.endSec, ch.title)}
                          aria-label={`Set clip range to chapter ${ch.index}: ${ch.title}`}
                          title="Set download clip range to this chapter"
                          className="inline-flex items-center justify-center gap-1 min-h-[40px] sm:min-h-[34px] px-2.5 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-medium text-[#CBD5E1] hover:text-white rounded-md transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                        >
                          <Scissors className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                          <span>Clip</span>
                        </button>

                        <a
                          href={buildYouTubeTimestampUrl(videoId, ch.startSec)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open chapter ${ch.title} at ${ch.startLabel} on YouTube`}
                          title={`Open on YouTube at ${ch.startLabel}`}
                          className="inline-flex items-center justify-center min-w-[40px] sm:min-w-[34px] min-h-[40px] sm:min-h-[34px] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#94A3B8] hover:text-white rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Show All / Collapse Toggle */}
          {filteredChapters.length > DEFAULT_VISIBLE_CHAPTERS &&
            searchQuery.trim().length === 0 && (
              <button
                type="button"
                onClick={() => setShowAll((prev) => !prev)}
                aria-expanded={showAll}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                {hasMoreChapters ? (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Show all {filteredChapters.length} chapters</span>
                  </>
                ) : (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Show fewer chapters</span>
                  </>
                )}
              </button>
            )}
        </div>
      ) : (
        /* Quick Timeline Jumps + Custom Timestamp Jump when no creator chapters exist */
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {quickJumps.map((marker) => {
              const isActive = activeStartSec === marker.startSec;
              return (
                <button
                  key={marker.id}
                  type="button"
                  onClick={() =>
                    onJumpToTimestamp(marker.startSec, `${marker.label} · ${marker.timeLabel}`)
                  }
                  aria-label={`Jump to ${marker.label} at ${marker.timeLabel}`}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                    isActive
                      ? 'bg-[#DC2626] border-[#DC2626] text-white'
                      : 'bg-[#161E2E] hover:bg-[#1E293D] border-[#263147] text-[#E2E8F0] hover:text-white'
                  }`}
                >
                  <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{marker.timeLabel}</span>
                  <span className={isActive ? 'text-white/80' : 'text-[#94A3B8]'}>
                    {marker.label}
                  </span>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={handleCustomJumpSubmit}
            className="flex flex-wrap items-center gap-2 shrink-0"
          >
            <div className="relative">
              <Clock
                className="w-3.5 h-3.5 text-[#64748B] pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                inputMode="text"
                value={customTimeInput}
                onChange={(e) => {
                  setCustomTimeInput(e.target.value);
                  if (customTimeError) setCustomTimeError(null);
                }}
                placeholder="MM:SS"
                aria-label="Jump to custom timestamp"
                className="w-28 min-h-[44px] sm:min-h-[38px] pl-8 pr-2.5 py-1.5 bg-[#0B0F17] border border-[#263147] rounded-lg font-mono text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444]"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <span>Jump</span>
            </button>

            {activeStartSec !== null && (
              <a
                href={buildYouTubeTimestampUrl(videoId, activeStartSec)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-medium text-[#CBD5E1] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <span>YouTube ({formatDuration(activeStartSec)})</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </form>
        </div>
      )}

      {customTimeError && (
        <p role="alert" className="text-xs text-[#FCA5A5]">
          {customTimeError}
        </p>
      )}
    </section>
  );
}
