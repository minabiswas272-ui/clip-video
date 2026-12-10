import { type VideoPreviewData } from './downloader';
import { buildCanonicalYouTubeUrl, YOUTUBE_VIDEO_ID_REGEX } from './youtube';

export const BLUEPRINT_CONSTRAINTS = {
  UID_MAX: 128,
  EMAIL_MAX: 320,
  DISPLAY_NAME_MAX: 120,
  TITLE_MAX: 300,
  CHANNEL_MAX: 160,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  THUMBNAIL_PATTERN:
    /^https:\/\/img\.youtube\.com\/vi\/[A-Za-z0-9_-]{11}\/(hqdefault|maxresdefault)\.jpg$/,
} as const;

export interface SavedVideoWritePayload {
  videoId: string;
  ownerId: string;
  canonicalUrl: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
}

export function buildSavedVideoPayload(
  video: Pick<VideoPreviewData, 'videoId' | 'title' | 'channelName' | 'links'>,
  uid: string
): SavedVideoWritePayload {
  if (!uid || !BLUEPRINT_CONSTRAINTS.ID_PATTERN.test(uid) || uid.length > BLUEPRINT_CONSTRAINTS.UID_MAX) {
    throw new Error('Invalid authenticated user ID.');
  }
  if (!YOUTUBE_VIDEO_ID_REGEX.test(video.videoId)) {
    throw new Error('Invalid YouTube video ID.');
  }

  const canonicalUrl = buildCanonicalYouTubeUrl(video.videoId);
  const title = video.title.trim().slice(0, BLUEPRINT_CONSTRAINTS.TITLE_MAX) || 'Untitled YouTube Video';
  const channelName =
    video.channelName.trim().slice(0, BLUEPRINT_CONSTRAINTS.CHANNEL_MAX) || 'YouTube Channel';

  const rawThumb = video.links.thumbnailPreviewUrl;
  const thumbnailUrl = BLUEPRINT_CONSTRAINTS.THUMBNAIL_PATTERN.test(rawThumb)
    ? rawThumb
    : `https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg`;

  return {
    videoId: video.videoId,
    ownerId: uid,
    canonicalUrl,
    title,
    channelName,
    thumbnailUrl,
  };
}
