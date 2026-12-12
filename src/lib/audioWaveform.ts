import { type AudioFormatKey } from './mediaExtractor';

export const PREVIEWABLE_AUDIO_FORMATS = [
  'mp3-320',
  'mp3-192',
  'mp3-128',
  'm4a-128',
] as const;

export type PreviewableAudioFormatKey = (typeof PREVIEWABLE_AUDIO_FORMATS)[number];

export const MAX_AUDIO_PREVIEW_SECONDS = 60;
export const DEFAULT_WAVEFORM_BARS = 96;

const PREVIEWABLE_SET = new Set<string>(PREVIEWABLE_AUDIO_FORMATS);

export function isPreviewableAudioFormat(value: string): value is PreviewableAudioFormatKey {
  return PREVIEWABLE_SET.has(value);
}

export function getAudioPreviewFormatMeta(formatKey: PreviewableAudioFormatKey): {
  label: string;
  shortLabel: string;
  container: 'mp3' | 'm4a';
  mimeType: string;
  bitrateLabel: string;
} {
  switch (formatKey) {
    case 'mp3-320':
      return {
        label: 'MP3 Audio (320 kbps)',
        shortLabel: 'MP3 320k',
        container: 'mp3',
        mimeType: 'audio/mpeg',
        bitrateLabel: '320 kbps',
      };
    case 'mp3-192':
      return {
        label: 'MP3 Audio (192 kbps)',
        shortLabel: 'MP3 192k',
        container: 'mp3',
        mimeType: 'audio/mpeg',
        bitrateLabel: '192 kbps',
      };
    case 'mp3-128':
      return {
        label: 'MP3 Audio (128 kbps)',
        shortLabel: 'MP3 128k',
        container: 'mp3',
        mimeType: 'audio/mpeg',
        bitrateLabel: '128 kbps',
      };
    case 'm4a-128':
      return {
        label: 'M4A Audio (AAC 128k)',
        shortLabel: 'M4A 128k',
        container: 'm4a',
        mimeType: 'audio/mp4',
        bitrateLabel: '128 kbps',
      };
  }
}

export function resolvePreviewableAudioFormat(formatKey: AudioFormatKey): PreviewableAudioFormatKey {
  if (isPreviewableAudioFormat(formatKey)) {
    return formatKey;
  }
  return 'mp3-192';
}

export function buildApiAudioPreviewUrl(
  videoId: string,
  formatKey: PreviewableAudioFormatKey,
  startSec?: number | null,
  endSec?: number | null
): string {
  const params = new URLSearchParams({
    id: videoId,
    format: formatKey,
  });
  if (typeof startSec === 'number' && Number.isFinite(startSec) && startSec >= 0) {
    params.set('start', String(Math.floor(startSec)));
  }
  if (typeof endSec === 'number' && Number.isFinite(endSec) && endSec > 0) {
    params.set('end', String(Math.floor(endSec)));
  }
  return `/api/audio-preview?${params.toString()}`;
}

export interface AudioPreviewWindow {
  startSec: number;
  durationSec: number;
  endSec: number;
  isClippedPreview: boolean;
}

export function computePreviewWindow(
  totalDurationSec: number | null,
  clipStartSec: number | null,
  clipEndSec: number | null,
  maxPreviewSec = MAX_AUDIO_PREVIEW_SECONDS
): AudioPreviewWindow {
  const safeMax = Math.max(5, Math.floor(maxPreviewSec));
  const safeTotal =
    typeof totalDurationSec === 'number' && Number.isFinite(totalDurationSec) && totalDurationSec > 0
      ? Math.floor(totalDurationSec)
      : null;

  const hasExplicitStart =
    typeof clipStartSec === 'number' && Number.isFinite(clipStartSec) && clipStartSec >= 0;
  const hasExplicitEnd =
    typeof clipEndSec === 'number' && Number.isFinite(clipEndSec) && clipEndSec > 0;

  let startSec = hasExplicitStart ? Math.floor(clipStartSec) : 0;
  if (safeTotal !== null && startSec >= safeTotal) {
    startSec = Math.max(0, safeTotal - Math.min(safeTotal, safeMax));
  }

  let requestedEnd: number;
  if (hasExplicitEnd && Math.floor(clipEndSec) > startSec) {
    requestedEnd = Math.floor(clipEndSec);
  } else if (safeTotal !== null) {
    requestedEnd = safeTotal;
  } else {
    requestedEnd = startSec + safeMax;
  }

  if (safeTotal !== null && requestedEnd > safeTotal) {
    requestedEnd = safeTotal;
  }

  const boundedDuration = Math.max(1, Math.min(safeMax, requestedEnd - startSec));
  const endSec = startSec + boundedDuration;
  const isClippedPreview =
    safeTotal !== null ? startSec > 0 || endSec < safeTotal : hasExplicitStart || hasExplicitEnd;

  return {
    startSec,
    durationSec: boundedDuration,
    endSec,
    isClippedPreview,
  };
}

export function mergeStereoToMono(
  left: Float32Array,
  right?: Float32Array | null
): Float32Array {
  if (!right || right.length === 0) {
    return left;
  }
  const len = Math.min(left.length, right.length);
  const mono = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    mono[i] = (left[i] + right[i]) * 0.5;
  }
  return mono;
}

/**
 * Downsamples decoded PCM audio samples into normalized waveform bars in [0.06, 1.0].
 * Blends RMS energy and peak amplitude for an accurate, readable studio waveform.
 */
export function computeWaveformPeaks(
  samples: ArrayLike<number>,
  barCount = DEFAULT_WAVEFORM_BARS
): number[] {
  const safeBars = Math.max(8, Math.min(240, Math.floor(barCount)));
  if (!samples || samples.length === 0) {
    return Array.from({ length: safeBars }, () => 0.12);
  }

  const blockSize = Math.max(1, Math.floor(samples.length / safeBars));
  const rawValues: number[] = new Array(safeBars);
  let maxVal = 0;

  for (let b = 0; b < safeBars; b += 1) {
    const start = Math.floor((b * samples.length) / safeBars);
    const end = Math.min(samples.length, start + blockSize);
    let sumSq = 0;
    let peak = 0;
    const count = Math.max(1, end - start);

    // Stride large blocks to keep decoding instantaneous even for 48kHz 60s buffers
    const stride = count > 256 ? Math.floor(count / 128) : 1;
    let sampled = 0;
    for (let i = start; i < end; i += stride) {
      const val = Math.abs(samples[i] ?? 0);
      if (val > peak) peak = val;
      sumSq += val * val;
      sampled += 1;
    }

    const rms = Math.sqrt(sumSq / Math.max(1, sampled));
    const blended = rms * 0.65 + peak * 0.35;
    rawValues[b] = blended;
    if (blended > maxVal) maxVal = blended;
  }

  if (maxVal <= 0.0001) {
    return Array.from({ length: safeBars }, () => 0.08);
  }

  return rawValues.map((val) => {
    const normalized = val / maxVal;
    // Mild curve so quieter transients remain legible alongside loud peaks
    const shaped = Math.pow(normalized, 0.85);
    return Number(Math.max(0.06, Math.min(1, shaped)).toFixed(4));
  });
}

export function clampSeekTime(targetSeconds: number, durationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  if (!Number.isFinite(targetSeconds)) return 0;
  return Math.max(0, Math.min(durationSeconds, targetSeconds));
}

export function ratioToSeekTime(ratio: number, durationSeconds: number): number {
  if (!Number.isFinite(ratio) || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return 0;
  }
  const clampedRatio = Math.max(0, Math.min(1, ratio));
  return clampedRatio * durationSeconds;
}

export function formatAudioTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
