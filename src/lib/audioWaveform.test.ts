import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildApiAudioPreviewUrl,
  clampSeekTime,
  computePreviewWindow,
  computeWaveformPeaks,
  formatAudioTimestamp,
  isPreviewableAudioFormat,
  mergeStereoToMono,
  ratioToSeekTime,
} from './audioWaveform';

test('isPreviewableAudioFormat allows only MP3 and M4A formats', () => {
  assert.equal(isPreviewableAudioFormat('mp3-320'), true);
  assert.equal(isPreviewableAudioFormat('mp3-192'), true);
  assert.equal(isPreviewableAudioFormat('mp3-128'), true);
  assert.equal(isPreviewableAudioFormat('m4a-128'), true);
  assert.equal(isPreviewableAudioFormat('webm-opus'), false);
  assert.equal(isPreviewableAudioFormat('mp4-1080'), false);
  assert.equal(isPreviewableAudioFormat('../etc/passwd'), false);
});

test('buildApiAudioPreviewUrl constructs clean preview query URLs', () => {
  assert.equal(
    buildApiAudioPreviewUrl('dQw4w9WgXcQ', 'mp3-320'),
    '/api/audio-preview?id=dQw4w9WgXcQ&format=mp3-320'
  );
  assert.equal(
    buildApiAudioPreviewUrl('dQw4w9WgXcQ', 'm4a-128', 15, 45),
    '/api/audio-preview?id=dQw4w9WgXcQ&format=m4a-128&start=15&end=45'
  );
});

test('computePreviewWindow bounds long tracks to max preview duration and respects clips', () => {
  // 213s video with no clip -> 0..60s preview
  const full = computePreviewWindow(213, null, null, 60);
  assert.deepEqual(full, {
    startSec: 0,
    durationSec: 60,
    endSec: 60,
    isClippedPreview: true,
  });

  // Short 25s video -> full 0..25s preview
  const short = computePreviewWindow(25, null, null, 60);
  assert.deepEqual(short, {
    startSec: 0,
    durationSec: 25,
    endSec: 25,
    isClippedPreview: false,
  });

  // Explicit 15..35s clip -> exact 20s preview
  const clipped = computePreviewWindow(213, 15, 35, 60);
  assert.deepEqual(clipped, {
    startSec: 15,
    durationSec: 20,
    endSec: 35,
    isClippedPreview: true,
  });

  // Explicit 10..150s clip -> capped to 60s preview (10..70s)
  const cappedClip = computePreviewWindow(213, 10, 150, 60);
  assert.deepEqual(cappedClip, {
    startSec: 10,
    durationSec: 60,
    endSec: 70,
    isClippedPreview: true,
  });
});

test('computeWaveformPeaks normalizes PCM dynamics and preserves louder sections', () => {
  const samples = new Float32Array(400);
  // First half quiet (0.1), second half loud (0.9)
  for (let i = 0; i < 200; i += 1) samples[i] = 0.1 * Math.sin(i);
  for (let i = 200; i < 400; i += 1) samples[i] = 0.9 * Math.sin(i);

  const peaks = computeWaveformPeaks(samples, 16);
  assert.equal(peaks.length, 16);
  assert.ok(peaks.every((p) => p >= 0.06 && p <= 1));

  const firstHalfAvg = peaks.slice(0, 8).reduce((a, b) => a + b, 0) / 8;
  const secondHalfAvg = peaks.slice(8).reduce((a, b) => a + b, 0) / 8;
  assert.ok(secondHalfAvg > firstHalfAvg * 2.5);

  // Silent signal returns low flat baseline
  const silent = computeWaveformPeaks(new Float32Array(128), 12);
  assert.equal(silent.length, 12);
  assert.ok(silent.every((p) => p <= 0.1));
});

test('mergeStereoToMono, seek clamping, and timestamp formatting behave accurately', () => {
  const mono = mergeStereoToMono(new Float32Array([1, -1, 0.5]), new Float32Array([0, 1, 0.5]));
  assert.deepEqual(Array.from(mono), [0.5, 0, 0.5]);

  assert.equal(clampSeekTime(-5, 60), 0);
  assert.equal(clampSeekTime(90, 60), 60);
  assert.equal(ratioToSeekTime(0.25, 80), 20);
  assert.equal(formatAudioTimestamp(0), '0:00');
  assert.equal(formatAudioTimestamp(84.9), '1:24');
  assert.equal(formatAudioTimestamp(3665), '1:01:05');
});
