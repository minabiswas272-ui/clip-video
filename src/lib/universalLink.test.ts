import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUniversalApiDownloadUrl,
  classifyContentType,
  detectLinkPlatform,
  extractFilenameFromHeadersOrUrl,
  extractMediaAssetsFromHtml,
  inferDirectFileTransform,
  normalizeUserUrl,
} from './universalLink.ts';

test('normalizeUserUrl normalizes bare domains and rejects unsafe schemes', () => {
  assert.equal(normalizeUserUrl('vimeo.com/123456'), 'https://vimeo.com/123456');
  assert.equal(normalizeUserUrl('https://example.com/clip.mp4'), 'https://example.com/clip.mp4');
  assert.equal(normalizeUserUrl('http://cdn.example.org/song.mp3'), 'http://cdn.example.org/song.mp3');
  assert.equal(normalizeUserUrl('javascript:alert(1)'), null);
  assert.equal(normalizeUserUrl('file:///etc/passwd'), null);
  assert.equal(normalizeUserUrl('not a url'), null);
  assert.equal(normalizeUserUrl('localhost:3000'), null);
});

test('detectLinkPlatform identifies major social, cloud, and generic hosts', () => {
  assert.equal(detectLinkPlatform('https://www.tiktok.com/@creator/video/123').id, 'tiktok');
  assert.equal(detectLinkPlatform('https://www.instagram.com/reel/abc123/').id, 'instagram');
  assert.equal(detectLinkPlatform('https://x.com/user/status/999').id, 'twitter');
  assert.equal(detectLinkPlatform('https://www.reddit.com/r/videos/comments/abc/title/').id, 'reddit');
  assert.equal(detectLinkPlatform('https://vimeo.com/76979871').id, 'vimeo');
  assert.equal(detectLinkPlatform('https://soundcloud.com/artist/track').id, 'soundcloud');
  assert.equal(detectLinkPlatform('https://example.com/file.pdf').name, 'example.com');
});

test('inferDirectFileTransform converts Dropbox, Google Drive, and GitHub view links to direct URLs', () => {
  assert.equal(
    inferDirectFileTransform('https://www.dropbox.com/s/abc123/clip.mp4?dl=0'),
    'https://www.dropbox.com/s/abc123/clip.mp4?dl=1'
  );
  assert.equal(
    inferDirectFileTransform('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view?usp=sharing'),
    'https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMnOpQr'
  );
  assert.equal(
    inferDirectFileTransform('https://github.com/octocat/repo/blob/main/demo.mp4'),
    'https://raw.githubusercontent.com/octocat/repo/main/demo.mp4'
  );
});

test('classifyContentType maps MIME types and file extensions cleanly', () => {
  assert.deepEqual(classifyContentType('video/mp4; charset=binary', 'https://cdn.example.com/v'), {
    category: 'video',
    extension: 'mp4',
    mimeType: 'video/mp4',
  });
  assert.deepEqual(classifyContentType('application/pdf', 'https://example.com/doc'), {
    category: 'document',
    extension: 'pdf',
    mimeType: 'application/pdf',
  });
  assert.deepEqual(classifyContentType('text/html; charset=utf-8', 'https://example.com/post'), {
    category: 'webpage',
    extension: 'html',
    mimeType: 'text/html',
  });
  assert.deepEqual(
    classifyContentType('application/octet-stream', 'https://example.com/audio/podcast.mp3'),
    {
      category: 'audio',
      extension: 'mp3',
      mimeType: 'application/octet-stream',
    }
  );
});

test('extractMediaAssetsFromHtml discovers OpenGraph, video, audio, and JSON-LD streams', () => {
  const html = `
    <html>
      <head>
        <title>Fallback Title</title>
        <meta property="og:title" content="Sample &amp; Clip" />
        <meta property="og:image" content="/thumb.jpg" />
        <meta property="og:video:secure_url" content="https://cdn.example.com/movie.mp4" />
      </head>
      <body>
        <audio src="/track.mp3"></audio>
        <script>{"contentUrl":"https://cdn.example.com/backup.webm"}</script>
      </body>
    </html>
  `;
  const extracted = extractMediaAssetsFromHtml(html, 'https://example.com/watch/1');
  assert.equal(extracted.title, 'Sample & Clip');
  assert.equal(extracted.thumbnailUrl, 'https://example.com/thumb.jpg');
  assert.ok(extracted.videos.includes('https://cdn.example.com/movie.mp4'));
  assert.ok(extracted.videos.includes('https://cdn.example.com/backup.webm'));
  assert.ok(extracted.audios.includes('https://example.com/track.mp3'));
});

test('extractFilenameFromHeadersOrUrl and buildUniversalApiDownloadUrl build clean download targets', () => {
  assert.equal(
    extractFilenameFromHeadersOrUrl('attachment; filename="my-clip.mp4"', 'https://example.com/x', 'mp4'),
    'my-clip.mp4'
  );
  assert.equal(
    extractFilenameFromHeadersOrUrl(null, 'https://example.com/files/report.pdf', 'pdf'),
    'report.pdf'
  );
  const url = buildUniversalApiDownloadUrl('https://example.com/video.mp4', 'video.mp4', 'mp3-320');
  assert.ok(url.startsWith('/api/universal-download?'));
  assert.ok(url.includes('convert=mp3-320'));
});
