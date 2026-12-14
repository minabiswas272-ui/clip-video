import {
  AlertCircle,
  AudioLines,
  BarChart3,
  Bookmark,
  BookmarkCheck,
  CalendarClock,
  Captions,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Film,
  ImageDown,
  Loader2,
  Music,
  Play,
  QrCode,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Video,
  X,
  Zap,
  FileJson,
  FileText,
  Flame,
  Gauge,
  Sliders,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { extractErrorMessage, toSafeString } from '../lib/errorUtils';
import {
  loadVideoWorkbenchPref,
  saveVideoWorkbenchPref,
  type WorkbenchTabKey,
} from '../lib/localStorage';
import { type ScheduleDraftItem } from '../lib/downloadScheduler';
import { QRCodeModal } from './QRCodeModal';
import { TurboDownloadModal } from './TurboDownloadModal';
import { ViralHighlightsPanel } from './ViralHighlightsPanel';
import { MediaCompressorPanel } from './MediaCompressorPanel';
import { AudioWaveformCutter } from './AudioWaveformCutter';
import { AudioWaveformPreviewPlayer } from './AudioWaveformPreviewPlayer';
import { VideoChaptersPanel } from './VideoChaptersPanel';
import { VideoTrimmer } from './VideoTrimmer';
import {
  buildApiAudioPreviewUrl,
  isPreviewableAudioFormat,
  type PreviewableAudioFormatKey,
} from '../lib/audioWaveform';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeTimestampUrl,
  parseChapterTimestampToSeconds,
} from '../lib/chapters';
import {
  buildApiDownloadUrl,
  buildApiThumbnailUrl,
  buildThumbnailOptions,
  type AudioFormatKey,
  type EnrichedVideoInfo,
  validateClipRange,
} from '../lib/mediaExtractor';
import { buildMobileQrTargets } from '../lib/qrShare';
import {
  buildApiSubtitleUrl,
  buildSubtitleFilename,
  formatCuesToSrt,
  formatCuesToVtt,
  formatSubtitleTimestamp,
  type SubtitleCue,
  type SubtitleFormat,
} from '../lib/subtitles';
import { type VideoDecisionAnalysis } from '../lib/videoDecisions';
import { formatDuration } from '../lib/youtube';

export type AnalysisStatus = 'idle' | 'loading' | 'success' | 'error';
type WorkbenchTab = WorkbenchTabKey;

interface VideoResultCardProps {
  video: EnrichedVideoInfo;
  isSaved: boolean;
  isSaving: boolean;
  analysisStatus: AnalysisStatus;
  analysis: VideoDecisionAnalysis | null;
  analysisError: string | null;
  onSaveToggle: (video: EnrichedVideoInfo) => void;
  onAnalyze: (video: EnrichedVideoInfo) => void;
  onDownloadStart: (label: string, video?: EnrichedVideoInfo) => void;
  onCobaltDownload: (canonicalUrl: string) => void;
  onScheduleDownload?: (draft: ScheduleDraftItem) => void;
}

export function VideoResultCard({
  video,
  isSaved,
  isSaving,
  analysisStatus,
  analysis,
  analysisError,
  onSaveToggle,
  onAnalyze,
  onDownloadStart,
  onCobaltDownload,
  onScheduleDownload,
}: VideoResultCardProps) {
  const initialPref = useMemo(() => loadVideoWorkbenchPref(video.videoId), [video.videoId]);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [showPlayer, setShowPlayer] = useState(false);
  const [playerStartSec, setPlayerStartSec] = useState<number | null>(null);
  const [playerJumpNonce, setPlayerJumpNonce] = useState(0);
  const [activeJumpLabel, setActiveJumpLabel] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkbenchTab>(
    initialPref?.activeTab ?? (video.directStreamsAvailable ? 'video' : 'mirrors')
  );
  const [clipStartInput, setClipStartInput] = useState(initialPref?.clipStartInput ?? '');
  const [clipEndInput, setClipEndInput] = useState(initialPref?.clipEndInput ?? '');

  const defaultLang = video.captionTracks?.[0]?.languageCode ?? 'en';
  const [selectedLang, setSelectedLang] = useState(initialPref?.selectedLang ?? defaultLang);
  const [subtitleStatus, setSubtitleStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [subtitleAction, setSubtitleAction] = useState<SubtitleFormat | 'preview' | null>(null);
  const [subtitleError, setSubtitleError] = useState<string | null>(null);
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[] | null>(null);
  const [subtitleSource, setSubtitleSource] = useState<'youtube-captions' | 'ai-transcription' | null>(null);
  const [subtitleLoadedKey, setSubtitleLoadedKey] = useState<string | null>(null);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [isQROpen, setIsQROpen] = useState(false);
  const [qrInitialOptionId, setQrInitialOptionId] = useState<string | null>(null);
  const [selectedBitrate, setSelectedBitrate] = useState<'320' | '192' | '128'>('320');
  const [previewAudioFormat, setPreviewAudioFormat] =
    useState<PreviewableAudioFormatKey>('mp3-320');
  const [previewAutoLoadNonce, setPreviewAutoLoadNonce] = useState(0);

  const [aiSummaryStatus, setAiSummaryStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [aiSummaryData, setAiSummaryData] = useState<{
    summary: string[];
    chapters: Array<{ timestamp: string; title: string; description: string }>;
  } | null>(null);
  const [aiSummaryError, setAiSummaryError] = useState<string | null>(null);
  const [aiSummaryCopied, setAiSummaryCopied] = useState(false);
  const [turboModal, setTurboModal] = useState<{
    isOpen: boolean;
    downloadUrl: string;
    filename: string;
    formatLabel: string;
    estimatedSizeBytes?: number | null;
    mimeType?: string;
  }>({
    isOpen: false,
    downloadUrl: '',
    filename: '',
    formatLabel: '',
  });

  function handleOpenTurboDownload(
    formatKey: string,
    formatLabel: string,
    estimatedSizeBytes?: number | null,
    customStart?: number | null,
    customEnd?: number | null
  ) {
    const startToUse = customStart !== undefined ? customStart : activeClipStart;
    const endToUse = customEnd !== undefined ? customEnd : activeClipEnd;
    const downloadUrl = buildApiDownloadUrl(video.videoId, formatKey as any, startToUse, endToUse);
    const ext = formatKey.startsWith('mp3') ? 'mp3' : formatKey.startsWith('m4a') ? 'm4a' : 'mp4';
    const cleanTitle = video.title.replace(/[^a-zA-Z0-9_\-\s]/g, '').trim() || video.videoId;
    const clipSuffix = startToUse !== null && endToUse !== null ? `_clip_${startToUse}s-${endToUse}s` : '';
    const filename = `${cleanTitle}${clipSuffix}.${ext}`;

    onDownloadStart(`⚡ Turbo: ${formatLabel}`, video);
    setTurboModal({
      isOpen: true,
      downloadUrl,
      filename,
      formatLabel,
      estimatedSizeBytes,
      mimeType: ext === 'mp4' ? 'video/mp4' : ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4',
    });
  }

  useEffect(() => {
    const savedPref = loadVideoWorkbenchPref(video.videoId);
    setThumbFailed(false);
    setShowPlayer(false);
    setPlayerStartSec(null);
    setPlayerJumpNonce(0);
    setActiveJumpLabel(null);
    setClipStartInput(savedPref?.clipStartInput ?? '');
    setClipEndInput(savedPref?.clipEndInput ?? '');
    setActiveTab(
      savedPref?.activeTab ?? (video.directStreamsAvailable ? 'video' : 'mirrors')
    );
    setSelectedLang(
      savedPref?.selectedLang ?? video.captionTracks?.[0]?.languageCode ?? 'en'
    );
    setSubtitleStatus('idle');
    setSubtitleAction(null);
    setSubtitleError(null);
    setSubtitleCues(null);
    setSubtitleSource(null);
    setSubtitleLoadedKey(null);
    setCopiedTranscript(false);
    setAiSummaryStatus('idle');
    setAiSummaryData(null);
    setAiSummaryError(null);
    setPreviewAutoLoadNonce(0);
  }, [video.videoId, video.directStreamsAvailable, video.captionTracks]);

  function handleJumpToTimestamp(startSec: number, label: string) {
    const safeSec = Math.max(0, Math.floor(Number.isFinite(startSec) ? startSec : 0));
    setPlayerStartSec(safeSec);
    setActiveJumpLabel(label);
    setPlayerJumpNonce((prev) => prev + 1);
    setShowPlayer(true);
  }

  function handleClipChapter(startSec: number, endSec: number | null) {
    const safeStart = Math.max(0, Math.floor(startSec));
    const fallbackEnd =
      endSec !== null && endSec > safeStart
        ? Math.floor(endSec)
        : video.durationSeconds !== null && video.durationSeconds > safeStart
          ? video.durationSeconds
          : safeStart + 60;
    const boundedEnd = Math.min(fallbackEnd, safeStart + 900);

    setClipStartInput(formatDuration(safeStart));
    setClipEndInput(formatDuration(boundedEnd));

    if (activeTab === 'thumbnails' || activeTab === 'mirrors' || activeTab === 'ai-summary') {
      setActiveTab(video.directStreamsAvailable ? 'video' : 'subtitles');
    }
  }

  async function handleFetchAiSummary(targetVideo: EnrichedVideoInfo) {
    setAiSummaryStatus('loading');
    setAiSummaryError(null);
    try {
      const response = await fetch('/api/video-chapters-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          videoId: targetVideo.videoId,
          title: targetVideo.title,
          channelName: targetVideo.channelName,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        summary?: unknown;
        chapters?: unknown;
        error?: unknown;
      } | null;

      if (
        !response.ok ||
        !Array.isArray(payload?.summary) ||
        !Array.isArray(payload?.chapters)
      ) {
        setAiSummaryStatus('error');
        setAiSummaryError(
          extractErrorMessage(
            payload?.error ?? payload,
            `Could not generate AI summary (status ${response.status}).`
          )
        );
        return;
      }

      const safeSummary = payload.summary
        .map((item) => toSafeString(item, '').trim())
        .filter(Boolean);
      const safeChapters = payload.chapters
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item) => ({
          timestamp: toSafeString(item.timestamp, '0:00').trim() || '0:00',
          title: toSafeString(item.title, 'Chapter').trim() || 'Chapter',
          description: toSafeString(item.description, '').trim(),
        }));

      setAiSummaryData({
        summary: safeSummary,
        chapters: safeChapters,
      });
      setAiSummaryStatus('success');
    } catch (error) {
      setAiSummaryStatus('error');
      setAiSummaryError(
        extractErrorMessage(error, 'Unable to reach the AI summary endpoint.')
      );
    }
  }

  useEffect(() => {
    saveVideoWorkbenchPref(video.videoId, {
      activeTab,
      clipStartInput,
      clipEndInput,
      selectedLang,
    });
  }, [video.videoId, activeTab, clipStartInput, clipEndInput, selectedLang]);

  useEffect(() => {
    if (activeTab === 'ai-summary' && aiSummaryStatus === 'idle') {
      void handleFetchAiSummary(video);
    }
  }, [activeTab, aiSummaryStatus, video]);

  const clipValidation = useMemo(
    () => validateClipRange(clipStartInput, clipEndInput, video.durationSeconds),
    [clipStartInput, clipEndInput, video.durationSeconds]
  );

  const hasClipInputs =
    clipStartInput.trim().length > 0 || clipEndInput.trim().length > 0;
  const activeClipStart = clipValidation.valid ? clipValidation.startSec : null;
  const activeClipEnd = clipValidation.valid ? clipValidation.endSec : null;
  const clipInvalid = hasClipInputs && !clipValidation.valid;

  const qrOptions = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return buildMobileQrTargets({
      video,
      origin,
      clipStartSec: activeClipStart,
      clipEndSec: activeClipEnd,
      subtitleLang: selectedLang,
    });
  }, [video, activeClipStart, activeClipEnd, selectedLang]);

  const activeClipBadgeLabel =
    hasClipInputs && clipValidation.valid && activeClipStart !== null && activeClipEnd !== null
      ? `${formatDuration(activeClipStart)} – ${formatDuration(activeClipEnd)}`
      : null;

  function openQrModal(optionId?: string) {
    if (optionId) {
      setQrInitialOptionId(optionId);
    } else if (activeTab === 'audio') {
      setQrInitialOptionId(`audio:mp3-${selectedBitrate}`);
    } else if (activeTab === 'subtitles') {
      setQrInitialOptionId('subtitles:srt');
    } else if (activeTab === 'thumbnails') {
      setQrInitialOptionId('thumbnail:maxres');
    } else if (activeTab === 'mirrors' || activeTab === 'ai-summary') {
      setQrInitialOptionId('watch:youtube');
    } else {
      const firstVideo = qrOptions.find((opt) => opt.category === 'video');
      setQrInitialOptionId(firstVideo?.id ?? 'watch:youtube');
    }
    setIsQROpen(true);
  }

  const currentSubtitleKey = `${video.videoId}:${selectedLang}:${activeClipStart ?? ''}:${activeClipEnd ?? ''}`;
  const hasLoadedSubtitlesForCurrentKey =
    subtitleStatus === 'success' &&
    subtitleCues !== null &&
    subtitleLoadedKey === currentSubtitleKey;

  const languageOptions = useMemo(() => {
    const fallbackPresets = [
      { languageCode: 'en', label: 'English', isAutoGenerated: false },
      { languageCode: 'es', label: 'Spanish', isAutoGenerated: false },
      { languageCode: 'fr', label: 'French', isAutoGenerated: false },
      { languageCode: 'de', label: 'German', isAutoGenerated: false },
      { languageCode: 'pt', label: 'Portuguese', isAutoGenerated: false },
      { languageCode: 'ja', label: 'Japanese', isAutoGenerated: false },
      { languageCode: 'hi', label: 'Hindi', isAutoGenerated: false },
    ];
    const merged = [...(video.captionTracks ?? [])];
    const seen = new Set(merged.map((t) => t.languageCode));
    for (const preset of fallbackPresets) {
      if (!seen.has(preset.languageCode)) {
        seen.add(preset.languageCode);
        merged.push(preset);
      }
    }
    return merged;
  }, [video.captionTracks]);

  function triggerSubtitleBlobDownload(cues: SubtitleCue[], format: SubtitleFormat, lang: string) {
    const content = format === 'vtt' ? formatCuesToVtt(cues) : formatCuesToSrt(cues);
    const mimeType = format === 'vtt' ? 'text/vtt;charset=utf-8' : 'application/x-subrip;charset=utf-8';
    const blob = new Blob([content], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = buildSubtitleFilename(video.title, lang, format);
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 10_000);
  }

  function triggerTxtTranscriptDownload(cues: SubtitleCue[], lang: string) {
    const plainText = cues.map((c) => c.text).join('\n');
    const blob = new Blob([plainText], { type: 'text/plain;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = `${video.videoId}-${lang}-transcript.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    onDownloadStart('Plain Text Transcript (.TXT)');
  }

  function triggerJsonMetadataDownload() {
    const jsonStr = JSON.stringify(video, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = `${video.videoId}-metadata.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    onDownloadStart('Video Metadata (.JSON)');
  }

  function downloadThumbnailAsFormat(imageUrl: string, label: string, format: 'jpg' | 'webp') {
    if (format === 'jpg') {
      const anchor = document.createElement('a');
      anchor.href = imageUrl;
      anchor.download = `${video.videoId}-${label}.jpg`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      onDownloadStart(`${label} Thumbnail (JPG)`);
      return;
    }

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 1280;
        canvas.height = img.naturalHeight || 720;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const dataUrl = canvas.toDataURL('image/webp', 0.92);
          const anchor = document.createElement('a');
          anchor.href = dataUrl;
          anchor.download = `${video.videoId}-${label}.webp`;
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          onDownloadStart(`${label} Thumbnail (WebP)`);
        }
      };
      img.src = imageUrl;
    } catch {
      onDownloadStart(`${label} Thumbnail`);
    }
  }

  async function handleSubtitleAction(action: SubtitleFormat | 'preview') {
    if (clipInvalid) return;

    if (hasLoadedSubtitlesForCurrentKey && subtitleCues) {
      if (action === 'srt' || action === 'vtt') {
        triggerSubtitleBlobDownload(subtitleCues, action, selectedLang);
        onDownloadStart(`${action.toUpperCase()} subtitles`);
      }
      return;
    }

    setSubtitleStatus('loading');
    setSubtitleAction(action);
    setSubtitleError(null);

    try {
      const url = buildApiSubtitleUrl(
        video.videoId,
        'json',
        selectedLang,
        activeClipStart,
        activeClipEnd
      );
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const payload = (await response.json().catch(() => null)) as {
        cues?: SubtitleCue[];
        source?: 'youtube-captions' | 'ai-transcription';
        languageCode?: string;
        error?: unknown;
      } | null;

      if (!response.ok || !Array.isArray(payload?.cues) || payload.cues.length === 0) {
        setSubtitleStatus('error');
        setSubtitleError(
          extractErrorMessage(
            payload?.error ?? payload,
            'Could not extract captions or subtitles for this video.'
          )
        );
        return;
      }

      const safeCues = payload.cues
        .filter((c): c is SubtitleCue => Boolean(c) && typeof c === 'object')
        .map((c) => ({
          startSec: typeof c.startSec === 'number' && Number.isFinite(c.startSec) ? c.startSec : 0,
          endSec: typeof c.endSec === 'number' && Number.isFinite(c.endSec) ? c.endSec : 0,
          text: toSafeString(c.text, ''),
        }))
        .filter((c) => c.text.length > 0);

      if (safeCues.length === 0) {
        setSubtitleStatus('error');
        setSubtitleError('Could not extract captions or subtitles for this video.');
        return;
      }

      setSubtitleCues(safeCues);
      setSubtitleSource(payload.source ?? null);
      setSubtitleLoadedKey(currentSubtitleKey);
      setSubtitleStatus('success');

      if (action === 'srt' || action === 'vtt') {
        triggerSubtitleBlobDownload(
          safeCues,
          action,
          toSafeString(payload.languageCode, selectedLang) || selectedLang
        );
        onDownloadStart(`${action.toUpperCase()} subtitles`);
      }
    } catch (error) {
      setSubtitleStatus('error');
      setSubtitleError(
        extractErrorMessage(error, 'Unable to reach subtitle extraction service right now.')
      );
    } finally {
      setSubtitleAction(null);
    }
  }

  async function handleCopyTranscript() {
    if (!subtitleCues?.length) return;
    const plain = subtitleCues.map((c) => c.text).join('\n');
    try {
      await navigator.clipboard.writeText(plain);
      setCopiedTranscript(true);
      window.setTimeout(() => setCopiedTranscript(false), 2000);
    } catch {
      // Ignore clipboard denial
    }
  }

  const thumbnailList = useMemo(
    () =>
      video.thumbnails?.length
        ? video.thumbnails
        : buildThumbnailOptions(video.videoId),
    [video.thumbnails, video.videoId]
  );

  const depthPercent = analysis
    ? Math.max(0, Math.min(100, Math.round(analysis.referenceDepth.normalized * 100)))
    : 0;

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Video preview and download options"
      className="bg-[#111827] border border-[#232D3F] rounded-xl overflow-hidden"
    >
      {/* Video Preview Header */}
      <div className="p-5 sm:p-6 border-b border-[#1E2636] grid grid-cols-1 md:grid-cols-[320px_1fr] gap-5 sm:gap-6 items-stretch">
        <div className="relative aspect-video w-full rounded-lg overflow-hidden bg-[#0B0F17] border border-[#232D3F]">
          {showPlayer ? (
            <iframe
              key={`${video.videoId}-${playerJumpNonce}`}
              src={buildYouTubeEmbedUrl(video.videoId, playerStartSec, playerJumpNonce > 0)}
              title={`Embedded preview for ${video.title}`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : !thumbFailed ? (
            <>
              <img
                src={video.links.thumbnailPreviewUrl}
                alt={`Thumbnail for ${video.title}`}
                referrerPolicy="no-referrer"
                onError={() => setThumbFailed(true)}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/40 to-transparent pointer-events-none" />
              {video.durationSeconds !== null && (
                <span className="absolute bottom-2.5 left-2.5 px-1.5 py-0.5 rounded bg-black/80 font-mono text-xs font-medium text-white tabular-nums">
                  {formatDuration(video.durationSeconds)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowPlayer(true)}
                className="absolute bottom-2 right-2 inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-md bg-black/80 hover:bg-[#DC2626] text-xs font-semibold text-white transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <Play className="w-3 h-3" aria-hidden="true" />
                <span>Play Preview</span>
              </button>
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#64748B] bg-gradient-to-br from-[#161E2E] to-[#0B0F17] p-4 text-center">
              <Film className="w-7 h-7 text-[#94A3B8]" aria-hidden="true" />
              <span className="text-xs font-medium text-[#94A3B8] line-clamp-2">
                {video.title}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-2.5">
            <h2 className="font-display text-lg sm:text-xl font-semibold text-white leading-snug text-balance">
              {video.title}
            </h2>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[#94A3B8]">
              {video.channelUrl ? (
                <a
                  href={video.channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#CBD5E1] hover:text-white transition-colors duration-150 hover:underline underline-offset-4"
                >
                  {video.channelName}
                </a>
              ) : (
                <span>{video.channelName}</span>
              )}
              {video.durationSeconds !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#E2E8F0] tabular-nums">
                    {formatDuration(video.durationSeconds)}
                  </span>
                </>
              )}
              {video.viewCount && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{video.viewCount}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                ID <code className="font-mono text-[#E2E8F0]">{video.videoId}</code>
              </span>
              <span aria-hidden="true">·</span>
              <a
                href={video.canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#CBD5E1] hover:text-white transition-colors duration-150"
              >
                <span>YouTube</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#1E2636]">
            <a
              href={buildApiThumbnailUrl(video.videoId, 'maxres')}
              download={`${video.videoId}-thumbnail.jpg`}
              onClick={() => onDownloadStart('HD thumbnail')}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <ImageDown className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
              <span>Download Thumbnail (HD)</span>
            </a>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => onSaveToggle(video)}
              className={`inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 border text-xs font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                isSaved
                  ? 'bg-[#1E293D] border-[#22C55E]/50 text-white hover:bg-[#26334B]'
                  : 'bg-[#161E2E] hover:bg-[#1E293D] border-[#263147] text-[#E2E8F0] hover:text-white'
              }`}
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#94A3B8]" aria-hidden="true" />
              ) : isSaved ? (
                <BookmarkCheck className="w-4 h-4 text-[#22C55E]" aria-hidden="true" />
              ) : (
                <Bookmark className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
              )}
              <span>{isSaved ? 'Saved in History' : 'Save Video'}</span>
            </button>

            <button
              type="button"
              disabled={analysisStatus === 'loading'}
              onClick={() => onAnalyze(video)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              {analysisStatus === 'loading' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#EF4444]" aria-hidden="true" />
              ) : (
                <BarChart3 className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
              )}
              <span>
                {analysisStatus === 'loading'
                  ? 'Scoring...'
                  : analysisStatus === 'success'
                    ? 'Re-score Video'
                    : 'Score & Categorize'}
              </span>
            </button>

            {showPlayer && (
              <button
                type="button"
                onClick={() => setShowPlayer(false)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <span>Show Thumbnail</span>
              </button>
            )}

            {onScheduleDownload && (
              <button
                type="button"
                onClick={() => {
                  const preferred = video.videoFormats[0];
                  const formatKey = preferred?.formatKey ?? 'mp4-1080';
                  onScheduleDownload({
                    title: video.title,
                    sourceUrl: video.canonicalUrl,
                    downloadUrl: buildApiDownloadUrl(
                      video.videoId,
                      formatKey,
                      activeClipStart,
                      activeClipEnd
                    ),
                    formatLabel: preferred ? `${preferred.qualityLabel} MP4` : '1080p Full HD MP4',
                    platformName: 'YouTube',
                    estimatedSizeLabel: preferred?.sizeLabel ?? '~260 MB',
                  });
                }}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <CalendarClock className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
                <span>Schedule Off-Peak</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openQrModal()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <QrCode className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
              <span>Share QR</span>
            </button>

            <button
              type="button"
              onClick={() => triggerJsonMetadataDownload()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <FileJson className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
              <span>Metadata (.JSON)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Video Chapter Markers Breakdown & Timestamp Jump Buttons */}
      <VideoChaptersPanel
        videoId={video.videoId}
        videoTitle={video.title}
        durationSeconds={video.durationSeconds}
        chapters={video.chapters ?? []}
        activeStartSec={playerStartSec}
        activeJumpLabel={activeJumpLabel}
        onJumpToTimestamp={handleJumpToTimestamp}
        onClipChapter={(startSec, endSec) => handleClipChapter(startSec, endSec)}
        onOpenAiChapters={() => {
          setActiveTab('ai-summary');
          if (aiSummaryStatus === 'idle') {
            void handleFetchAiSummary(video);
          }
        }}
      />

      {/* Tabbed Direct Downloads & Mirrors Workbench */}
      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Download format categories"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#0B0F17] border border-[#232D3F] rounded-lg self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'video'}
              onClick={() => setActiveTab('video')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                activeTab === 'video'
                  ? 'bg-[#1E293D] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Video MP4 ({video.videoFormats.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'audio'}
              onClick={() => setActiveTab('audio')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                activeTab === 'audio'
                  ? 'bg-[#1E293D] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Music className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Audio MP3 / M4A ({video.audioFormats.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'subtitles'}
              onClick={() => setActiveTab('subtitles')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                activeTab === 'subtitles'
                  ? 'bg-[#1E293D] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Captions className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Subtitles (SRT / VTT
                {video.captionTracks?.length ? ` · ${video.captionTracks.length}` : ''})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'thumbnails'}
              onClick={() => setActiveTab('thumbnails')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                activeTab === 'thumbnails'
                  ? 'bg-[#1E293D] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <ImageDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Thumbnails</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'mirrors'}
              onClick={() => setActiveTab('mirrors')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                activeTab === 'mirrors'
                  ? 'bg-[#1E293D] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>External Mirrors</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ai-summary'}
              onClick={() => {
                setActiveTab('ai-summary');
                if (aiSummaryStatus === 'idle') {
                  void handleFetchAiSummary(video);
                }
              }}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                activeTab === 'ai-summary'
                  ? 'bg-[#1E293D] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
              <span>AI Summary &amp; Chapters</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'viral-shorts'}
              onClick={() => setActiveTab('viral-shorts')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                activeTab === 'viral-shorts'
                  ? 'bg-[#1E293D] text-white shadow'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>AI Viral Shorts (TikTok/Reels)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'compressor'}
              onClick={() => setActiveTab('compressor')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                activeTab === 'compressor'
                  ? 'bg-[#1E293D] text-white shadow'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Gauge className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Fit-to-Size Compressor</span>
            </button>
          </div>

          {video.streamNotice && (
            <div className={`p-3 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
              video.directStreamsAvailable
                ? 'bg-[#131B29] border-[#23314B] text-[#94A3B8]'
                : 'bg-[#181E2B] border-[#2A374F] text-[#CBD5E1]'
            }`}>
              <div className="flex items-center gap-2 min-w-0">
                <span className={`w-2 h-2 rounded-full shrink-0 ${
                  video.directStreamsAvailable ? 'bg-[#22C55E]' : 'bg-[#38BDF8] animate-pulse'
                }`} />
                <span className="leading-relaxed">
                  {video.directStreamsAvailable
                    ? video.streamNotice
                    : 'High-speed mirror mode active for this video: 1080p MP4, 720p MP4 & 320k MP3 downloads are pre-configured below.'}
                </span>
              </div>
              {!video.directStreamsAvailable && (
                <button
                  type="button"
                  onClick={() => setActiveTab('mirrors')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#38BDF8] hover:text-white shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  <span>All Mirrors</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Optional Clip Trimmer (Video, Audio & Subtitles Tabs) */}
        {(activeTab === 'subtitles' ||
          ((activeTab === 'video' || activeTab === 'audio') &&
            video.directStreamsAvailable)) && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-[#0E1420] border border-[#1E2636] rounded-lg">
            <div className="flex items-center gap-2 text-xs text-[#CBD5E1]">
              <Scissors className="w-3.5 h-3.5 text-[#EF4444] shrink-0" aria-hidden="true" />
              <span className="font-medium">Clip Range (Optional)</span>
              {hasClipInputs && clipValidation.valid && activeClipStart !== null && activeClipEnd !== null && (
                <span className="font-mono text-[#94A3B8] tabular-nums">
                  · Exporting {formatDuration(activeClipStart)} – {formatDuration(activeClipEnd)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="clip-start-input">
                Clip start time
              </label>
              <input
                id="clip-start-input"
                type="text"
                inputMode="text"
                value={clipStartInput}
                onChange={(e) => setClipStartInput(e.target.value)}
                placeholder="Start (0:00)"
                aria-label="Clip start time"
                className="w-28 min-h-[36px] px-2.5 py-1 bg-[#0B0F17] border border-[#263147] rounded-md font-mono text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444]"
              />
              <span className="text-xs text-[#64748B]" aria-hidden="true">
                to
              </span>
              <label className="sr-only" htmlFor="clip-end-input">
                Clip end time
              </label>
              <input
                id="clip-end-input"
                type="text"
                inputMode="text"
                value={clipEndInput}
                onChange={(e) => setClipEndInput(e.target.value)}
                placeholder={
                  video.durationSeconds !== null
                    ? `End (${formatDuration(video.durationSeconds)})`
                    : 'End (0:30)'
                }
                aria-label="Clip end time"
                className="w-28 min-h-[36px] px-2.5 py-1 bg-[#0B0F17] border border-[#263147] rounded-md font-mono text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444]"
              />
              {hasClipInputs && (
                <button
                  type="button"
                  onClick={() => {
                    setClipStartInput('');
                    setClipEndInput('');
                  }}
                  aria-label="Reset clip range"
                  className="inline-flex items-center justify-center min-h-[36px] px-2.5 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-medium text-[#CBD5E1] hover:text-white rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {clipInvalid && clipValidation.error && (
          <p role="alert" className="text-xs text-[#FCA5A5]">
            {clipValidation.error}
          </p>
        )}

        {/* Tab Panel: Video MP4 */}
        {activeTab === 'video' && (
          <div className="space-y-4">
            {video.directStreamsAvailable && (
              <VideoTrimmer
                videoId={video.videoId}
                durationSeconds={video.durationSeconds}
                clipStartInput={clipStartInput}
                clipEndInput={clipEndInput}
                onClipChange={(start, end) => {
                  setClipStartInput(start);
                  setClipEndInput(end);
                }}
              />
            )}

            <div className="border border-[#1E2636] rounded-lg overflow-hidden divide-y divide-[#1E2636]">
            {video.videoFormats.length === 0 ? (
              <div className="p-5 text-sm text-[#94A3B8] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0E1420]">
                <span>Direct MP4 streams are unavailable for this video. Use External Mirrors instead.</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('mirrors')}
                  className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open External Mirrors
                </button>
              </div>
            ) : (
              video.videoFormats.map((option) => {
                const isMirror = option.mode === 'mirror' || !video.directStreamsAvailable;
                const href = isMirror
                  ? video.links.server1Url
                  : buildApiDownloadUrl(
                      video.videoId,
                      option.formatKey,
                      activeClipStart,
                      activeClipEnd
                    );
                return (
                  <div
                    key={option.formatKey}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-[#0E1420] hover:bg-[#141C2B] transition-colors duration-150"
                  >
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
                      <span className="font-display text-sm font-semibold text-white min-w-[115px]">
                        {option.qualityLabel}
                      </span>
                      <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                        {option.resolution}
                        {option.fps && option.fps > 30 ? ` · ${option.fps}fps` : ''}
                      </span>
                      <span className="text-xs text-[#94A3B8]">{option.codecLabel}</span>
                      <span className="font-mono text-xs text-[#CBD5E1] tabular-nums">
                        {option.sizeLabel}
                      </span>
                    </div>

                    {clipInvalid ? (
                      <span className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-1.5 bg-[#161E2E] border border-[#263147] text-xs font-semibold text-[#64748B] rounded-lg whitespace-nowrap shrink-0 self-start sm:self-center">
                        Fix Clip Range
                      </span>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                        {onScheduleDownload && (
                          <button
                            type="button"
                            onClick={() =>
                              onScheduleDownload({
                                title: video.title,
                                sourceUrl: video.canonicalUrl,
                                downloadUrl: buildApiDownloadUrl(
                                  video.videoId,
                                  option.formatKey,
                                  activeClipStart,
                                  activeClipEnd
                                ),
                                formatLabel: `${option.qualityLabel} MP4`,
                                platformName: 'YouTube',
                                estimatedSizeLabel: option.sizeLabel,
                              })
                            }
                            aria-label={`Schedule ${option.qualityLabel} MP4 for off-peak download`}
                            title="Queue for off-peak hours"
                            className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                          >
                            <Clock className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                            <span className="hidden md:inline">Schedule</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openQrModal(`video:${option.formatKey}`)}
                          aria-label={`Generate QR code for ${option.qualityLabel} MP4`}
                          title="Send download link to phone via QR"
                          className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                        >
                          <QrCode className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                          <span className="hidden md:inline">QR</span>
                        </button>
                        {!isMirror && (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenTurboDownload(
                                option.formatKey,
                                `${option.qualityLabel} MP4`,
                                option.sizeBytes
                              )
                            }
                            aria-label={`⚡ Turbo Accelerated Download ${option.qualityLabel} MP4`}
                            title="⚡ Multi-Threaded Turbo Download (8x Concurrency)"
                            className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] px-3 py-1.5 bg-gradient-to-r from-amber-600 to-[#EF4444] hover:from-amber-500 hover:to-[#DC2626] text-xs font-bold text-white rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 shadow-md shadow-red-500/20 cursor-pointer"
                          >
                            <Zap className="w-3.5 h-3.5 text-amber-200" aria-hidden="true" />
                            <span>Turbo</span>
                          </button>
                        )}
                        <a
                          href={href}
                          download={!isMirror}
                          target={isMirror ? '_blank' : undefined}
                          rel={isMirror ? 'noopener noreferrer' : undefined}
                          onClick={() => onDownloadStart(`${option.qualityLabel} MP4`)}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-1.5 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Download MP4{isMirror ? ' (Fast Mirror)' : ''}</span>
                          {isMirror && <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />}
                        </a>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            </div>
          </div>
        )}

        {/* Tab Panel: Audio MP3 / M4A */}
        {activeTab === 'audio' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-[#0E1420] border border-[#1E2636] rounded-lg">
              <div className="flex items-center gap-2 text-xs text-[#CBD5E1]">
                <Music className="w-3.5 h-3.5 text-[#EF4444] shrink-0" aria-hidden="true" />
                <span className="font-semibold text-white">Audio Bitrate Quality Selector</span>
                <span className="text-[#94A3B8]">· MP3 &amp; M4A encoder</span>
              </div>
              <div className="flex items-center gap-2">
                <label className="sr-only" htmlFor="audio-bitrate-select">
                  Audio bitrate selector
                </label>
                <select
                  id="audio-bitrate-select"
                  aria-label="Audio bitrate selector"
                  value={selectedBitrate}
                  onChange={(e) => {
                    const nextRate = e.target.value as '320' | '192' | '128';
                    setSelectedBitrate(nextRate);
                    if (previewAudioFormat.startsWith('mp3-')) {
                      setPreviewAudioFormat(`mp3-${nextRate}` as PreviewableAudioFormatKey);
                    }
                  }}
                  className="min-h-[38px] px-3 py-1.5 bg-[#0B0F17] border border-[#263147] rounded-md text-xs font-semibold text-white focus:outline-none focus:border-[#EF4444]"
                >
                  <option value="320">320 kbps (Ultra Quality MP3)</option>
                  <option value="192">192 kbps (High Quality MP3)</option>
                  <option value="128">128 kbps (Standard M4A / MP3)</option>
                </select>
              </div>
            </div>

            {video.audioFormats.length > 0 && (
              <AudioWaveformPreviewPlayer
                videoId={video.videoId}
                videoTitle={video.title}
                durationSeconds={video.durationSeconds}
                directStreamsAvailable={video.directStreamsAvailable}
                selectedFormatKey={previewAudioFormat}
                clipStartSec={activeClipStart}
                clipEndSec={activeClipEnd}
                autoLoadNonce={previewAutoLoadNonce}
                onFormatChange={(nextFormat) => {
                  setPreviewAudioFormat(nextFormat);
                  if (nextFormat === 'mp3-320') setSelectedBitrate('320');
                  else if (nextFormat === 'mp3-192') setSelectedBitrate('192');
                  else if (nextFormat === 'mp3-128') setSelectedBitrate('128');
                }}
                onDownloadStart={(label) => onDownloadStart(label)}
              />
            )}

            {video.audioFormats.length > 0 && (
              <AudioWaveformCutter
                videoId={video.videoId}
                durationSeconds={video.durationSeconds}
                clipStartInput={clipStartInput}
                clipEndInput={clipEndInput}
                onClipChange={(start, end) => {
                  setClipStartInput(start);
                  setClipEndInput(end);
                }}
                audioPreviewUrl={
                  video.directStreamsAvailable
                    ? buildApiAudioPreviewUrl(
                        video.videoId,
                        previewAudioFormat,
                        activeClipStart,
                        activeClipEnd
                      )
                    : undefined
                }
              />
            )}

            <div className="border border-[#1E2636] rounded-lg overflow-hidden divide-y divide-[#1E2636]">
              {video.audioFormats.length === 0 ? (
                <div className="p-5 text-sm text-[#94A3B8] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0E1420]">
                  <span>Direct audio streams are unavailable for this video. Use External Mirrors instead.</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('mirrors')}
                    className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open External Mirrors
                  </button>
                </div>
              ) : (
                video.audioFormats.map((option) => {
                  const isAudioMirror = option.mode === 'mirror' || !video.directStreamsAvailable;
                  const formatKeyToUse: AudioFormatKey = option.formatKey.startsWith('mp3-')
                    ? (`mp3-${selectedBitrate}` as AudioFormatKey)
                    : option.formatKey;
                  const canPreviewRow = isPreviewableAudioFormat(option.formatKey);
                  const isActivePreviewFormat =
                    canPreviewRow && previewAudioFormat === option.formatKey;
                  const href = isAudioMirror
                    ? video.links.server2Url
                    : buildApiDownloadUrl(
                        video.videoId,
                        formatKeyToUse,
                        activeClipStart,
                        activeClipEnd
                      );
                  return (
                    <div
                      key={option.formatKey}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-[#0E1420] hover:bg-[#141C2B] transition-colors duration-150"
                    >
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
                        <span className="font-display text-sm font-semibold text-white min-w-[165px]">
                          {option.label}
                        </span>
                        <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                          {option.bitrateLabel}
                        </span>
                        <span className="text-xs text-[#94A3B8]">{option.codecLabel}</span>
                        <span className="font-mono text-xs text-[#CBD5E1] tabular-nums">
                          {option.sizeLabel}
                        </span>
                      </div>

                      {clipInvalid ? (
                        <span className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-1.5 bg-[#161E2E] border border-[#263147] text-xs font-semibold text-[#64748B] rounded-lg whitespace-nowrap shrink-0 self-start sm:self-center">
                          Fix Clip Range
                        </span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                          {canPreviewRow && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isPreviewableAudioFormat(option.formatKey)) {
                                  setPreviewAudioFormat(option.formatKey);
                                  if (option.formatKey === 'mp3-320') setSelectedBitrate('320');
                                  else if (option.formatKey === 'mp3-192') setSelectedBitrate('192');
                                  else if (option.formatKey === 'mp3-128') setSelectedBitrate('128');
                                  setPreviewAutoLoadNonce((n) => n + 1);
                                }
                              }}
                              aria-label={`Preview ${option.label} waveform`}
                              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border text-xs font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                                isActivePreviewFormat
                                  ? 'bg-[#DC2626]/15 border-[#EF4444]/60 text-white'
                                  : 'bg-[#161E2E] hover:bg-[#1E293D] border-[#263147] text-[#E2E8F0] hover:text-white'
                              }`}
                            >
                              <AudioLines className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                              <span>Preview</span>
                            </button>
                          )}
                          {onScheduleDownload && (
                            <button
                              type="button"
                              onClick={() =>
                                onScheduleDownload({
                                  title: video.title,
                                  sourceUrl: video.canonicalUrl,
                                  downloadUrl: buildApiDownloadUrl(
                                    video.videoId,
                                    formatKeyToUse,
                                    activeClipStart,
                                    activeClipEnd
                                  ),
                                  formatLabel: option.label,
                                  platformName: 'YouTube',
                                  estimatedSizeLabel: option.sizeLabel,
                                })
                              }
                              aria-label={`Schedule ${option.label} for off-peak download`}
                              title="Queue for off-peak hours"
                              className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                            >
                              <Clock className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                              <span className="hidden md:inline">Schedule</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openQrModal(`audio:${formatKeyToUse}`)}
                            aria-label={`Generate QR code for ${option.label}`}
                            title="Send audio download link to phone via QR"
                            className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                          >
                            <QrCode className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                            <span className="hidden md:inline">QR</span>
                          </button>
                          {!isAudioMirror && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenTurboDownload(
                                  formatKeyToUse,
                                  `${option.label}`,
                                  option.sizeBytes
                                )
                              }
                              aria-label={`⚡ Turbo Accelerated Download ${option.label}`}
                              title="⚡ Multi-Threaded Turbo Audio Download (8x Concurrency)"
                              className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] px-3 py-1.5 bg-gradient-to-r from-amber-600 to-[#EF4444] hover:from-amber-500 hover:to-[#DC2626] text-xs font-bold text-white rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 shadow-md shadow-red-500/20 cursor-pointer"
                            >
                              <Zap className="w-3.5 h-3.5 text-amber-200" aria-hidden="true" />
                              <span>Turbo</span>
                            </button>
                          )}
                          <a
                            href={href}
                            download={!isAudioMirror}
                            target={isAudioMirror ? '_blank' : undefined}
                            rel={isAudioMirror ? 'noopener noreferrer' : undefined}
                            onClick={() => onDownloadStart(`${option.label}`)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-1.5 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Download {option.container.toUpperCase()}{isAudioMirror ? ' (Fast Mirror)' : ''}</span>
                            {isAudioMirror && <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />}
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Tab Panel: Subtitles (SRT / VTT) */}
        {activeTab === 'subtitles' && (
          <div className="border border-[#1E2636] rounded-lg overflow-hidden divide-y divide-[#1E2636]">
            <div className="p-4 sm:p-5 bg-[#0E1420] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <p className="font-display text-sm font-semibold text-white">
                  Closed Captions &amp; Subtitles
                </p>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  {video.captionTracks?.length
                    ? `${video.captionTracks.length} official YouTube ${video.captionTracks.length === 1 ? 'track' : 'tracks'} detected · falls back automatically to audio transcription when needed.`
                    : 'No official YouTube caption track listed · extracts timestamped subtitles directly from the video audio stream.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <label className="sr-only" htmlFor="subtitle-language-select">
                  Subtitle language
                </label>
                <select
                  id="subtitle-language-select"
                  aria-label="Subtitle language"
                  value={selectedLang}
                  onChange={(e) => setSelectedLang(e.target.value)}
                  className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 bg-[#0B0F17] border border-[#263147] rounded-lg text-xs font-medium text-white focus:outline-none focus:border-[#EF4444]"
                >
                  {languageOptions.map((track) => (
                    <option
                      key={`${track.languageCode}-${track.isAutoGenerated ? 'asr' : 'cc'}`}
                      value={track.languageCode}
                    >
                      {track.label} ({track.languageCode})
                      {track.isAutoGenerated ? ' · Auto' : ''}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={clipInvalid || subtitleStatus === 'loading'}
                  onClick={() => void handleSubtitleAction('srt')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-1.5 bg-[#DC2626] hover:bg-[#EF4444] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  {subtitleStatus === 'loading' && subtitleAction === 'srt' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {subtitleStatus === 'loading' && subtitleAction === 'srt'
                      ? 'Extracting...'
                      : 'Download .SRT'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={clipInvalid || subtitleStatus === 'loading'}
                  onClick={() => void handleSubtitleAction('vtt')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  {subtitleStatus === 'loading' && subtitleAction === 'vtt' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                  )}
                  <span>
                    {subtitleStatus === 'loading' && subtitleAction === 'vtt'
                      ? 'Extracting...'
                      : 'Download .VTT'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={clipInvalid || subtitleStatus === 'loading'}
                  onClick={() => void handleSubtitleAction('preview')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  {subtitleStatus === 'loading' && subtitleAction === 'preview' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EF4444]" aria-hidden="true" />
                  ) : (
                    <Captions className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                  )}
                  <span>
                    {subtitleStatus === 'loading' && subtitleAction === 'preview'
                      ? 'Extracting...'
                      : hasLoadedSubtitlesForCurrentKey
                        ? 'Loaded'
                        : 'Preview Text'}
                  </span>
                </button>
              </div>
            </div>

            {subtitleStatus === 'error' && subtitleError && (
              <div
                role="alert"
                className="px-4 py-3 bg-[#0B0F17] flex items-start gap-2.5 text-xs text-[#FCA5A5]"
              >
                <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{subtitleError}</span>
              </div>
            )}

            {hasLoadedSubtitlesForCurrentKey && subtitleCues && (
              <div className="bg-[#0B0F17] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[#94A3B8] tabular-nums">
                    <span>{subtitleCues.length} cues</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {subtitleSource === 'youtube-captions'
                        ? 'Official YouTube timedtext'
                        : 'Audio speech transcription'}
                    </span>
                  </p>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => triggerTxtTranscriptDownload(subtitleCues, selectedLang)}
                      className="inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-medium text-[#CBD5E1] hover:text-white rounded-md cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                      <span>Download .TXT</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyTranscript()}
                      className="inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-medium text-[#CBD5E1] hover:text-white rounded-md cursor-pointer"
                    >
                      {copiedTranscript ? (
                        <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                      )}
                      <span>{copiedTranscript ? 'Copied' : 'Copy Transcript'}</span>
                    </button>
                  </div>
                </div>

                <div className="max-h-60 overflow-y-auto divide-y divide-[#1E2636] border border-[#1E2636] rounded-md">
                  {subtitleCues.map((cue, index) => (
                    <div
                      key={`${index}-${cue.startSec}`}
                      className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-baseline gap-1.5 sm:gap-4 text-xs bg-[#0E1420]"
                    >
                      <span className="font-mono text-[#94A3B8] tabular-nums shrink-0">
                        {formatSubtitleTimestamp(cue.startSec, '.').slice(0, 8)}
                      </span>
                      <span className="text-[#E2E8F0] leading-relaxed">{cue.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Dedicated Multilingual Subtitle Downloads Section */}
            <div className="p-4 sm:p-5 bg-[#0B0F17] space-y-3">
              <div className="space-y-1">
                <p className="font-display text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Multilingual Subtitle Languages ({languageOptions.length})
                </p>
                <p className="text-xs text-[#64748B]">
                  Download timestamped .SRT and .VTT caption files instantly for any supported language.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {languageOptions.map((track) => {
                  const trackMode = track.isAutoGenerated ? 'auto' : 'any';
                  const srtUrl = buildApiSubtitleUrl(
                    video.videoId,
                    'srt',
                    track.languageCode,
                    activeClipStart ?? undefined,
                    activeClipEnd ?? undefined,
                    trackMode
                  );
                  const vttUrl = buildApiSubtitleUrl(
                    video.videoId,
                    'vtt',
                    track.languageCode,
                    activeClipStart ?? undefined,
                    activeClipEnd ?? undefined,
                    trackMode
                  );

                  return (
                    <div
                      key={`${track.languageCode}-${track.isAutoGenerated ? 'asr' : 'cc'}`}
                      className="flex items-center justify-between gap-3 p-3 bg-[#0E1420] border border-[#1E2636] rounded-lg hover:border-[#2A364F] transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-white truncate">
                            {track.label}
                          </span>
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#161E2E] border border-[#263147] text-[#CBD5E1]">
                            {track.languageCode}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#94A3B8]">
                          {track.isAutoGenerated ? 'Auto-generated track' : 'Official caption track'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={srtUrl}
                          download={`${video.videoId}-${track.languageCode}.srt`}
                          onClick={() => onDownloadStart(`${track.label} SRT Subtitles`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#161E2E] hover:bg-[#DC2626] border border-[#263147] hover:border-[#DC2626] text-[11px] font-semibold text-white rounded-md transition-colors duration-150"
                        >
                          <Download className="w-3 h-3" aria-hidden="true" />
                          <span>SRT</span>
                        </a>

                        <a
                          href={vttUrl}
                          download={`${video.videoId}-${track.languageCode}.vtt`}
                          onClick={() => onDownloadStart(`${track.label} VTT Subtitles`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[11px] font-semibold text-[#CBD5E1] hover:text-white rounded-md transition-colors duration-150"
                        >
                          <Download className="w-3 h-3 text-[#94A3B8]" aria-hidden="true" />
                          <span>VTT</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab Panel: Thumbnails */}
        {activeTab === 'thumbnails' && (
          <div className="space-y-4">
            <div className="p-4 bg-[#0E1420] border border-[#1E2636] rounded-lg">
              <p className="font-display text-xs font-semibold text-white uppercase tracking-wider">
                Dedicated Thumbnail &amp; Artwork Downloader
              </p>
              <p className="text-xs text-[#94A3B8]">
                Preview and save highest-resolution YouTube cover artwork in both standard JPG and lightweight WebP formats.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {thumbnailList.map((thumb) => (
                <div
                  key={thumb.quality}
                  className="bg-[#0E1420] border border-[#1E2636] rounded-lg overflow-hidden flex flex-col justify-between p-4 space-y-3"
                >
                  <div className="relative aspect-video rounded bg-[#0B0F17] overflow-hidden border border-[#232D3F]">
                    <img
                      src={thumb.downloadUrl}
                      alt={thumb.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/80 font-mono text-[10px] font-semibold text-white">
                      {thumb.dimensions}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <p className="font-display text-sm font-semibold text-white">{thumb.label}</p>
                    <p className="text-xs text-[#94A3B8]">Quality tier: <code className="text-[#CBD5E1]">{thumb.quality}</code></p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#1E2636]">
                    <button
                      type="button"
                      onClick={() => downloadThumbnailAsFormat(thumb.downloadUrl, thumb.quality, 'jpg')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#DC2626] border border-[#263147] hover:border-[#DC2626] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer"
                    >
                      <ImageDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save JPG</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => downloadThumbnailAsFormat(thumb.downloadUrl, thumb.quality, 'webp')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors cursor-pointer"
                    >
                      <ImageDown className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                      <span>Save WebP</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab Panel: External Mirrors */}
        {activeTab === 'mirrors' && (
          <div className="border border-[#1E2636] rounded-lg overflow-hidden divide-y divide-[#1E2636]">
            <a
              href={video.links.server1Url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-[#0E1420] hover:bg-[#141C2B] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#EF4444]"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#161E2E] border border-[#232D3F] flex items-center justify-center shrink-0">
                  <Zap className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">
                    Fast MP4 Download (Server 1)
                  </p>
                  <p className="text-xs text-[#94A3B8]">
                    External resolution options via ssyoutube.com
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-1.5 bg-[#161E2E] group-hover:bg-[#DC2626] border border-[#263147] group-hover:border-[#DC2626] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-center">
                <span>Open Server 1</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </a>

            <a
              href={video.links.server2Url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-[#0E1420] hover:bg-[#141C2B] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#EF4444]"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#161E2E] border border-[#232D3F] flex items-center justify-center shrink-0">
                  <Music className="w-4 h-4 text-[#CBD5E1]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">
                    MP4 / MP3 Download (Server 2)
                  </p>
                  <p className="text-xs text-[#94A3B8]">
                    External MP4 &amp; MP3 conversion via youtubepp.com
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-1.5 bg-[#161E2E] group-hover:bg-[#DC2626] border border-[#263147] group-hover:border-[#DC2626] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-center">
                <span>Open Server 2</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </a>

            <a
              href={video.links.cobaltUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onCobaltDownload(video.canonicalUrl)}
              className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-[#0E1420] hover:bg-[#141C2B] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#EF4444]"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#161E2E] border border-[#232D3F] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-[#22C55E]" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">
                    Ad-Free Download (Cobalt)
                  </p>
                  <p className="text-xs text-[#94A3B8]">
                    Copies the YouTube link to your clipboard and opens cobalt.tools
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-1.5 bg-[#161E2E] group-hover:bg-[#DC2626] border border-[#263147] group-hover:border-[#DC2626] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-center">
                <span>Copy &amp; Open Cobalt</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </a>
          </div>
        )}

        {/* Tab Panel: AI Summary & Chapters */}
        {activeTab === 'ai-summary' && (
          <div className="border border-[#1E2636] rounded-lg overflow-hidden bg-[#0E1420] p-5 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
                  <span>AI Chapter Breakdown &amp; Bullet-Point Summary</span>
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Generated instantly by Gemini using video metadata and semantic analysis.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {aiSummaryStatus === 'success' && aiSummaryData && (
                  <button
                    type="button"
                    onClick={() => {
                      const summaryText = [
                        `AI Summary for "${video.title}":`,
                        ...aiSummaryData.summary.map((s) => `• ${s}`),
                        '',
                        'Chapters:',
                        ...aiSummaryData.chapters.map((c) => `[${c.timestamp}] ${c.title} — ${c.description}`),
                      ].join('\n');
                      try {
                        if (navigator.clipboard?.writeText) {
                          navigator.clipboard.writeText(summaryText).catch(() => {});
                        }
                      } catch {
                        // ignore permission denial
                      }
                      setAiSummaryCopied(true);
                      setTimeout(() => setAiSummaryCopied(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors cursor-pointer"
                  >
                    {aiSummaryCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                        <span>Copied Summary</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy Summary</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  disabled={aiSummaryStatus === 'loading'}
                  onClick={() => void handleFetchAiSummary(video)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors duration-150 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {aiSummaryStatus === 'loading' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EF4444]" aria-hidden="true" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                  )}
                  <span>{aiSummaryStatus === 'loading' ? 'Generating...' : 'Refresh AI Summary'}</span>
                </button>
              </div>
            </div>

            {aiSummaryStatus === 'loading' && (
              <div className="py-12 flex flex-col items-center justify-center space-y-3">
                <Loader2 className="w-8 h-8 animate-spin text-[#EF4444]" aria-hidden="true" />
                <p className="text-xs text-[#94A3B8]">Synthesizing chapters and key takeaways with Gemini...</p>
              </div>
            )}

            {aiSummaryStatus === 'error' && (
              <div
                role="alert"
                className="p-4 bg-[#111827] border border-[#7F1D1D] rounded-lg flex items-start gap-3 text-xs text-[#FCA5A5]"
              >
                <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{aiSummaryError}</span>
              </div>
            )}

            {aiSummaryStatus === 'success' && aiSummaryData && (
              <div className="space-y-6">
                {/* Bullet-point takeaways */}
                <div className="space-y-3">
                  <h4 className="font-display text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Key Takeaways &amp; Summary
                  </h4>
                  <ul className="space-y-2">
                    {aiSummaryData.summary.map((point, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-xs text-[#E2E8F0] leading-relaxed">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444] shrink-0 mt-1.5" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Chapter breakdown */}
                <div className="space-y-3 pt-4 border-t border-[#1E2636]">
                  <h4 className="font-display text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Chronological Chapter Breakdown ({aiSummaryData.chapters.length} chapters)
                  </h4>
                  <div className="space-y-2">
                    {aiSummaryData.chapters.map((ch, idx) => {
                      const sec = parseChapterTimestampToSeconds(ch.timestamp);
                      const nextCh = aiSummaryData.chapters[idx + 1];
                      const nextSec = nextCh ? parseChapterTimestampToSeconds(nextCh.timestamp) : null;
                      const isActive = sec !== null && playerStartSec === sec;
                      return (
                        <div
                          key={idx}
                          className={`flex flex-col sm:flex-row sm:items-start justify-between gap-3 p-3.5 border rounded-lg transition-colors ${
                            isActive
                              ? 'bg-[#161E2E] border-[#EF4444]/60'
                              : 'bg-[#111827] border-[#232D3F]'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (sec !== null) {
                                  handleJumpToTimestamp(sec, ch.title);
                                }
                              }}
                              disabled={sec === null}
                              aria-label={`Jump preview to ${ch.timestamp} ${ch.title}`}
                              className={`inline-flex items-center gap-1.5 font-mono text-xs font-bold px-2.5 py-1.5 rounded-md shrink-0 tabular-nums transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                                isActive
                                  ? 'bg-[#DC2626] text-white'
                                  : 'text-[#EF4444] bg-[#161E2E] hover:bg-[#DC2626] hover:text-white border border-[#263147] hover:border-[#DC2626]'
                              }`}
                            >
                              <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{ch.timestamp}</span>
                            </button>
                            <div className="space-y-0.5 min-w-0">
                              <p className="text-xs font-semibold text-white">{ch.title}</p>
                              <p className="text-xs text-[#94A3B8] leading-relaxed">{ch.description}</p>
                            </div>
                          </div>

                          {sec !== null && (
                            <div className="flex items-center gap-1.5 shrink-0 self-start">
                              <button
                                type="button"
                                onClick={() => handleClipChapter(sec, nextSec)}
                                aria-label={`Clip chapter ${ch.title}`}
                                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-medium text-[#CBD5E1] hover:text-white rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                              >
                                <Scissors className="w-3 h-3 text-[#EF4444]" aria-hidden="true" />
                                <span>Clip</span>
                              </button>
                              <a
                                href={buildYouTubeTimestampUrl(video.videoId, sec)}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${ch.title} at ${ch.timestamp} on YouTube`}
                                className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#94A3B8] hover:text-white rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                              >
                                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              </a>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab Panel: AI Viral Shorts (TikTok/Reels) */}
        {activeTab === 'viral-shorts' && (
          <ViralHighlightsPanel
            video={{
              videoId: video.videoId,
              title: video.title,
              durationSeconds: video.durationSeconds,
              chapters: video.chapters?.map((c) => ({ title: c.title, seconds: c.startSec })),
            }}
            cues={subtitleCues}
            onJumpToTime={(sec, label) => {
              setPlayerStartSec(sec);
              setShowPlayer(true);
              setPlayerJumpNonce((n) => n + 1);
              setActiveJumpLabel(label);
            }}
            onSetClipRange={(startSec, endSec) => {
              setClipStartInput(formatDuration(startSec));
              setClipEndInput(formatDuration(endSec));
              setActiveTab('video');
            }}
            onTurboClipDownload={(startSec, endSec, label) => {
              handleOpenTurboDownload('mp4-1080', label, null, startSec, endSec);
            }}
          />
        )}

        {/* Tab Panel: Target Size Media Compressor */}
        {activeTab === 'compressor' && (
          <MediaCompressorPanel
            durationSeconds={video.durationSeconds}
            videoTitle={video.title}
            onDownloadOptimized={(fmtKey, label) => {
              handleOpenTurboDownload(fmtKey, label);
            }}
          />
        )}
      </div>

      {/* Calibrated Video Classification & Scoring (Decisions API) */}
      {analysisStatus !== 'idle' && (
        <div
          aria-live="polite"
          className="px-5 sm:px-6 py-5 border-t border-[#1E2636] bg-[#0E1420] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-[#E2E8F0]">
              Format Guidance &amp; Content Score
            </h3>
            <span className="text-xs text-[#94A3B8]">
              Calibrated classification &amp; rubric score
            </span>
          </div>

          {analysisStatus === 'loading' && (
            <div className="flex items-center gap-3 py-2 text-xs sm:text-sm text-[#CBD5E1]">
              <Loader2 className="w-4 h-4 animate-spin text-[#EF4444] shrink-0" aria-hidden="true" />
              <span>Evaluating category, format fit, audio suitability, and reference depth...</span>
            </div>
          )}

          {analysisStatus === 'error' && analysisError && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1"
            >
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[#FCA5A5]">
                <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{analysisError}</span>
              </div>

              <button
                type="button"
                onClick={() => onAnalyze(video)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {analysisStatus === 'success' && analysis && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-1">
              <div className="border-t border-[#1E2636] pt-3 space-y-1">
                <p className="text-xs font-medium text-[#94A3B8]">Category</p>
                <p className="text-sm font-semibold text-white">{analysis.category.label}</p>
                <p className="font-mono text-xs text-[#94A3B8] tabular-nums">
                  {Math.round(analysis.category.confidence * 100)}% confidence
                </p>
              </div>

              <div className="border-t border-[#1E2636] pt-3 space-y-1">
                <p className="text-xs font-medium text-[#94A3B8]">Recommended Format</p>
                <p className="text-sm font-semibold text-white">
                  {analysis.recommendedFormat.label}
                </p>
                <p className="font-mono text-xs text-[#94A3B8] tabular-nums">
                  {Math.round(analysis.recommendedFormat.confidence * 100)}% confidence
                </p>
              </div>

              <div className="border-t border-[#1E2636] pt-3 space-y-1">
                <p className="text-xs font-medium text-[#94A3B8]">Listening Mode</p>
                <p className="text-sm font-semibold text-white">
                  {analysis.isAudioFriendly.verdict}
                </p>
                <p className="font-mono text-xs text-[#94A3B8] tabular-nums">
                  P(audio) {Math.round(analysis.isAudioFriendly.probability * 100)}%
                </p>
              </div>

              <div className="border-t border-[#1E2636] pt-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#94A3B8]">Reference Depth</p>
                  <span className="font-mono text-xs font-semibold text-white tabular-nums">
                    {analysis.referenceDepth.score.toFixed(1)} / {analysis.referenceDepth.maxScore}
                  </span>
                </div>
                <svg
                  viewBox="0 0 100 4"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="w-full h-1.5 rounded-sm bg-[#161E2E] block"
                >
                  <rect x="0" y="0" width={depthPercent} height="4" fill="#EF4444" />
                </svg>
                <p className="text-xs text-[#CBD5E1] leading-snug">
                  {analysis.referenceDepth.topLabel}
                  <span className="font-mono text-[#94A3B8] tabular-nums">
                    {' · '}
                    {Math.round(analysis.referenceDepth.confidence * 100)}%
                  </span>
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      <QRCodeModal
        isOpen={isQROpen}
        onClose={() => setIsQROpen(false)}
        title={video.title}
        options={qrOptions}
        initialOptionId={qrInitialOptionId}
        clipBadgeLabel={activeClipBadgeLabel}
      />

      <TurboDownloadModal
        isOpen={turboModal.isOpen}
        onClose={() => setTurboModal((prev) => ({ ...prev, isOpen: false }))}
        downloadUrl={turboModal.downloadUrl}
        filename={turboModal.filename}
        formatLabel={turboModal.formatLabel}
        estimatedSizeBytes={turboModal.estimatedSizeBytes}
        mimeType={turboModal.mimeType}
      />
    </motion.section>
  );
}
