import { isSafeHttpUrl, sanitizeFilename } from './youtube.ts';

export type UniversalMediaCategory =
  | 'video'
  | 'audio'
  | 'image'
  | 'document'
  | 'archive'
  | 'webpage'
  | 'file';

export type UniversalConvertMode = 'original' | 'mp3-320' | 'mp3-192' | 'mp3-128' | 'mp4';

export interface UniversalDownloadOption {
  id: string;
  label: string;
  detail: string;
  category: UniversalMediaCategory;
  extension: string;
  mimeType: string | null;
  sizeBytes: number | null;
  sourceUrl: string;
  downloadUrl: string;
  convertMode: UniversalConvertMode;
}

export interface UniversalLinkInfo {
  inputUrl: string;
  resolvedUrl: string;
  hostname: string;
  platformName: string;
  platformId: string;
  title: string;
  description: string | null;
  author: string | null;
  thumbnailUrl: string | null;
  mediaCategory: UniversalMediaCategory;
  contentType: string | null;
  contentLengthBytes: number | null;
  downloads: UniversalDownloadOption[];
  notice: string | null;
  cobaltFallbackUrl: string;
}

const VALID_CONVERT_MODES = new Set<string>([
  'original',
  'mp3-320',
  'mp3-192',
  'mp3-128',
  'mp4',
]);

export function isUniversalConvertMode(value: string): value is UniversalConvertMode {
  return VALID_CONVERT_MODES.has(value);
}

export function normalizeUserUrl(rawInput: string | undefined | null): string | null {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim().replace(/^["'<]+|["'>]+$/g, '');
  if (!trimmed || /\s/.test(trimmed)) return null;

  // Reject explicit dangerous schemes immediately
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?::\d+)?(?:[/?#].*)?$/.test(trimmed)
      ? `https://${trimmed}`
      : null;

  if (!candidate) return null;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function inferDirectFileTransform(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();

    // Dropbox share links -> direct download
    if (host === 'www.dropbox.com' || host === 'dropbox.com') {
      parsed.searchParams.set('dl', '1');
      return parsed.toString();
    }

    // Google Drive file view links -> direct download
    if (host === 'drive.google.com') {
      const match = /^\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(parsed.pathname);
      if (match) {
        return `https://drive.google.com/uc?export=download&id=${match[1]}`;
      }
    }

    // GitHub blob view -> raw file
    if (host === 'github.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 5 && parts[2] === 'blob') {
        const [owner, repo, , branch, ...rest] = parts;
        return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}`;
      }
    }

    return rawUrl;
  } catch {
    return rawUrl;
  }
}

export function detectLinkPlatform(rawUrl: string): { id: string; name: string } {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
      return { id: 'youtube', name: 'YouTube' };
    }
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      return { id: 'tiktok', name: 'TikTok' };
    }
    if (host === 'instagram.com' || host.endsWith('.instagram.com') || host === 'instagr.am') {
      return { id: 'instagram', name: 'Instagram' };
    }
    if (host === 'x.com' || host === 'twitter.com' || host.endsWith('.twitter.com')) {
      return { id: 'twitter', name: 'X / Twitter' };
    }
    if (host === 'reddit.com' || host.endsWith('.reddit.com') || host === 'redd.it') {
      return { id: 'reddit', name: 'Reddit' };
    }
    if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) {
      return { id: 'vimeo', name: 'Vimeo' };
    }
    if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.watch') {
      return { id: 'facebook', name: 'Facebook' };
    }
    if (host === 'soundcloud.com' || host.endsWith('.soundcloud.com')) {
      return { id: 'soundcloud', name: 'SoundCloud' };
    }
    if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) {
      return { id: 'twitch', name: 'Twitch' };
    }
    if (host === 'dailymotion.com' || host === 'dai.ly') {
      return { id: 'dailymotion', name: 'Dailymotion' };
    }
    if (host === 'pinterest.com' || host.endsWith('.pinterest.com') || host === 'pin.it') {
      return { id: 'pinterest', name: 'Pinterest' };
    }
    if (host === 'drive.google.com') {
      return { id: 'gdrive', name: 'Google Drive' };
    }
    if (host === 'dropbox.com' || host.endsWith('.dropboxusercontent.com')) {
      return { id: 'dropbox', name: 'Dropbox' };
    }
    if (host === 'github.com' || host === 'raw.githubusercontent.com') {
      return { id: 'github', name: 'GitHub' };
    }
    if (host === 'bilibili.com' || host.endsWith('.bilibili.com')) {
      return { id: 'bilibili', name: 'Bilibili' };
    }
    return { id: 'web', name: host };
  } catch {
    return { id: 'web', name: 'Web Link' };
  }
}

const EXT_TO_CATEGORY: Record<string, { category: UniversalMediaCategory; mime: string }> = {
  mp4: { category: 'video', mime: 'video/mp4' },
  webm: { category: 'video', mime: 'video/webm' },
  mov: { category: 'video', mime: 'video/quicktime' },
  m4v: { category: 'video', mime: 'video/x-m4v' },
  mkv: { category: 'video', mime: 'video/x-matroska' },
  ogv: { category: 'video', mime: 'video/ogg' },
  mp3: { category: 'audio', mime: 'audio/mpeg' },
  m4a: { category: 'audio', mime: 'audio/mp4' },
  wav: { category: 'audio', mime: 'audio/wav' },
  ogg: { category: 'audio', mime: 'audio/ogg' },
  opus: { category: 'audio', mime: 'audio/opus' },
  flac: { category: 'audio', mime: 'audio/flac' },
  aac: { category: 'audio', mime: 'audio/aac' },
  jpg: { category: 'image', mime: 'image/jpeg' },
  jpeg: { category: 'image', mime: 'image/jpeg' },
  png: { category: 'image', mime: 'image/png' },
  webp: { category: 'image', mime: 'image/webp' },
  gif: { category: 'image', mime: 'image/gif' },
  svg: { category: 'image', mime: 'image/svg+xml' },
  avif: { category: 'image', mime: 'image/avif' },
  pdf: { category: 'document', mime: 'application/pdf' },
  txt: { category: 'document', mime: 'text/plain' },
  csv: { category: 'document', mime: 'text/csv' },
  json: { category: 'document', mime: 'application/json' },
  xml: { category: 'document', mime: 'application/xml' },
  doc: { category: 'document', mime: 'application/msword' },
  docx: {
    category: 'document',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  zip: { category: 'archive', mime: 'application/zip' },
  gz: { category: 'archive', mime: 'application/gzip' },
  tar: { category: 'archive', mime: 'application/x-tar' },
  '7z': { category: 'archive', mime: 'application/x-7z-compressed' },
  rar: { category: 'archive', mime: 'application/vnd.rar' },
};

const MIME_TO_EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/ogg': 'ogv',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/flac': 'flac',
  'audio/aac': 'aac',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/gzip': 'gz',
  'application/json': 'json',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'text/html': 'html',
};

export function extractUrlExtension(rawUrl: string): string | null {
  try {
    const pathname = new URL(rawUrl).pathname;
    const base = pathname.split('/').pop() ?? '';
    const match = /\.([a-zA-Z0-9]{1,6})$/.exec(base);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

export function classifyContentType(
  rawContentType: string | null | undefined,
  rawUrl: string
): { category: UniversalMediaCategory; extension: string; mimeType: string } {
  const mime = (rawContentType ?? '').split(';')[0].trim().toLowerCase();
  const urlExt = extractUrlExtension(rawUrl);

  if (mime === 'text/html' || mime === 'application/xhtml+xml') {
    return { category: 'webpage', extension: 'html', mimeType: 'text/html' };
  }
  if (mime.startsWith('video/')) {
    return {
      category: 'video',
      extension: MIME_TO_EXT[mime] ?? (urlExt && EXT_TO_CATEGORY[urlExt]?.category === 'video' ? urlExt : 'mp4'),
      mimeType: mime,
    };
  }
  if (mime.startsWith('audio/')) {
    return {
      category: 'audio',
      extension: MIME_TO_EXT[mime] ?? (urlExt && EXT_TO_CATEGORY[urlExt]?.category === 'audio' ? urlExt : 'mp3'),
      mimeType: mime,
    };
  }
  if (mime.startsWith('image/')) {
    return {
      category: 'image',
      extension: MIME_TO_EXT[mime] ?? (urlExt && EXT_TO_CATEGORY[urlExt]?.category === 'image' ? urlExt : 'jpg'),
      mimeType: mime,
    };
  }
  if (mime === 'application/pdf' || mime.startsWith('text/') || mime === 'application/json') {
    return {
      category: 'document',
      extension: MIME_TO_EXT[mime] ?? urlExt ?? 'txt',
      mimeType: mime,
    };
  }
  if (mime.includes('zip') || mime.includes('gzip') || mime.includes('tar') || mime.includes('7z')) {
    return {
      category: 'archive',
      extension: MIME_TO_EXT[mime] ?? urlExt ?? 'zip',
      mimeType: mime,
    };
  }

  if (urlExt && EXT_TO_CATEGORY[urlExt]) {
    const info = EXT_TO_CATEGORY[urlExt];
    return {
      category: info.category,
      extension: urlExt,
      mimeType: mime || info.mime,
    };
  }

  return {
    category: 'file',
    extension: urlExt || 'bin',
    mimeType: mime || 'application/octet-stream',
  };
}

export function extractFilenameFromHeadersOrUrl(
  contentDisposition: string | null | undefined,
  rawUrl: string,
  fallbackExtension: string
): string {
  if (contentDisposition) {
    const utf8Match = /filename\*\s*=\s*UTF-8''([^;\r\n]+)/i.exec(contentDisposition);
    if (utf8Match?.[1]) {
      try {
        const decoded = decodeURIComponent(utf8Match[1].trim());
        if (decoded) return decoded;
      } catch {
        // fall through
      }
    }
    const asciiMatch = /filename\s*=\s*"?([^";\r\n]+)"?/i.exec(contentDisposition);
    if (asciiMatch?.[1]?.trim()) {
      return asciiMatch[1].trim();
    }
  }

  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments.pop();
    if (last) {
      const decoded = decodeURIComponent(last).replace(/\.[a-zA-Z0-9]{1,6}$/, '');
      if (decoded.trim()) {
        return sanitizeFilename(decoded, fallbackExtension);
      }
    }
    return sanitizeFilename(parsed.hostname.replace(/^www\./, ''), fallbackExtension);
  } catch {
    return sanitizeFilename('clipvault-download', fallbackExtension);
  }
}

export function buildUniversalApiDownloadUrl(
  targetUrl: string,
  filename?: string,
  convert: UniversalConvertMode = 'original'
): string {
  const params = new URLSearchParams({ url: targetUrl, convert });
  if (filename?.trim()) {
    params.set('filename', filename.trim().slice(0, 120));
  }
  return `/api/universal-download?${params.toString()}`;
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCharCode(Number(dec)))
    .trim();
}

function resolveCandidateMediaUrl(raw: string | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  const cleaned = decodeHtmlEntities(raw).replace(/\\u002F/gi, '/').replace(/\\\//g, '/').trim();
  if (!cleaned || cleaned.startsWith('data:') || cleaned.startsWith('blob:') || cleaned.startsWith('javascript:')) {
    return null;
  }
  try {
    const resolved = new URL(cleaned, baseUrl).toString();
    return isSafeHttpUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

export interface ExtractedHtmlMedia {
  title: string | null;
  description: string | null;
  author: string | null;
  thumbnailUrl: string | null;
  videos: string[];
  audios: string[];
  images: string[];
}

export function extractMediaAssetsFromHtml(html: string, baseUrl: string): ExtractedHtmlMedia {
  const getMeta = (attrValue: string): string | null => {
    const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      'i'
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      'i'
    );
    const m = re1.exec(html) ?? re2.exec(html);
    return m?.[1] ? decodeHtmlEntities(m[1]) : null;
  };

  const titleTagMatch = /<title[^>]*>([^<]{1,300})<\/title>/i.exec(html);
  const title =
    getMeta('og:title') ||
    getMeta('twitter:title') ||
    (titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : null);

  const description =
    getMeta('og:description') || getMeta('twitter:description') || getMeta('description');
  const author = getMeta('author') || getMeta('og:site_name') || getMeta('twitter:site');

  const rawThumb = getMeta('og:image:secure_url') || getMeta('og:image') || getMeta('twitter:image');
  const thumbnailUrl = resolveCandidateMediaUrl(rawThumb ?? undefined, baseUrl);

  const videoSet = new Set<string>();
  const audioSet = new Set<string>();
  const imageSet = new Set<string>();

  if (thumbnailUrl) imageSet.add(thumbnailUrl);

  // Meta video/audio tags
  for (const key of ['og:video:secure_url', 'og:video:url', 'og:video', 'twitter:player:stream']) {
    const val = resolveCandidateMediaUrl(getMeta(key) ?? undefined, baseUrl);
    if (val) {
      const ext = extractUrlExtension(val);
      if (ext && ['mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(ext)) {
        videoSet.add(val);
      } else if (!val.includes('youtube.com/embed') && !val.includes('/embed/')) {
        videoSet.add(val);
      }
    }
  }

  for (const key of ['og:audio:secure_url', 'og:audio:url', 'og:audio']) {
    const val = resolveCandidateMediaUrl(getMeta(key) ?? undefined, baseUrl);
    if (val) audioSet.add(val);
  }

  // <video src>, <audio src>, <source src>
  const videoTagRe = /<video[^>]+src=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = videoTagRe.exec(html)) !== null && videoSet.size < 8) {
    const u = resolveCandidateMediaUrl(m[1], baseUrl);
    if (u) videoSet.add(u);
  }

  const audioTagRe = /<audio[^>]+src=["']([^"']+)["']/gi;
  while ((m = audioTagRe.exec(html)) !== null && audioSet.size < 8) {
    const u = resolveCandidateMediaUrl(m[1], baseUrl);
    if (u) audioSet.add(u);
  }

  const sourceTagRe = /<source[^>]+src=["']([^"']+)["'][^>]*>/gi;
  while ((m = sourceTagRe.exec(html)) !== null && videoSet.size + audioSet.size < 12) {
    const full = m[0].toLowerCase();
    const u = resolveCandidateMediaUrl(m[1], baseUrl);
    if (!u) continue;
    const ext = extractUrlExtension(u);
    if (full.includes('audio/') || (ext && ['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac', 'aac'].includes(ext))) {
      audioSet.add(u);
    } else {
      videoSet.add(u);
    }
  }

  // JSON-LD contentUrl
  const contentUrlRe = /"contentUrl"\s*:\s*"(https?:[^"]+)"/gi;
  while ((m = contentUrlRe.exec(html)) !== null && videoSet.size + audioSet.size < 12) {
    const u = resolveCandidateMediaUrl(m[1], baseUrl);
    if (!u) continue;
    const ext = extractUrlExtension(u);
    if (ext && ['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac'].includes(ext)) {
      audioSet.add(u);
    } else if (ext && ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
      imageSet.add(u);
    } else {
      videoSet.add(u);
    }
  }

  // Direct MP4 / MP3 / M4A / WebM URLs inside page scripts (common on social & blog players)
  const embeddedMediaRe = /https?:\\?\/\\?\/[^\s"'<>\\]+?\.(?:mp4|webm|m4a|mp3|wav)(?:\?[^\s"'<>\\]{0,300})?/gi;
  while ((m = embeddedMediaRe.exec(html)) !== null && videoSet.size + audioSet.size < 10) {
    const u = resolveCandidateMediaUrl(m[0], baseUrl);
    if (!u) continue;
    const ext = extractUrlExtension(u);
    if (ext && ['mp3', 'm4a', 'wav'].includes(ext)) {
      audioSet.add(u);
    } else {
      videoSet.add(u);
    }
  }

  return {
    title,
    description,
    author,
    thumbnailUrl,
    videos: Array.from(videoSet).slice(0, 6),
    audios: Array.from(audioSet).slice(0, 6),
    images: Array.from(imageSet).slice(0, 4),
  };
}
