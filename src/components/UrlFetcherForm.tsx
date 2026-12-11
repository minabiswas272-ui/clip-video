import {
  Check,
  ClipboardPaste,
  Copy,
  Download,
  Link2,
  ListVideo,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { type FormEvent, type RefObject } from 'react';
import { type BatchParseResult } from '../lib/batch';
import { type ParsedYouTubeUrl } from '../lib/youtube';

export type FetchInputMode = 'single' | 'batch';

interface UrlFetcherFormProps {
  mode: FetchInputMode;
  url: string;
  batchText: string;
  parsedInfo: ParsedYouTubeUrl | null;
  detectedUniversalLabel?: { platform: string; host: string } | null;
  batchSummary: BatchParseResult;
  isLoading: boolean;
  isVerifying?: boolean;
  copied: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onModeChange: (mode: FetchInputMode) => void;
  onUrlChange: (value: string) => void;
  onBatchTextChange: (value: string) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onVerifyLink?: () => void;
  onPaste: () => void;
  onCopyLink: () => void;
  onClear: () => void;
}

const SOURCE_LABELS: Record<ParsedYouTubeUrl['sourceType'], string> = {
  watch: 'Watch URL',
  shortlink: 'youtu.be Short Link',
  shorts: 'YouTube Shorts',
  embed: 'Embed URL',
  live: 'Live Stream URL',
};

export function UrlFetcherForm({
  mode,
  url,
  batchText,
  parsedInfo,
  detectedUniversalLabel = null,
  batchSummary,
  isLoading,
  isVerifying = false,
  copied,
  inputRef,
  textareaRef,
  onModeChange,
  onUrlChange,
  onBatchTextChange,
  onSubmit,
  onVerifyLink,
  onPaste,
  onCopyLink,
  onClear,
}: UrlFetcherFormProps) {
  const hasSingleUrl = url.trim().length > 0;
  const hasBatchText = batchText.trim().length > 0;
  const detectedBatchCount = batchSummary.videos.length + batchSummary.playlists.length;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="bg-[#111827] border border-[#232D3F] rounded-xl p-4 sm:p-6"
    >
      <div className="flex flex-col gap-4">
        {/* Segmented Mode Control + Live Input Indicator */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="group"
            aria-label="URL input mode"
            className="inline-flex items-center gap-1 p-1 bg-[#0B0F17] border border-[#232D3F] rounded-lg self-start"
          >
            <button
              type="button"
              aria-pressed={mode === 'single'}
              onClick={() => onModeChange('single')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                mode === 'single'
                  ? 'bg-[#1E293D] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Single Link</span>
            </button>

            <button
              type="button"
              aria-pressed={mode === 'batch'}
              onClick={() => onModeChange('batch')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                mode === 'batch'
                  ? 'bg-[#1E293D] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <ListVideo className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Batch &amp; Playlist</span>
            </button>
          </div>

          {mode === 'single' && parsedInfo && (
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#94A3B8]">
              <span>{SOURCE_LABELS[parsedInfo.sourceType]}</span>
              <span aria-hidden="true">·</span>
              <span>
                ID:{' '}
                <code className="font-mono text-[#E2E8F0]">{parsedInfo.videoId}</code>
              </span>
            </div>
          )}

          {mode === 'single' && !parsedInfo && detectedUniversalLabel && (
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#94A3B8]">
              <span className="text-[#F87171] font-medium">{detectedUniversalLabel.platform}</span>
              <span aria-hidden="true">·</span>
              <code className="font-mono text-[#E2E8F0] truncate max-w-[200px]">
                {detectedUniversalLabel.host}
              </code>
            </div>
          )}

          {mode === 'batch' && hasBatchText && (
            <div className="flex items-center gap-2 text-xs text-[#94A3B8] tabular-nums">
              {batchSummary.playlists.length > 0 && (
                <span>
                  {batchSummary.playlists.length}{' '}
                  {batchSummary.playlists.length === 1 ? 'playlist' : 'playlists'}
                </span>
              )}
              {batchSummary.playlists.length > 0 && batchSummary.videos.length > 0 && (
                <span aria-hidden="true">·</span>
              )}
              {batchSummary.videos.length > 0 && (
                <span>
                  {batchSummary.videos.length}{' '}
                  {batchSummary.videos.length === 1 ? 'video' : 'videos'}
                </span>
              )}
              {detectedBatchCount === 0 && (
                <span className="text-[#FCA5A5]">No valid YouTube links detected yet</span>
              )}
            </div>
          )}
        </div>

        {mode === 'single' ? (
          <>
            <div className="space-y-2">
              <label
                htmlFor="youtube-url-input"
                className="block text-sm font-medium text-[#CBD5E1]"
              >
                Paste Any Link (YouTube, Social Media, or Direct File URL)
              </label>

              <div className="flex flex-col md:flex-row gap-3">
                <div className="relative flex-1 min-w-0">
                  <div className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[#64748B]">
                    <Link2 className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <input
                    ref={inputRef}
                    id="youtube-url-input"
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    value={url}
                    onChange={(e) => onUrlChange(e.target.value)}
                    placeholder="https://youtube.com/..., tiktok.com/..., reddit.com/..., or any .mp4 / .mp3 / .pdf URL"
                    aria-describedby="url-input-hint"
                    className="w-full min-h-[46px] pl-10 pr-4 py-2.5 bg-[#0B0F17] border border-[#263147] rounded-lg text-sm sm:text-base text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] transition-colors duration-150"
                  />
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onPaste}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3.5 py-2.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-sm font-medium text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <ClipboardPaste className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                    <span>Paste</span>
                  </button>

                  {onVerifyLink && (
                    <button
                      type="button"
                      onClick={onVerifyLink}
                      disabled={isVerifying}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 py-2.5 bg-[#161E2E] hover:bg-[#1E293D] disabled:opacity-60 border border-[#263147] hover:border-[#3B4B6B] text-sm font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                    >
                      {isVerifying ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-[#F87171]" aria-hidden="true" />
                          <span>Verifying...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4 text-[#22C55E]" aria-hidden="true" />
                          <span>Verify Link</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 bg-[#DC2626] hover:bg-[#EF4444] disabled:bg-[#7F1D1D] disabled:text-[#FCA5A5] text-white text-sm font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111827]"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Inspecting...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" aria-hidden="true" />
                        <span>Get Download</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p id="url-input-hint" className="text-xs text-[#94A3B8]">
                Works with YouTube, TikTok, Instagram, Reddit, Vimeo, X, SoundCloud, Google Drive, Dropbox, direct MP4/MP3/PDF/image files, or any webpage URL
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCopyLink}
                  disabled={!hasSingleUrl}
                  className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#161E2E] border border-[#263147] rounded-lg hover:bg-[#1E293D] hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onClear}
                  disabled={!hasSingleUrl && !isLoading}
                  className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#161E2E] border border-[#263147] rounded-lg hover:bg-[#1E293D] hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <X className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            {parsedInfo && (
              <div className="sm:hidden flex items-center gap-2 text-xs text-[#94A3B8] pt-2 border-t border-[#1E2636]">
                <span>{SOURCE_LABELS[parsedInfo.sourceType]}</span>
                <span aria-hidden="true">·</span>
                <span>
                  ID: <code className="font-mono text-[#E2E8F0]">{parsedInfo.videoId}</code>
                </span>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="space-y-2">
              <label
                htmlFor="youtube-batch-input"
                className="block text-sm font-medium text-[#CBD5E1]"
              >
                Multiple YouTube URLs or Playlist Link
              </label>

              <textarea
                ref={textareaRef}
                id="youtube-batch-input"
                rows={4}
                spellCheck={false}
                value={batchText}
                onChange={(e) => onBatchTextChange(e.target.value)}
                placeholder={'Paste multiple YouTube links (one per line or space-separated)\nor a public playlist link: https://www.youtube.com/playlist?list=...'}
                aria-describedby="batch-input-hint"
                className="w-full px-4 py-3 bg-[#0B0F17] border border-[#263147] rounded-lg font-mono text-xs sm:text-sm text-white placeholder:text-[#64748B] leading-relaxed focus:outline-none focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444] transition-colors duration-150"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p id="batch-input-hint" className="text-xs text-[#94A3B8]">
                Fetch up to 50 videos at once from pasted URLs or a public YouTube playlist
              </p>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onPaste}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs sm:text-sm font-medium text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <ClipboardPaste className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                  <span>Paste</span>
                </button>

                <button
                  type="button"
                  onClick={onClear}
                  disabled={!hasBatchText && !isLoading}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#161E2E] border border-[#263147] rounded-lg hover:bg-[#1E293D] hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <X className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                  <span>Clear</span>
                </button>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 py-2 bg-[#DC2626] hover:bg-[#EF4444] disabled:bg-[#7F1D1D] disabled:text-[#FCA5A5] text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111827]"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Fetching Queue...</span>
                    </>
                  ) : (
                    <>
                      <ListVideo className="w-4 h-4" aria-hidden="true" />
                      <span>Fetch Queue</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </form>
  );
}

