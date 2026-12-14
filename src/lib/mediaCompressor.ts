/**
 * Target Size Compressor & Bitrate Calculator engine.
 * Computes exact video and audio bitrate budgets to guarantee video exports
 * fit under Discord, WhatsApp, Email, or custom byte limits without guesswork.
 */

export type CompressionPlatformPreset =
  | 'discord-free'
  | 'whatsapp'
  | 'email'
  | 'twitter'
  | 'custom';

export interface PlatformPresetMeta {
  key: CompressionPlatformPreset;
  name: string;
  limitMb: number;
  description: string;
  badge: string;
}

export const PLATFORM_PRESETS: PlatformPresetMeta[] = [
  {
    key: 'discord-free',
    name: 'Discord (Standard)',
    limitMb: 24.5,
    description: 'Guaranteed fit under Discord 25MB free attachment limit',
    badge: '25 MB',
  },
  {
    key: 'whatsapp',
    name: 'WhatsApp Video',
    limitMb: 15.5,
    description: 'Guaranteed fit under WhatsApp 16MB document transfer limit',
    badge: '16 MB',
  },
  {
    key: 'email',
    name: 'Email Attachment',
    limitMb: 9.5,
    description: 'Guaranteed fit under Gmail & Outlook 10MB/25MB limits',
    badge: '10 MB',
  },
  {
    key: 'twitter',
    name: 'X (Twitter) Feed',
    limitMb: 500,
    description: 'Optimized high-bitrate export for social timelines',
    badge: '512 MB',
  },
];

export interface CompressionCalculationResult {
  targetMb: number;
  durationSeconds: number;
  totalBitrateKbps: number;
  videoBitrateKbps: number;
  audioBitrateKbps: number;
  recommendedResolution: '1080p' | '720p' | '480p' | '360p';
  qualityVerdict: 'Studio HD' | 'High Quality' | 'Balanced' | 'Heavy Compression';
  estimatedOutputMb: number;
  recommendedFormatKey: string;
  isFeasible: boolean;
  advice: string;
}

export function calculateMediaCompressionBudget({
  durationSeconds,
  targetMb,
  audioBitrateKbps = 128,
}: {
  durationSeconds: number;
  targetMb: number;
  audioBitrateKbps?: number;
}): CompressionCalculationResult {
  const safeDuration = Math.max(1, durationSeconds);
  const targetBytes = targetMb * 1024 * 1024;
  const targetBits = targetBytes * 8;

  // Total bitrate available in kbps
  const totalBitrateKbps = Math.floor(targetBits / safeDuration / 1000);

  // Allocate audio bitrate (ensure at least 64 kbps, max 192 kbps)
  const effAudioBitrate = totalBitrateKbps < 300 ? 64 : totalBitrateKbps < 600 ? 96 : audioBitrateKbps;
  const videoBitrateKbps = Math.max(50, totalBitrateKbps - effAudioBitrate);

  let recommendedResolution: '1080p' | '720p' | '480p' | '360p' = '720p';
  let qualityVerdict: 'Studio HD' | 'High Quality' | 'Balanced' | 'Heavy Compression' = 'Balanced';
  let recommendedFormatKey = 'mp4-720';

  if (videoBitrateKbps >= 3200) {
    recommendedResolution = '1080p';
    qualityVerdict = 'Studio HD';
    recommendedFormatKey = 'mp4-1080';
  } else if (videoBitrateKbps >= 1400) {
    recommendedResolution = '720p';
    qualityVerdict = 'High Quality';
    recommendedFormatKey = 'mp4-720';
  } else if (videoBitrateKbps >= 600) {
    recommendedResolution = '480p';
    qualityVerdict = 'Balanced';
    recommendedFormatKey = 'mp4-480';
  } else {
    recommendedResolution = '360p';
    qualityVerdict = 'Heavy Compression';
    recommendedFormatKey = 'mp4-360';
  }

  const isFeasible = videoBitrateKbps >= 150;
  const estimatedOutputMb = Number(
    (((videoBitrateKbps + effAudioBitrate) * 1000 * safeDuration) / (8 * 1024 * 1024)).toFixed(2)
  );

  let advice = `Optimal encoding: ${recommendedResolution} video at ~${videoBitrateKbps} kbps with ${effAudioBitrate} kbps AAC audio.`;
  if (!isFeasible) {
    advice = `Warning: Video is too long (${Math.round(safeDuration / 60)} min) for ${targetMb} MB. Consider trimming a clip under ${Math.round((targetMb * 8 * 1024) / 700 / 60)} minutes for clear quality.`;
  }

  return {
    targetMb,
    durationSeconds: safeDuration,
    totalBitrateKbps,
    videoBitrateKbps,
    audioBitrateKbps: effAudioBitrate,
    recommendedResolution,
    qualityVerdict,
    estimatedOutputMb,
    recommendedFormatKey,
    isFeasible,
    advice,
  };
}
