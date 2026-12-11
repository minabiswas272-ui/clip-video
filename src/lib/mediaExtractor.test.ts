import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildApiDownloadUrl,
  buildApiThumbnailUrl,
  buildContentDispositionHeader,
  extractMediaInfoFromPlayerResponse,
  formatViewCount,
  parseTimeInputToSeconds,
  selectStreamUrlsForDownload,
  validateClipRange,
} from './mediaExtractor';

test('parseTimeInputToSeconds parses SS, MM:SS, and HH:MM:SS formats', () => {
  assert.equal(parseTimeInputToSeconds('45'), 45);
  assert.equal(parseTimeInputToSeconds('1:30'), 90);
  assert.equal(parseTimeInputToSeconds('01:02:03'), 3723);
  assert.equal(parseTimeInputToSeconds('1:75'), null);
  assert.equal(parseTimeInputToSeconds('-5'), null);
  assert.equal(parseTimeInputToSeconds('abc'), null);
});

test('validateClipRange validates ranges against duration and 15-minute cap', () => {
  assert.deepEqual(validateClipRange('', '', 200), {
    valid: true,
    startSec: null,
    endSec: null,
    error: null,
  });
  assert.deepEqual(validateClipRange('0:15', '0:45', 200), {
    valid: true,
    startSec: 15,
    endSec: 45,
    error: null,
  });
  assert.equal(validateClipRange('1:00', '0:30', 200).valid, false);
  assert.equal(validateClipRange('0:10', '4:00', 200).valid, false);
  assert.equal(validateClipRange('0:00', '20:00', 2000).valid, false);
});

test('extractMediaInfoFromPlayerResponse builds video, audio, and thumbnail options', () => {
  const info = extractMediaInfoFromPlayerResponse(
    {
      playabilityStatus: { status: 'OK' },
      videoDetails: {
        videoId: 'dQw4w9WgXcQ',
        title: 'Test Video',
        author: 'Test Channel',
        channelId: 'UCuAXFkgsw1L7xaCfnd5JJOw',
        lengthSeconds: '213',
        viewCount: '1845492779',
      },
      streamingData: {
        formats: [
          {
            itag: 18,
            url: 'https://rr1.googlevideo.com/videoplayback?itag=18',
            mimeType: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"',
            qualityLabel: '360p',
            bitrate: 500000,
          },
        ],
        adaptiveFormats: [
          {
            itag: 137,
            url: 'https://rr1.googlevideo.com/videoplayback?itag=137',
            mimeType: 'video/mp4; codecs="avc1.640028"',
            width: 1920,
            height: 1080,
            fps: 30,
            qualityLabel: '1080p',
            contentLength: '80000000',
          },
          {
            itag: 140,
            url: 'https://rr1.googlevideo.com/videoplayback?itag=140',
            mimeType: 'audio/mp4; codecs="mp4a.40.2"',
            bitrate: 130000,
            contentLength: '3400000',
          },
          {
            itag: 251,
            url: 'https://rr1.googlevideo.com/videoplayback?itag=251',
            mimeType: 'audio/webm; codecs="opus"',
            bitrate: 160000,
            contentLength: '3500000',
          },
        ],
      },
    },
    'dQw4w9WgXcQ'
  );

  assert.equal(info.directStreamsAvailable, true);
  assert.equal(info.durationSeconds, 213);
  assert.equal(info.viewCount, '1.85B views');
  assert.equal(info.videoFormats[0].formatKey, 'mp4-1080');
  assert.equal(info.videoFormats[0].sizeLabel, '79.5 MB');
  assert.equal(info.audioFormats.length, 4);
  assert.equal(info.thumbnails[0].downloadUrl, '/api/thumbnail?id=dQw4w9WgXcQ&quality=maxres');
});

test('extractMediaInfoFromPlayerResponse populates mirror formats when direct streams are blocked', () => {
  const info = extractMediaInfoFromPlayerResponse(
    {
      playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you are not a bot' },
      videoDetails: { videoId: '9bZkp7q19f0', title: 'Protected Video', lengthSeconds: '240' },
    },
    '9bZkp7q19f0'
  );

  assert.equal(info.directStreamsAvailable, false);
  assert.equal(info.videoFormats.length, 3);
  assert.equal(info.audioFormats.length, 3);
  assert.equal(info.videoFormats[0].mode, 'mirror');
  assert.equal(info.audioFormats[0].mode, 'mirror');
  assert.match(info.streamNotice ?? '', /bot/i);
});

test('selectStreamUrlsForDownload chooses direct or muxed targets safely', () => {
  const payload = {
    playabilityStatus: { status: 'OK' },
    streamingData: {
      formats: [{ itag: 18, url: 'https://rr1.googlevideo.com/360', mimeType: 'video/mp4' }],
      adaptiveFormats: [
        { itag: 136, url: 'https://rr1.googlevideo.com/720', mimeType: 'video/mp4; codecs="avc1"', height: 720 },
        { itag: 140, url: 'https://rr1.googlevideo.com/m4a', mimeType: 'audio/mp4; codecs="mp4a"', bitrate: 128000 },
      ],
    },
  };

  assert.equal(selectStreamUrlsForDownload(payload, 'mp4-720')?.kind, 'muxed-video');
  assert.equal(selectStreamUrlsForDownload(payload, 'mp4-360')?.kind, 'direct-video');
  assert.equal(selectStreamUrlsForDownload(payload, 'm4a-128')?.kind, 'direct-audio');
  assert.equal(selectStreamUrlsForDownload(payload, 'mp3-320')?.kind, 'transcoded-mp3');
  assert.equal(selectStreamUrlsForDownload(payload, 'mp4-2160'), null);
});

test('URL builders and disposition headers sanitize filenames', () => {
  assert.equal(
    buildApiDownloadUrl('dQw4w9WgXcQ', 'mp4-1080', 10, 40),
    '/api/download?id=dQw4w9WgXcQ&format=mp4-1080&start=10&end=40'
  );
  assert.equal(
    buildApiThumbnailUrl('dQw4w9WgXcQ', 'maxres'),
    '/api/thumbnail?id=dQw4w9WgXcQ&quality=maxres'
  );
  assert.match(
    buildContentDispositionHeader('My: "Great" Video?', 'mp4'),
    /^attachment; filename="My Great Video\.mp4"/
  );
  assert.equal(formatViewCount('15400'), '15.4K views');
});
