export const YOUTUBE_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
export const YOUTUBE_PLAYLIST_ID_REGEX = /^[A-Za-z0-9_-]{10,64}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

export type YouTubeUrlType = 'watch' | 'shortlink' | 'shorts' | 'embed' | 'live';

export interface ParsedYouTubeUrl {
  videoId: string;
  canonicalUrl: string;
  sourceType: YouTubeUrlType;
}

export interface ParsedYouTubePlaylistUrl {
  playlistId: string;
  canonicalUrl: string;
  isDedicatedPlaylistPath: boolean;
}

export function isSafeHttpUrl(rawUrl: string | undefined | null): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return false;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildCanonicalYouTubeUrl(videoId: string): string {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    throw new Error('Invalid YouTube video ID');
  }
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function buildCanonicalPlaylistUrl(playlistId: string): string {
  if (!YOUTUBE_PLAYLIST_ID_REGEX.test(playlistId)) {
    throw new Error('Invalid YouTube playlist ID');
  }
  return `https://www.youtube.com/playlist?list=${playlistId}`;
}

export function parseYouTubePlaylistUrl(rawInput: string): ParsedYouTubePlaylistUrl | null {
  if (!rawInput || typeof rawInput !== 'string') {
    return null;
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return null;
  }

  const normalizedInput = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(trimmed)
      ? `https://${trimmed}`
      : null;

  if (!normalizedInput) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalizedInput);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(hostname)) {
    return null;
  }

  const listParam = parsed.searchParams.get('list')?.trim() ?? '';
  if (!YOUTUBE_PLAYLIST_ID_REGEX.test(listParam)) {
    return null;
  }

  const pathSegments = parsed.pathname.split('/').filter(Boolean);
  const firstSegment = pathSegments[0]?.toLowerCase() ?? '';

  return {
    playlistId: listParam,
    canonicalUrl: buildCanonicalPlaylistUrl(listParam),
    isDedicatedPlaylistPath: firstSegment === 'playlist',
  };
}

export function extractYouTubePlaylistId(rawInput: string): string | null {
  return parseYouTubePlaylistUrl(rawInput)?.playlistId ?? null;
}

export function parseYouTubeUrl(rawInput: string): ParsedYouTubeUrl | null {
  if (!rawInput || typeof rawInput !== 'string') {
    return null;
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return null;
  }

  const normalizedInput = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(trimmed)
      ? `https://${trimmed}`
      : null;

  if (!normalizedInput) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalizedInput);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(hostname)) {
    return null;
  }

  const pathSegments = parsed.pathname.split('/').filter(Boolean);

  if (hostname === 'youtu.be' || hostname === 'www.youtu.be') {
    const candidate = pathSegments[0] ?? '';
    if (YOUTUBE_VIDEO_ID_REGEX.test(candidate)) {
      return {
        videoId: candidate,
        canonicalUrl: buildCanonicalYouTubeUrl(candidate),
        sourceType: 'shortlink',
      };
    }
    return null;
  }

  const firstSegment = pathSegments[0]?.toLowerCase() ?? '';
  const secondSegment = pathSegments[1] ?? '';

  if (firstSegment === 'watch' || pathSegments.length === 0) {
    const vParam = parsed.searchParams.get('v') ?? '';
    if (YOUTUBE_VIDEO_ID_REGEX.test(vParam)) {
      return {
        videoId: vParam,
        canonicalUrl: buildCanonicalYouTubeUrl(vParam),
        sourceType: 'watch',
      };
    }
    return null;
  }

  if (firstSegment === 'shorts' && YOUTUBE_VIDEO_ID_REGEX.test(secondSegment)) {
    return {
      videoId: secondSegment,
      canonicalUrl: buildCanonicalYouTubeUrl(secondSegment),
      sourceType: 'shorts',
    };
  }

  if ((firstSegment === 'embed' || firstSegment === 'v') && YOUTUBE_VIDEO_ID_REGEX.test(secondSegment)) {
    return {
      videoId: secondSegment,
      canonicalUrl: buildCanonicalYouTubeUrl(secondSegment),
      sourceType: 'embed',
    };
  }

  if (firstSegment === 'live' && YOUTUBE_VIDEO_ID_REGEX.test(secondSegment)) {
    return {
      videoId: secondSegment,
      canonicalUrl: buildCanonicalYouTubeUrl(secondSegment),
      sourceType: 'live',
    };
  }

  return null;
}

export function extractYouTubeVideoId(rawInput: string): string | null {
  return parseYouTubeUrl(rawInput)?.videoId ?? null;
}

export function formatDuration(value: number | string | undefined | null): string {
  if (value === undefined || value === null || value === '') {
    return '—';
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return '—';
    }
    if (/^\d{1,2}(:\d{2}){1,2}$/.test(trimmed)) {
      return trimmed;
    }
    const isoMatch = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(trimmed);
    if (isoMatch) {
      const hours = Number(isoMatch[1] ?? 0);
      const minutes = Number(isoMatch[2] ?? 0);
      const seconds = Number(isoMatch[3] ?? 0);
      return formatSeconds(hours * 3600 + minutes * 60 + seconds);
    }
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric) && numeric >= 0) {
      return formatSeconds(numeric);
    }
    return trimmed;
  }

  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return formatSeconds(value);
  }

  return '—';
}

function formatSeconds(totalSecondsInput: number): string {
  const totalSeconds = Math.floor(totalSecondsInput);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const paddedSec = String(seconds).padStart(2, '0');
  if (hours > 0) {
    const paddedMin = String(minutes).padStart(2, '0');
    return `${hours}:${paddedMin}:${paddedSec}`;
  }
  return `${minutes}:${paddedSec}`;
}

export function formatFileSize(bytesOrLabel: number | string | undefined | null): string {
  if (bytesOrLabel === undefined || bytesOrLabel === null || bytesOrLabel === '') {
    return '—';
  }

  if (typeof bytesOrLabel === 'string') {
    const trimmed = bytesOrLabel.trim();
    if (!trimmed) {
      return '—';
    }
    if (/^\d+(\.\d+)?\s*(B|KB|MB|GB)$/i.test(trimmed)) {
      return trimmed.toUpperCase();
    }
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      return '—';
    }
    return formatByteCount(numeric);
  }

  if (typeof bytesOrLabel === 'number' && Number.isFinite(bytesOrLabel) && bytesOrLabel > 0) {
    return formatByteCount(bytesOrLabel);
  }

  return '—';
}

function formatByteCount(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function sanitizeFilename(title: string, extension: string): string {
  const cleanedTitle = title
    .replace(/[/\\?%*:|"<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const base = cleanedTitle || 'youtube-media';
  const cleanExt = extension.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'mp4';
  return `${base}.${cleanExt}`;
}
