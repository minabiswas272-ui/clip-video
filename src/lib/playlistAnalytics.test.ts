import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPlaylistAnalyticsCsv,
  computePlaylistAnalytics,
  filterVideosByResolutionTier,
  formatAggregateDuration,
  formatVideoRuntime,
  type PlaylistVideoMetric,
  sortPlaylistAnalyticsVideos,
} from './playlistAnalytics';

function makeVideo(overrides: Partial<PlaylistVideoMetric> & { videoId: string }): PlaylistVideoMetric {
  return {
    title: `Video ${overrides.videoId}`,
    channelName: 'Tech Channel',
    canonicalUrl: `https://www.youtube.com/watch?v=${overrides.videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${overrides.videoId}/hqdefault.jpg`,
    durationSeconds: 300,
    highestResolution: 'mp4-1080',
    highestResolutionLabel: '1080p Full HD',
    availableResolutions: ['mp4-1080', 'mp4-720', 'mp4-480', 'mp4-360'],
    formatSizes: {
      'mp4-1080': 100_000_000,
      'mp4-720': 50_000_000,
      'mp4-480': 25_000_000,
      'mp4-360': 15_000_000,
    },
    audioSizeBytes: 8_000_000,
    hasHighFrameRate: false,
    status: 'ok',
    ...overrides,
  };
}

test('formatAggregateDuration and formatVideoRuntime format seconds accurately', () => {
  assert.equal(formatAggregateDuration(0), '0s');
  assert.equal(formatAggregateDuration(45), '45s');
  assert.equal(formatAggregateDuration(125), '2m 05s');
  assert.equal(formatAggregateDuration(3665), '1h 01m 05s');
  assert.equal(formatAggregateDuration(90060), '1d 1h 1m');

  assert.equal(formatVideoRuntime(null), '—');
  assert.equal(formatVideoRuntime(65), '1:05');
  assert.equal(formatVideoRuntime(3723), '1:02:03');
});

test('computePlaylistAnalytics aggregates durations, playback speeds, and bulk resolutions accurately', () => {
  const videos: PlaylistVideoMetric[] = [
    makeVideo({
      videoId: 'vid00000001',
      title: '4K Documentary',
      channelName: 'Cinema Lab',
      durationSeconds: 1800, // 30m
      highestResolution: 'mp4-2160',
      highestResolutionLabel: '4K Ultra HD (2160p)',
      availableResolutions: ['mp4-2160', 'mp4-1440', 'mp4-1080', 'mp4-720', 'mp4-480', 'mp4-360'],
      formatSizes: {
        'mp4-2160': 900_000_000,
        'mp4-1080': 300_000_000,
        'mp4-720': 150_000_000,
      },
      hasHighFrameRate: true,
    }),
    makeVideo({
      videoId: 'vid00000002',
      title: 'Quick Tip',
      channelName: 'Tech Channel',
      durationSeconds: 120, // 2m
      highestResolution: 'mp4-1080',
      availableResolutions: ['mp4-1080', 'mp4-720', 'mp4-480', 'mp4-360'],
      formatSizes: {
        'mp4-1080': 40_000_000,
        'mp4-720': 20_000_000,
      },
    }),
    makeVideo({
      videoId: 'vid00000003',
      title: 'Archive Clip',
      channelName: 'Tech Channel',
      durationSeconds: 600, // 10m
      highestResolution: 'mp4-720',
      highestResolutionLabel: '720p HD',
      availableResolutions: ['mp4-720', 'mp4-480', 'mp4-360'],
      formatSizes: {
        'mp4-720': 80_000_000,
      },
    }),
  ];

  const summary = computePlaylistAnalytics(videos);

  assert.equal(summary.totalVideos, 3);
  assert.equal(summary.analyzedVideos, 3);
  assert.equal(summary.totalDurationSeconds, 2520); // 42m
  assert.equal(summary.formattedTotalDuration, '42m 00s');
  assert.equal(summary.averageDurationSeconds, 840); // 14m
  assert.equal(summary.medianDurationSeconds, 600); // 10m
  assert.equal(summary.shortestVideo?.videoId, 'vid00000002');
  assert.equal(summary.longestVideo?.videoId, 'vid00000001');
  assert.equal(summary.hdOrHigherCount, 2);
  assert.equal(summary.hdOrHigherPct, 67);
  assert.equal(summary.uhdCount, 1);
  assert.equal(summary.highFrameRateCount, 1);

  const twoX = summary.playbackEstimates.find((p) => p.speed === 2);
  assert.equal(twoX?.seconds, 1260);
  assert.equal(twoX?.formatted, '21m 00s');

  const tier4k = summary.resolutionBreakdown.find((r) => r.formatKey === 'mp4-2160');
  const tier1080 = summary.resolutionBreakdown.find((r) => r.formatKey === 'mp4-1080');
  const tier720 = summary.resolutionBreakdown.find((r) => r.formatKey === 'mp4-720');

  assert.equal(tier4k?.maxQualityCount, 1);
  assert.equal(tier4k?.supportedCount, 1);
  assert.equal(tier1080?.maxQualityCount, 1);
  assert.equal(tier1080?.supportedCount, 2);
  // Bulk 1080p size: 300MB + 40MB + 80MB (720p fallback for 3rd video) = 420MB
  assert.equal(tier1080?.estimatedBulkBytes, 420_000_000);
  assert.equal(tier720?.supportedCount, 3);
  assert.equal(tier720?.estimatedBulkBytes, 250_000_000);

  // Duration buckets: 1 short (<4m), 1 medium (4-20m), 1 long (20-60m)
  assert.equal(summary.durationBuckets.find((b) => b.id === 'short')?.count, 1);
  assert.equal(summary.durationBuckets.find((b) => b.id === 'medium')?.count, 1);
  assert.equal(summary.durationBuckets.find((b) => b.id === 'long')?.count, 1);
  assert.equal(summary.uniqueChannels[0]?.name, 'Tech Channel');
  assert.equal(summary.uniqueChannels[0]?.count, 2);
});

test('filterVideosByResolutionTier and sortPlaylistAnalyticsVideos work cleanly', () => {
  const v1 = makeVideo({
    videoId: 'aaaaaaaaaaa',
    durationSeconds: 100,
    highestResolution: 'mp4-720',
    availableResolutions: ['mp4-720', 'mp4-480', 'mp4-360'],
  });
  const v2 = makeVideo({
    videoId: 'bbbbbbbbbbb',
    durationSeconds: 500,
    highestResolution: 'mp4-2160',
    availableResolutions: ['mp4-2160', 'mp4-1440', 'mp4-1080', 'mp4-720'],
  });

  assert.equal(filterVideosByResolutionTier([v1, v2], 'mp4-1080').length, 1);
  assert.equal(filterVideosByResolutionTier([v1, v2], 'mp4-720').length, 2);

  const byDurDesc = sortPlaylistAnalyticsVideos([v1, v2], 'duration-desc');
  assert.equal(byDurDesc[0].videoId, 'bbbbbbbbbbb');

  const byResDesc = sortPlaylistAnalyticsVideos([v1, v2], 'resolution-desc');
  assert.equal(byResDesc[0].videoId, 'bbbbbbbbbbb');
});

test('buildPlaylistAnalyticsCsv neutralizes CSV formula injection and formats columns', () => {
  const csv = buildPlaylistAnalyticsCsv('=MALICIOUS', [
    makeVideo({ videoId: 'ccccccccccc', title: '=CMD|test', channelName: 'Safe, Channel' }),
  ]);

  assert.ok(csv.includes("'=MALICIOUS"));
  assert.ok(csv.includes("'=CMD|test"));
  assert.ok(csv.includes('"Safe, Channel"'));
});
