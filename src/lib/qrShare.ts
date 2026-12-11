import { type VideoPreviewData } from './downloader.ts';
import {
  buildApiDownloadUrl,
  buildApiThumbnailUrl,
  type AudioFormatOption,
  type EnrichedVideoInfo,
  type VideoFormatOption,
} from './mediaExtractor.ts';
import { buildApiSubtitleUrl } from './subtitles.ts';
import {
  buildCanonicalYouTubeUrl,
  isSafeHttpUrl,
  sanitizeFilename,
  YOUTUBE_VIDEO_ID_REGEX,
} from './youtube.ts';

export type QrShareCategory = 'video' | 'audio' | 'subtitles' | 'thumbnail' | 'watch';

export interface QrShareOption {
  id: string;
  category: QrShareCategory;
  label: string;
  shortLabel: string;
  detail: string;
  url: string;
  filenameSlug: string;
}

export interface BuildQrTargetsInput {
  video: Pick<VideoPreviewData, 'videoId' | 'title' | 'canonicalUrl' | 'links'> &
    Partial<Pick<EnrichedVideoInfo, 'directStreamsAvailable' | 'videoFormats' | 'audioFormats'>>;
  origin?: string;
  clipStartSec?: number | null;
  clipEndSec?: number | null;
  subtitleLang?: string;
}

export function sanitizeQrShareUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  return isSafeHttpUrl(trimmed) ? trimmed : null;
}

function normalizeOrigin(origin: string | undefined): string {
  if (!origin || typeof origin !== 'string') return '';
  const trimmed = origin.trim().replace(/\/+$/, '');
  return isSafeHttpUrl(trimmed) ? trimmed : '';
}

function toAbsoluteUrl(origin: string, pathOrUrl: string): string {
  if (pathOrUrl.startsWith('/') && origin) {
    return `${origin}${pathOrUrl}`;
  }
  return pathOrUrl;
}

export function buildMobileQrTargets({
  video,
  origin,
  clipStartSec = null,
  clipEndSec = null,
  subtitleLang = 'en',
}: BuildQrTargetsInput): QrShareOption[] {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(video.videoId)) {
    return [];
  }

  const safeOrigin = normalizeOrigin(origin);
  const cleanLang = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})?$/.test(subtitleLang.trim())
    ? subtitleLang.trim()
    : 'en';

  const hasDirectStreams = video.directStreamsAvailable !== false;
  const options: QrShareOption[] = [];

  // 1. Video MP4 download targets
  const videoFormats: VideoFormatOption[] =
    Array.isArray(video.videoFormats) && video.videoFormats.length > 0
      ? video.videoFormats
      : [
          {
            formatKey: 'mp4-720',
            qualityLabel: '720p HD',
            resolution: '1280×720',
            codecLabel: 'MP4 · H.264',
            fps: 30,
            sizeBytes: null,
            sizeLabel: 'HD MP4',
            container: 'mp4',
            mode: 'direct',
          },
          {
            formatKey: 'mp4-1080',
            qualityLabel: '1080p Full HD',
            resolution: '1920×1080',
            codecLabel: 'MP4 · H.264',
            fps: 30,
            sizeBytes: null,
            sizeLabel: 'Full HD MP4',
            container: 'mp4',
            mode: 'muxed',
          },
          {
            formatKey: 'mp4-360',
            qualityLabel: '360p',
            resolution: '640×360',
            codecLabel: 'MP4 · H.264',
            fps: 30,
            sizeBytes: null,
            sizeLabel: 'Fast MP4',
            container: 'mp4',
            mode: 'direct',
          },
        ];

  for (const fmt of videoFormats) {
    const isMirror = fmt.mode === 'mirror' || !hasDirectStreams;
    const rawTarget = isMirror
      ? video.links.server1Url
      : toAbsoluteUrl(
          safeOrigin,
          buildApiDownloadUrl(video.videoId, fmt.formatKey, clipStartSec, clipEndSec)
        );
    const safeUrl = sanitizeQrShareUrl(rawTarget);
    if (!safeUrl) continue;

    options.push({
      id: `video:${fmt.formatKey}`,
      category: 'video',
      label: `MP4 ${fmt.qualityLabel}${isMirror ? ' (Mirror)' : ''}`,
      shortLabel: fmt.qualityLabel,
      detail: [fmt.resolution, fmt.codecLabel, fmt.sizeLabel].filter(Boolean).join(' · '),
      url: safeUrl,
      filenameSlug: fmt.formatKey,
    });
  }

  // 2. Audio download targets
  const audioFormats: AudioFormatOption[] =
    Array.isArray(video.audioFormats) && video.audioFormats.length > 0
      ? video.audioFormats
      : [
          {
            formatKey: 'mp3-320',
            label: 'MP3 320 kbps',
            bitrateLabel: '320 kbps',
            codecLabel: 'MP3',
            sizeBytes: null,
            sizeLabel: 'Ultra Quality',
            container: 'mp3',
            mode: 'transcoded',
          },
          {
            formatKey: 'mp3-192',
            label: 'MP3 192 kbps',
            bitrateLabel: '192 kbps',
            codecLabel: 'MP3',
            sizeBytes: null,
            sizeLabel: 'High Quality',
            container: 'mp3',
            mode: 'transcoded',
          },
          {
            formatKey: 'm4a-128',
            label: 'M4A 128 kbps',
            bitrateLabel: '128 kbps',
            codecLabel: 'AAC',
            sizeBytes: null,
            sizeLabel: 'Native Audio',
            container: 'm4a',
            mode: 'direct',
          },
        ];

  for (const fmt of audioFormats) {
    const isMirror = fmt.mode === 'mirror' || !hasDirectStreams;
    const rawTarget = isMirror
      ? video.links.server2Url
      : toAbsoluteUrl(
          safeOrigin,
          buildApiDownloadUrl(video.videoId, fmt.formatKey, clipStartSec, clipEndSec)
        );
    const safeUrl = sanitizeQrShareUrl(rawTarget);
    if (!safeUrl) continue;

    options.push({
      id: `audio:${fmt.formatKey}`,
      category: 'audio',
      label: `${fmt.label}${isMirror ? ' (Mirror)' : ''}`,
      shortLabel: fmt.label,
      detail: [fmt.bitrateLabel, fmt.codecLabel, fmt.sizeLabel].filter(Boolean).join(' · '),
      url: safeUrl,
      filenameSlug: fmt.formatKey,
    });
  }

  // 3. Subtitle targets (SRT & WebVTT)
  for (const subFmt of ['srt', 'vtt'] as const) {
    const subUrl = toAbsoluteUrl(
      safeOrigin,
      buildApiSubtitleUrl(
        video.videoId,
        subFmt,
        cleanLang,
        clipStartSec ?? undefined,
        clipEndSec ?? undefined
      )
    );
    const safeUrl = sanitizeQrShareUrl(subUrl);
    if (!safeUrl) continue;
    options.push({
      id: `subtitles:${subFmt}`,
      category: 'subtitles',
      label: `${subFmt.toUpperCase()} Subtitles (${cleanLang.toUpperCase()})`,
      shortLabel: `.${subFmt.toUpperCase()} (${cleanLang.toUpperCase()})`,
      detail: subFmt === 'srt' ? 'SubRip captions for mobile players' : 'WebVTT captions',
      url: safeUrl,
      filenameSlug: `subtitles-${cleanLang}-${subFmt}`,
    });
  }

  // 4. Thumbnail targets
  const thumbDefs: Array<{ key: 'maxres' | 'sd' | 'hq'; label: string; detail: string }> = [
    { key: 'maxres', label: 'HD Thumbnail (MaxRes)', detail: '1280 × 720 · JPG' },
    { key: 'sd', label: 'SD Thumbnail', detail: '640 × 480 · JPG' },
    { key: 'hq', label: 'HQ Thumbnail', detail: '480 × 360 · JPG' },
  ];
  for (const thumb of thumbDefs) {
    const thumbUrl = toAbsoluteUrl(safeOrigin, buildApiThumbnailUrl(video.videoId, thumb.key));
    const safeUrl = sanitizeQrShareUrl(thumbUrl);
    if (!safeUrl) continue;
    options.push({
      id: `thumbnail:${thumb.key}`,
      category: 'thumbnail',
      label: thumb.label,
      shortLabel: thumb.key.toUpperCase(),
      detail: thumb.detail,
      url: safeUrl,
      filenameSlug: `thumbnail-${thumb.key}`,
    });
  }

  // 5. Watch & external mirror targets
  const canonical = sanitizeQrShareUrl(buildCanonicalYouTubeUrl(video.videoId));
  if (canonical) {
    options.push({
      id: 'watch:youtube',
      category: 'watch',
      label: 'YouTube Watch Link',
      shortLabel: 'YouTube Watch',
      detail: 'Opens directly in YouTube app or mobile browser',
      url: canonical,
      filenameSlug: 'youtube-watch',
    });
  }
  const server1 = sanitizeQrShareUrl(video.links.server1Url);
  if (server1) {
    options.push({
      id: 'watch:mirror-video',
      category: 'watch',
      label: 'Fast Mirror (Video)',
      shortLabel: 'Video Mirror',
      detail: 'External mobile-friendly MP4 download mirror',
      url: server1,
      filenameSlug: 'mirror-video',
    });
  }
  const server2 = sanitizeQrShareUrl(video.links.server2Url);
  if (server2) {
    options.push({
      id: 'watch:mirror-audio',
      category: 'watch',
      label: 'Fast Mirror (Audio)',
      shortLabel: 'Audio Mirror',
      detail: 'External mobile-friendly MP3 download mirror',
      url: server2,
      filenameSlug: 'mirror-audio',
    });
  }

  return options;
}

export function buildQrDownloadFilename(
  videoTitle: string,
  filenameSlug: string,
  extension: 'png' | 'svg'
): string {
  const cleanSlug = filenameSlug.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 36) || 'link';
  return sanitizeFilename(`${videoTitle}-${cleanSlug}-qr`, extension);
}

export function getLocalhostScanNotice(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1') {
      return 'This link points to localhost on your computer. To scan from another phone, switch to Watch / Mirror or open ClipVault from its public app URL.';
    }
    return null;
  } catch {
    return null;
  }
}
