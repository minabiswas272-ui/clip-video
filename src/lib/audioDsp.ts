export type AudioDspPresetKey = 'balanced' | 'vocal' | 'bass_boost' | 'cinematic' | 'podcast';

export interface AudioDspPresetMeta {
  key: AudioDspPresetKey;
  name: string;
  description: string;
  icon: string;
  gainsDb: [number, number, number, number, number];
  recommendedPlaybackRate?: number;
}

export interface EqFrequencyBand {
  freq: number;
  label: string;
  type: BiquadFilterType;
}

export const EQ_FREQUENCIES: EqFrequencyBand[] = [
  { freq: 60, label: '60 Hz (Sub Bass)', type: 'lowshelf' },
  { freq: 230, label: '230 Hz (Warmth)', type: 'peaking' },
  { freq: 910, label: '910 Hz (Mid/Voice)', type: 'peaking' },
  { freq: 4000, label: '4 kHz (Presence)', type: 'peaking' },
  { freq: 14000, label: '14 kHz (Air/Brilliance)', type: 'highshelf' },
];

export const AUDIO_DSP_PRESETS: Record<AudioDspPresetKey, AudioDspPresetMeta> = {
  balanced: {
    key: 'balanced',
    name: 'Balanced Studio',
    description: 'Clean, flat response optimized for universal listening across all audio formats.',
    icon: '🎛️',
    gainsDb: [0, 0, 0, 0, 0],
    recommendedPlaybackRate: 1,
  },
  vocal: {
    key: 'vocal',
    name: 'Vocal Clarity',
    description: 'Boosts mid-range frequencies for crisp speech, interviews, and podcast vocals.',
    icon: '🎙️',
    gainsDb: [-1, 2, 4, 2, -1],
    recommendedPlaybackRate: 1,
  },
  bass_boost: {
    key: 'bass_boost',
    name: 'Deep Bass Boost',
    description: 'Enhances sub-bass and low-end punch for electronic music and beats.',
    icon: '🔊',
    gainsDb: [6, 4, 0, -1, 0],
    recommendedPlaybackRate: 1,
  },
  cinematic: {
    key: 'cinematic',
    name: 'Cinematic Theater',
    description: 'Wide soundstage curve with elevated lows and highs for epic movie soundtracks.',
    icon: '🎬',
    gainsDb: [4, 2, -1, 3, 5],
    recommendedPlaybackRate: 1,
  },
  podcast: {
    key: 'podcast',
    name: 'Podcast Speedup',
    description: 'Optimized voice EQ with 1.25x listening speed for fast audio digesting.',
    icon: '🎧',
    gainsDb: [-2, 3, 5, 3, -2],
    recommendedPlaybackRate: 1.25,
  },
};

export function getAudioDspPreset(key: AudioDspPresetKey): AudioDspPresetMeta {
  return AUDIO_DSP_PRESETS[key] || AUDIO_DSP_PRESETS.balanced;
}
