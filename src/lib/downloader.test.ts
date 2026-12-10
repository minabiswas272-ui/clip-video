import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDownloadTargets, buildNoEmbedUrl, parseNoEmbedResponse } from './downloader';

test('buildNoEmbedUrl encodes canonical YouTube URL cleanly', () => {
  assert.equal(
    buildNoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://noembed.com/embed?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DdQw4w9WgXcQ'
  );
});

test('buildDownloadTargets constructs all 3 server URLs and thumbnail URLs', () => {
  const targets = buildDownloadTargets('dQw4w9WgXcQ');
  assert.equal(
    targets.thumbnailPreviewUrl,
    'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg'
  );
  assert.equal(
    targets.thumbnailHdUrl,
    'https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg'
  );
  assert.equal(targets.server1Url, 'https://www.ssyoutube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(targets.server2Url, 'https://www.youtubepp.com/watch?v=dQw4w9WgXcQ');
  assert.equal(targets.cobaltUrl, 'https://cobalt.tools/');
});

test('buildDownloadTargets rejects invalid video IDs', () => {
  assert.throws(() => buildDownloadTargets('bad-id'), /Invalid YouTube video ID/);
});

test('parseNoEmbedResponse extracts title, channel name, and safe channel URL', () => {
  const data = parseNoEmbedResponse(
    {
      title: 'TypeScript Patterns in Production',
      author_name: 'DevChannel',
      author_url: 'https://www.youtube.com/@DevChannel',
    },
    'dQw4w9WgXcQ'
  );

  assert.equal(data.title, 'TypeScript Patterns in Production');
  assert.equal(data.channelName, 'DevChannel');
  assert.equal(data.channelUrl, 'https://www.youtube.com/@DevChannel');
  assert.equal(data.links.server1Url, 'https://www.ssyoutube.com/watch?v=dQw4w9WgXcQ');
});

test('parseNoEmbedResponse blocks unsafe author_url schemes and throws on error payloads', () => {
  const sanitized = parseNoEmbedResponse(
    {
      title: 'Safe Title',
      author_name: 'Author',
      author_url: 'javascript:alert(1)',
    },
    'dQw4w9WgXcQ'
  );
  assert.equal(sanitized.channelUrl, null);

  assert.throws(
    () => parseNoEmbedResponse({ error: '404 Not Found' }, 'dQw4w9WgXcQ'),
    /Video metadata unavailable/
  );
});
