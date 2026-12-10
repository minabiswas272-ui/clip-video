import { buildDownloadTargets, type VideoPreviewData } from './downloader';
import {
  buildCanonicalPlaylistUrl,
  buildCanonicalYouTubeUrl,
  isSafeHttpUrl,
  type ParsedYouTubePlaylistUrl,
  type ParsedYouTubeUrl,
  parseYouTubePlaylistUrl,
  parseYouTubeUrl,
  YOUTUBE_PLAYLIST_ID_REGEX,
  YOUTUBE_VIDEO_ID_REGEX,
} from './youtube';

export const MAX_BATCH_VIDEOS = 50;

export interface BatchParseResult {
  videos: ParsedYouTubeUrl[];
  playlists: ParsedYouTubePlaylistUrl[];
  duplicateVideoCount: number;
  invalidTokens: string[];
  truncatedCount: number;
}

export interface PlaylistFeedResult {
  playlistId: string;
  canonicalUrl: string;
  title: string;
  channelName: string;
  items: VideoPreviewData[];
}

export function parseBatchYouTubeInput(
  rawText: string,
  maxItems = MAX_BATCH_VIDEOS
): BatchParseResult {
  if (!rawText || typeof rawText !== 'string') {
    return {
      videos: [],
      playlists: [],
      duplicateVideoCount: 0,
      invalidTokens: [],
      truncatedCount: 0,
    };
  }

  const tokens = rawText
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const seenVideos = new Set<string>();
  const seenPlaylists = new Set<string>();
  const videos: ParsedYouTubeUrl[] = [];
  const playlists: ParsedYouTubePlaylistUrl[] = [];
  const invalidTokens: string[] = [];
  let duplicateVideoCount = 0;
  let truncatedCount = 0;

  for (const token of tokens) {
    const playlistMatch = parseYouTubePlaylistUrl(token);
    const videoMatch = parseYouTubeUrl(token);

    if (playlistMatch && (playlistMatch.isDedicatedPlaylistPath || !videoMatch)) {
      if (!seenPlaylists.has(playlistMatch.playlistId)) {
        seenPlaylists.add(playlistMatch.playlistId);
        playlists.push(playlistMatch);
      }
      continue;
    }

    if (videoMatch) {
      if (seenVideos.has(videoMatch.videoId)) {
        duplicateVideoCount += 1;
        continue;
      }
      if (videos.length >= maxItems) {
        truncatedCount += 1;
        continue;
      }
      seenVideos.add(videoMatch.videoId);
      videos.push(videoMatch);
      continue;
    }

    if (playlistMatch) {
      if (!seenPlaylists.has(playlistMatch.playlistId)) {
        seenPlaylists.add(playlistMatch.playlistId);
        playlists.push(playlistMatch);
      }
      continue;
    }

    invalidTokens.push(token);
  }

  return {
    videos,
    playlists,
    duplicateVideoCount,
    invalidTokens,
    truncatedCount,
  };
}

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

function extractTagContent(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = regex.exec(block);
  return match ? decodeXmlEntities(match[1].trim()) : '';
}

export function parseYouTubePlaylistAtomXml(
  xml: string,
  playlistId: string,
  maxItems = MAX_BATCH_VIDEOS
): PlaylistFeedResult {
  if (!YOUTUBE_PLAYLIST_ID_REGEX.test(playlistId)) {
    throw new Error('Invalid playlist ID.');
  }

  const entrySplitIndex = xml.search(/<entry[\s>]/i);
  const feedHeader = entrySplitIndex >= 0 ? xml.slice(0, entrySplitIndex) : xml;

  const playlistTitle =
    extractTagContent(feedHeader, 'title') || `YouTube Playlist (${playlistId})`;
  const feedAuthorBlock = /<author>[\s\S]*?<\/author>/i.exec(feedHeader)?.[0] ?? '';
  const channelName = extractTagContent(feedAuthorBlock, 'name') || 'YouTube Channel';

  const items: VideoPreviewData[] = [];
  const seen = new Set<string>();
  const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;

  for (const match of xml.matchAll(entryRegex)) {
    if (items.length >= maxItems) {
      break;
    }

    const entry = match[1];
    const videoId = extractTagContent(entry, 'yt:videoId').trim();
    if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId) || seen.has(videoId)) {
      continue;
    }

    seen.add(videoId);
    const title = extractTagContent(entry, 'title') || 'Untitled YouTube Video';
    const authorBlock = /<author>[\s\S]*?<\/author>/i.exec(entry)?.[0] ?? '';
    const authorName = extractTagContent(authorBlock, 'name') || channelName;
    const rawAuthorUrl = extractTagContent(authorBlock, 'uri');

    items.push({
      videoId,
      canonicalUrl: buildCanonicalYouTubeUrl(videoId),
      title,
      channelName: authorName,
      channelUrl: isSafeHttpUrl(rawAuthorUrl) ? rawAuthorUrl : null,
      links: buildDownloadTargets(videoId),
    });
  }

  return {
    playlistId,
    canonicalUrl: buildCanonicalPlaylistUrl(playlistId),
    title: playlistTitle,
    channelName,
    items,
  };
}

export function extractPlaylistFromHtml(
  html: string,
  playlistId: string,
  maxItems = MAX_BATCH_VIDEOS
): PlaylistFeedResult {
  if (!YOUTUBE_PLAYLIST_ID_REGEX.test(playlistId)) {
    throw new Error('Invalid playlist ID.');
  }

  const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
  const rawPageTitle = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : '';
  const playlistTitle = rawPageTitle
    .replace(/\s*-\s*YouTube$/i, '')
    .trim() || `YouTube Playlist (${playlistId})`;

  const items: VideoPreviewData[] = [];
  const seen = new Set<string>();

  const rendererRegex =
    /"playlistVideoRenderer"\s*:\s*\{[^}]*?"videoId"\s*:\s*"([A-Za-z0-9_-]{11})"[\s\S]{0,1200}?"title"\s*:\s*\{\s*"runs"\s*:\s*\[\s*\{\s*"text"\s*:\s*"((?:\\.|[^"\\])*)"/g;

  for (const match of html.matchAll(rendererRegex)) {
    if (items.length >= maxItems) {
      break;
    }
    const videoId = match[1];
    if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId) || seen.has(videoId)) {
      continue;
    }
    seen.add(videoId);

    let decodedTitle = 'Untitled YouTube Video';
    try {
      decodedTitle = JSON.parse(`"${match[2]}"`) as string;
    } catch {
      decodedTitle = match[2];
    }

    items.push({
      videoId,
      canonicalUrl: buildCanonicalYouTubeUrl(videoId),
      title: decodedTitle.trim() || 'Untitled YouTube Video',
      channelName: 'Playlist Video',
      channelUrl: null,
      links: buildDownloadTargets(videoId),
    });
  }

  return {
    playlistId,
    canonicalUrl: buildCanonicalPlaylistUrl(playlistId),
    title: playlistTitle,
    channelName: 'YouTube Playlist',
    items,
  };
}

export function buildLinksExportText(
  items: VideoPreviewData[],
  format: 'youtube' | 'server1' | 'server2'
): string {
  return items
    .map((item) => {
      if (format === 'server1') return item.links.server1Url;
      if (format === 'server2') return item.links.server2Url;
      return item.canonicalUrl;
    })
    .join('\n');
}

export function shouldAutoSwitchToBatch(rawInput: string): boolean {
  if (!rawInput || typeof rawInput !== 'string') {
    return false;
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return false;
  }
  if (/[\r\n]/.test(trimmed)) {
    return true;
  }
  const parsedPlaylist = parseYouTubePlaylistUrl(trimmed);
  if (parsedPlaylist?.isDedicatedPlaylistPath) {
    return true;
  }
  const result = parseBatchYouTubeInput(trimmed);
  return result.videos.length + result.playlists.length > 1;
}
