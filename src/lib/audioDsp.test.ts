import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampEqualizerGain,
  getAudioDspPreset,
  AUDIO_DSP_PRESETS,
} from './audioDsp';

test('getAudioDspPreset returns valid metadata and gain values', () => {
  const bass = getAudioDspPreset('bass-boost');
  assert.equal(bass.key, 'bass-boost');
  assert.equal(bass.gainsDb.length, 5);
  assert.ok(bass.gainsDb[0] > 5);

  const fallback = getAudioDspPreset('unknown' as any);
  assert.equal(fallback.key, 'balanced');
});

test('clampEqualizerGain restricts gain to [-12, +12] dB', () => {
  assert.equal(clampEqualizerGain(0), 0);
  assert.equal(clampEqualizerGain(18), 12);
  assert.equal(clampEqualizerGain(-25), -12);
  assert.equal(clampEqualizerGain(5.4), 5);
});
