import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  formatDuration,
  formatFileSize,
  isSafeHttpUrl,
  parseYouTubePlaylistUrl,
  parseYouTubeUrl,
  sanitizeFilename,
} from './youtube';

test('extractYouTubePlaylistId parses playlist URLs and rejects invalid ones', () => {
  assert.equal(
    extractYouTubePlaylistId('https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI'),
    'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI'
  );
  assert.equal(
    extractYouTubePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI'),
    'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI'
  );
  assert.equal(
    parseYouTubePlaylistUrl('https://evil.example.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI'),
    null
  );
});

test('extractYouTubeVideoId parses standard watch URLs', () => {
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'dQw4w9WgXcQ'
  );
  assert.equal(
    extractYouTubeVideoId('https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42s&list=PL123'),
    'dQw4w9WgXcQ'
  );
  assert.equal(
    extractYouTubeVideoId('youtube.com/watch?v=abc_123-XYZ'),
    'abc_123-XYZ'
  );
});

test('extractYouTubeVideoId parses youtu.be short links and Shorts', () => {
  assert.equal(
    extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=test123'),
    'dQw4w9WgXcQ'
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/shorts/9bZkp7q19f0?feature=share'),
    '9bZkp7q19f0'
  );
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/live/5qap5aO4i9A'),
    '5qap5aO4i9A'
  );
});

test('parseYouTubeUrl rejects invalid URLs and non-YouTube domains', () => {
  assert.equal(parseYouTubeUrl(''), null);
  assert.equal(parseYouTubeUrl('not a url'), null);
  assert.equal(parseYouTubeUrl('https://vimeo.com/123456789'), null);
  assert.equal(parseYouTubeUrl('https://evil.example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(parseYouTubeUrl('https://www.youtube.com/watch?v=tooShort'), null);
  assert.equal(parseYouTubeUrl('javascript:alert(1)'), null);
});

test('isSafeHttpUrl blocks dangerous schemes', () => {
  assert.equal(isSafeHttpUrl('https://cdn.example.com/video.mp4'), true);
  assert.equal(isSafeHttpUrl('http://cdn.example.com/video.mp4'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl(''), false);
});

test('formatDuration handles seconds, ISO 8601, and formatted strings', () => {
  assert.equal(formatDuration(213), '3:33');
  assert.equal(formatDuration('3665'), '1:01:05');
  assert.equal(formatDuration('PT4M13S'), '4:13');
  assert.equal(formatDuration('12:08'), '12:08');
  assert.equal(formatDuration(undefined), '—');
});

test('formatFileSize formats bytes cleanly', () => {
  assert.equal(formatFileSize(15728640), '15.0 MB');
  assert.equal(formatFileSize('2048'), '2.0 KB');
  assert.equal(formatFileSize('24.5 MB'), '24.5 MB');
  assert.equal(formatFileSize(0), '—');
});

test('sanitizeFilename strips invalid path characters', () => {
  assert.equal(sanitizeFilename('My / Video: Test*?', 'MP4'), 'My Video Test.mp4');
});
