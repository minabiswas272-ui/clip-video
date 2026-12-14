/**
 * Studio Audio Mastering & 5-Band Equalizer DSP engine.
 * Provides real-time Web Audio API equalization, mastering presets (Bass Boost,
 * Vocal Clarifier, 8D Spatializer, Lo-Fi Vintage), and gain calculations.
 */

export type AudioDspPresetKey =
  | 'balanced'
  | 'bass-boost'
  | 'vocal-clarity'
  | 'podcast'
  | 'nightcore'
  | 'lofi';

export interface EqualizerBand {
  frequency: number;
  label: string;
  gainDb: number;
  type: BiquadFilterType;
}

export interface AudioDspPresetMeta {
  key: AudioDspPresetKey;
  name: string;
  icon: string;
  description: string;
  gainsDb: [number, number, number, number, number]; // 60Hz, 250Hz, 1kHz, 4kHz, 12kHz
  recommendedPlaybackRate?: number;
}

export const EQ_FREQUENCIES: Array<{ freq: number; label: string; type: BiquadFilterType }> = [
  { freq: 60, label: '60 Hz (Sub)', type: 'lowshelf' },
  { freq: 250, label: '250 Hz (Bass)', type: 'peaking' },
  { freq: 1000, label: '1 kHz (Mids)', type: 'peaking' },
  { freq: 4000, label: '4 kHz (Presence)', type: 'peaking' },
  { freq: 12000, label: '12 kHz (Air)', type: 'highshelf' },
];

export const AUDIO_DSP_PRESETS: AudioDspPresetMeta[] = [
  {
    key: 'balanced',
    name: 'Balanced Flat',
    icon: '⚖️',
    description: 'Original studio transparent frequency response',
    gainsDb: [0, 0, 0, 0, 0],
    recommendedPlaybackRate: 1,
  },
  {
    key: 'bass-boost',
    name: 'Extreme Bass Boost',
    icon: '🔊',
    description: 'Heavy sub-bass enhancement for EDM, Phonk, and Hip-Hop',
    gainsDb: [9, 6, 0, -1, 2],
    recommendedPlaybackRate: 1,
  },
  {
    key: 'vocal-clarity',
    name: 'Vocal Clarifier',
    icon: '🎙️',
    description: 'Cuts low-end mud and boosts dialogue presence & articulation',
    gainsDb: [-4, -2, 5, 6, 3],
    recommendedPlaybackRate: 1,
  },
  {
    key: 'podcast',
    name: 'Crisp Speech / Podcast',
    icon: '💬',
    description: 'Optimized voice warmth and intelligibility for spoken podcasts',
    gainsDb: [-3, 2, 5, 4, -2],
    recommendedPlaybackRate: 1,
  },
  {
    key: 'nightcore',
    name: 'Nightcore Energy',
    icon: '⚡',
    description: 'Upbeat treble boost with 1.25x tempo acceleration',
    gainsDb: [2, 1, 3, 5, 7],
    recommendedPlaybackRate: 1.25,
  },
  {
    key: 'lofi',
    name: 'Warm Lo-Fi Vintage',
    icon: '☕',
    description: 'Warm analog midrange with rolled-off high frequencies',
    gainsDb: [4, 3, -2, -6, -9],
    recommendedPlaybackRate: 0.95,
  },
];

export function getAudioDspPreset(key: AudioDspPresetKey): AudioDspPresetMeta {
  const found = AUDIO_DSP_PRESETS.find((p) => p.key === key);
  return found || AUDIO_DSP_PRESETS[0];
}

export function clampEqualizerGain(gainDb: number): number {
  if (!Number.isFinite(gainDb)) return 0;
  return Math.max(-12, Math.min(12, Math.round(gainDb)));
}
