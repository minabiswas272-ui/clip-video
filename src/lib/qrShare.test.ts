import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDownloadTargets } from './downloader.ts';
import {
  buildMobileQrTargets,
  buildQrDownloadFilename,
  getLocalhostScanNotice,
  sanitizeQrShareUrl,
} from './qrShare.ts';

test('sanitizeQrShareUrl allows http/https and safe relative paths while rejecting unsafe schemes', () => {
  assert.equal(
    sanitizeQrShareUrl('https://clipvault.example/api/download?id=dQw4w9WgXcQ&format=mp4-720'),
    'https://clipvault.example/api/download?id=dQw4w9WgXcQ&format=mp4-720'
  );
  assert.equal(sanitizeQrShareUrl('/api/download?id=dQw4w9WgXcQ'), '/api/download?id=dQw4w9WgXcQ');
  assert.equal(sanitizeQrShareUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeQrShareUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeQrShareUrl('//evil.example/payload'), null);
  assert.equal(sanitizeQrShareUrl(''), null);
});

test('buildMobileQrTargets constructs video, audio, subtitle, thumbnail, and watch targets with clip params', () => {
  const videoId = 'dQw4w9WgXcQ';
  const targets = buildMobileQrTargets({
    video: {
      videoId,
      title: 'Test Video',
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      links: buildDownloadTargets(videoId),
      directStreamsAvailable: true,
      videoFormats: [
        {
          formatKey: 'mp4-1080',
          qualityLabel: '1080p Full HD',
          resolution: '1920×1080',
          codecLabel: 'MP4 · H.264',
          fps: 60,
          sizeBytes: 24_000_000,
          sizeLabel: '22.9 MB',
          container: 'mp4',
          mode: 'muxed',
        },
        {
          formatKey: 'mp4-720',
          qualityLabel: '720p HD',
          resolution: '1280×720',
          codecLabel: 'MP4 · H.264',
          fps: 30,
          sizeBytes: 12_000_000,
          sizeLabel: '11.4 MB',
          container: 'mp4',
          mode: 'direct',
        },
      ],
      audioFormats: [
        {
          formatKey: 'mp3-320',
          label: 'MP3 320 kbps',
          bitrateLabel: '320 kbps',
          codecLabel: 'MP3',
          sizeBytes: 5_000_000,
          sizeLabel: '4.8 MB',
          container: 'mp3',
          mode: 'transcoded',
        },
      ],
    },
    origin: 'https://clipvault.example/',
    clipStartSec: 15,
    clipEndSec: 45,
    subtitleLang: 'es',
  });

  const mp4_1080 = targets.find((t) => t.id === 'video:mp4-1080');
  assert.ok(mp4_1080);
  assert.equal(
    mp4_1080.url,
    'https://clipvault.example/api/download?id=dQw4w9WgXcQ&format=mp4-1080&start=15&end=45'
  );

  const mp3_320 = targets.find((t) => t.id === 'audio:mp3-320');
  assert.ok(mp3_320);
  assert.equal(
    mp3_320.url,
    'https://clipvault.example/api/download?id=dQw4w9WgXcQ&format=mp3-320&start=15&end=45'
  );

  const srt = targets.find((t) => t.id === 'subtitles:srt');
  assert.ok(srt);
  assert.ok(srt.url.includes('lang=es'));
  assert.ok(srt.url.includes('start=15'));
  assert.ok(srt.url.includes('end=45'));

  const thumb = targets.find((t) => t.id === 'thumbnail:maxres');
  assert.ok(thumb);
  assert.equal(thumb.url, 'https://clipvault.example/api/thumbnail?id=dQw4w9WgXcQ&quality=maxres');

  const watch = targets.find((t) => t.id === 'watch:youtube');
  assert.ok(watch);
  assert.equal(watch.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
});

test('buildQrDownloadFilename sanitizes special characters and preserves extension', () => {
  assert.equal(
    buildQrDownloadFilename('My Video: 4K / Live?', 'mp4-1080', 'png'),
    'My Video 4K Live-mp4-1080-qr.png'
  );
  assert.equal(
    buildQrDownloadFilename('Track #1', 'mp3-320', 'svg'),
    'Track #1-mp3-320-qr.svg'
  );
});

test('getLocalhostScanNotice detects localhost and returns null for public HTTPS origins', () => {
  assert.ok(getLocalhostScanNotice('http://localhost:3000/api/download?id=dQw4w9WgXcQ'));
  assert.ok(getLocalhostScanNotice('http://127.0.0.1:3000/api/download?id=dQw4w9WgXcQ'));
  assert.equal(
    getLocalhostScanNotice('https://clipvault.example/api/download?id=dQw4w9WgXcQ'),
    null
  );
});
