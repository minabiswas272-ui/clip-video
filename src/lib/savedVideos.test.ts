import test from 'node:test';
import assert from 'node:assert/strict';
import { BLUEPRINT_CONSTRAINTS, buildSavedVideoPayload } from './savedVideoValidation';

test('buildSavedVideoPayload builds blueprint-compliant payload and clamps long strings', () => {
  const longTitle = 'A'.repeat(400);
  const longChannel = 'B'.repeat(250);

  const payload = buildSavedVideoPayload(
    {
      videoId: 'dQw4w9WgXcQ',
      title: longTitle,
      channelName: longChannel,
      links: {
        thumbnailPreviewUrl: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        thumbnailHdUrl: 'https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
        server1Url: 'https://www.ssyoutube.com/watch?v=dQw4w9WgXcQ',
        server2Url: 'https://www.youtubepp.com/watch?v=dQw4w9WgXcQ',
        cobaltUrl: 'https://cobalt.tools/',
      },
    },
    'user_123-ABC'
  );

  assert.equal(payload.videoId, 'dQw4w9WgXcQ');
  assert.equal(payload.ownerId, 'user_123-ABC');
  assert.equal(payload.canonicalUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(payload.title.length, BLUEPRINT_CONSTRAINTS.TITLE_MAX);
  assert.equal(payload.channelName.length, BLUEPRINT_CONSTRAINTS.CHANNEL_MAX);
  assert.equal(
    payload.thumbnailUrl,
    'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
  );
});

test('buildSavedVideoPayload rejects invalid UIDs and video IDs', () => {
  const baseVideo = {
    videoId: 'dQw4w9WgXcQ',
    title: 'Sample',
    channelName: 'Channel',
    links: {
      thumbnailPreviewUrl: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      thumbnailHdUrl: 'https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
      server1Url: 'https://www.ssyoutube.com/watch?v=dQw4w9WgXcQ',
      server2Url: 'https://www.youtubepp.com/watch?v=dQw4w9WgXcQ',
      cobaltUrl: 'https://cobalt.tools/',
    },
  };

  assert.throws(() => buildSavedVideoPayload(baseVideo, 'bad/uid!'), /Invalid authenticated user ID/);
  assert.throws(
    () => buildSavedVideoPayload({ ...baseVideo, videoId: 'short' }, 'user123'),
    /Invalid YouTube video ID/
  );
});
