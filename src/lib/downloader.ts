import { buildCanonicalYouTubeUrl, isSafeHttpUrl, YOUTUBE_VIDEO_ID_REGEX } from './youtube';

export interface DownloadTargets {
  thumbnailPreviewUrl: string;
  thumbnailHdUrl: string;
  server1Url: string;
  server2Url: string;
  cobaltUrl: string;
}

export interface VideoPreviewData {
  videoId: string;
  canonicalUrl: string;
  title: string;
  channelName: string;
  channelUrl: string | null;
  links: DownloadTargets;
}

export function buildNoEmbedUrl(canonicalUrl: string): string {
  return `https://noembed.com/embed?url=${encodeURIComponent(canonicalUrl)}`;
}

export function buildDownloadTargets(videoId: string): DownloadTargets {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    throw new Error('Invalid YouTube video ID');
  }

  return {
    thumbnailPreviewUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
    thumbnailHdUrl: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
    server1Url: `https://www.ssyoutube.com/watch?v=${videoId}`,
    server2Url: `https://www.youtubepp.com/watch?v=${videoId}`,
    cobaltUrl: 'https://cobalt.tools/',
  };
}

export function parseNoEmbedResponse(payload: unknown, videoId: string): VideoPreviewData {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Unexpected response from video metadata service.');
  }

  const record = payload as Record<string, unknown>;
  const apiError = typeof record.error === 'string' ? record.error.trim() : '';
  if (apiError) {
    throw new Error(
      `Video metadata unavailable (${apiError}). Verify that the YouTube link is valid and public.`
    );
  }

  const rawTitle = typeof record.title === 'string' ? record.title.trim() : '';
  const rawAuthor = typeof record.author_name === 'string' ? record.author_name.trim() : '';
  const rawAuthorUrl = typeof record.author_url === 'string' ? record.author_url.trim() : '';

  return {
    videoId,
    canonicalUrl: buildCanonicalYouTubeUrl(videoId),
    title: rawTitle || 'Untitled YouTube Video',
    channelName: rawAuthor || 'YouTube Channel',
    channelUrl: isSafeHttpUrl(rawAuthorUrl) ? rawAuthorUrl : null,
    links: buildDownloadTargets(videoId),
  };
}
