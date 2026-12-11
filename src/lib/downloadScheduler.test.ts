import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampOffPeakConfig,
  computeNextOffPeakStartMs,
  computePresetScheduleMs,
  createScheduledDownloadItem,
  DEFAULT_OFF_PEAK_CONFIG,
  formatCountdown,
  formatHourLabel,
  isWithinOffPeakWindow,
  parseEstimatedSizeToBytes,
  selectNextDueJobs,
  sortScheduledQueue,
  summarizeScheduleQueue,
  type OffPeakWindowConfig,
} from './downloadScheduler';

test('isWithinOffPeakWindow handles standard overnight window (01:00 - 06:00)', () => {
  const cfg: OffPeakWindowConfig = { ...DEFAULT_OFF_PEAK_CONFIG, startHour: 1, endHour: 6 };
  const at0230 = new Date(2026, 11, 11, 2, 30, 0).getTime();
  const at0559 = new Date(2026, 11, 11, 5, 59, 0).getTime();
  const at0600 = new Date(2026, 11, 11, 6, 0, 0).getTime();
  const at2300 = new Date(2026, 11, 11, 23, 0, 0).getTime();

  assert.equal(isWithinOffPeakWindow(at0230, cfg), true);
  assert.equal(isWithinOffPeakWindow(at0559, cfg), true);
  assert.equal(isWithinOffPeakWindow(at0600, cfg), false);
  assert.equal(isWithinOffPeakWindow(at2300, cfg), false);
});

test('isWithinOffPeakWindow handles midnight-crossing window (23:00 - 05:00)', () => {
  const cfg: OffPeakWindowConfig = { ...DEFAULT_OFF_PEAK_CONFIG, startHour: 23, endHour: 5 };
  const at2330 = new Date(2026, 11, 11, 23, 30, 0).getTime();
  const at0200 = new Date(2026, 11, 12, 2, 0, 0).getTime();
  const at0500 = new Date(2026, 11, 12, 5, 0, 0).getTime();
  const at1500 = new Date(2026, 11, 11, 15, 0, 0).getTime();

  assert.equal(isWithinOffPeakWindow(at2330, cfg), true);
  assert.equal(isWithinOffPeakWindow(at0200, cfg), true);
  assert.equal(isWithinOffPeakWindow(at0500, cfg), false);
  assert.equal(isWithinOffPeakWindow(at1500, cfg), false);
});

test('computeNextOffPeakStartMs advances to next day if start hour has already passed', () => {
  const cfg: OffPeakWindowConfig = { ...DEFAULT_OFF_PEAK_CONFIG, startHour: 1, endHour: 6 };
  const nowAfternoon = new Date(2026, 11, 11, 14, 15, 0).getTime();
  const nextStart = new Date(computeNextOffPeakStartMs(nowAfternoon, cfg));

  assert.equal(nextStart.getDate(), 12);
  assert.equal(nextStart.getHours(), 1);
  assert.equal(nextStart.getMinutes(), 0);

  const nowBeforeStart = new Date(2026, 11, 11, 0, 20, 0).getTime();
  const sameDayStart = new Date(computeNextOffPeakStartMs(nowBeforeStart, cfg));
  assert.equal(sameDayStart.getDate(), 11);
  assert.equal(sameDayStart.getHours(), 1);
});

test('computePresetScheduleMs computes in-1-hour and custom timestamps accurately', () => {
  const now = new Date(2026, 11, 11, 10, 0, 0).getTime();
  assert.equal(
    computePresetScheduleMs('in-1-hour', now, DEFAULT_OFF_PEAK_CONFIG),
    now + 3600_000
  );

  const customTarget = '2026-12-12T02:30';
  const customMs = computePresetScheduleMs('custom', now, DEFAULT_OFF_PEAK_CONFIG, customTarget);
  assert.equal(customMs, Date.parse(customTarget));
});

test('parseEstimatedSizeToBytes parses KB, MB, GB, and approximate labels', () => {
  assert.equal(parseEstimatedSizeToBytes('~420 MB'), 420 * 1024 * 1024);
  assert.equal(parseEstimatedSizeToBytes('1.5 GB'), Math.round(1.5 * 1024 ** 3));
  assert.equal(parseEstimatedSizeToBytes('63.8 KB'), Math.round(63.8 * 1024));
  assert.equal(parseEstimatedSizeToBytes('Unknown'), 0);
  assert.equal(parseEstimatedSizeToBytes(null), 0);
});

test('formatCountdown formats due now, seconds, minutes, hours, and days', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatCountdown(now - 5000, now), 'Due now');
  assert.equal(formatCountdown(now + 42_000, now), '42s');
  assert.equal(formatCountdown(now + (5 * 60 + 9) * 1000, now), '5m 09s');
  assert.equal(formatCountdown(now + (3 * 3600 + 7 * 60 + 4) * 1000, now), '3h 07m 04s');
  assert.equal(formatCountdown(now + (2 * 86400 + 4 * 3600 + 15 * 60) * 1000, now), '2d 4h 15m');
});

test('formatHourLabel formats 24h hours cleanly in 12h AM/PM', () => {
  assert.equal(formatHourLabel(0), '12:00 AM');
  assert.equal(formatHourLabel(1), '01:00 AM');
  assert.equal(formatHourLabel(12), '12:00 PM');
  assert.equal(formatHourLabel(23), '11:00 PM');
});

test('createScheduledDownloadItem validates URLs and rejects unsafe schemes', () => {
  assert.throws(() =>
    createScheduledDownloadItem({
      draft: {
        title: 'Bad link',
        sourceUrl: 'javascript:alert(1)',
        downloadUrl: '/api/download?id=dQw4w9WgXcQ&format=mp4-1080',
        formatLabel: '1080p MP4',
        platformName: 'YouTube',
      },
      ownerId: 'user_123',
      scheduledForMs: Date.now() + 60_000,
      offPeakPreset: 'overnight',
    })
  );

  const valid = createScheduledDownloadItem({
    draft: {
      title: 'Big 4K Documentary',
      sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      downloadUrl: '/api/download?id=dQw4w9WgXcQ&format=mp4-2160',
      formatLabel: '4K Ultra HD MP4',
      platformName: 'YouTube',
      estimatedSizeLabel: '~1.2 GB',
    },
    ownerId: 'user_123',
    scheduledForMs: 1_800_000_000_000,
    offPeakPreset: 'overnight',
    priority: 'high',
    nowMs: 1_799_999_000_000,
  });

  assert.equal(valid.status, 'scheduled');
  assert.equal(valid.priority, 'high');
  assert.equal(valid.estimatedSizeBytes, Math.round(1.2 * 1024 ** 3));
});

test('selectNextDueJobs respects autoRunEnabled, concurrency, and priority order', () => {
  const now = 2_000_000_000;
  const lowJob = createScheduledDownloadItem({
    id: 'sched_low_0001',
    draft: {
      title: 'Low Priority',
      sourceUrl: 'https://example.com/a.mp4',
      downloadUrl: '/api/universal-download?url=https%3A%2F%2Fexample.com%2Fa.mp4',
      formatLabel: 'MP4',
      platformName: 'Direct',
    },
    ownerId: 'local_device',
    scheduledForMs: now - 10_000,
    offPeakPreset: 'overnight',
    priority: 'low',
    nowMs: now - 50_000,
  });

  const highJob = createScheduledDownloadItem({
    id: 'sched_high_0002',
    draft: {
      title: 'High Priority 4K',
      sourceUrl: 'https://example.com/b.mp4',
      downloadUrl: '/api/universal-download?url=https%3A%2F%2Fexample.com%2Fb.mp4',
      formatLabel: '4K MP4',
      platformName: 'YouTube',
    },
    ownerId: 'local_device',
    scheduledForMs: now - 5_000,
    offPeakPreset: 'overnight',
    priority: 'high',
    nowMs: now - 40_000,
  });

  const futureJob = createScheduledDownloadItem({
    id: 'sched_future_0003',
    draft: {
      title: 'Future Job',
      sourceUrl: 'https://example.com/c.mp4',
      downloadUrl: '/api/universal-download?url=https%3A%2F%2Fexample.com%2Fc.mp4',
      formatLabel: '1080p MP4',
      platformName: 'YouTube',
    },
    ownerId: 'local_device',
    scheduledForMs: now + 60_000,
    offPeakPreset: 'overnight',
    priority: 'high',
    nowMs: now - 30_000,
  });

  const cfgDisabled = clampOffPeakConfig({ autoRunEnabled: false, maxConcurrent: 2 });
  assert.deepEqual(selectNextDueJobs([lowJob, highJob, futureJob], now, cfgDisabled), []);

  const cfgSingle = clampOffPeakConfig({ autoRunEnabled: true, maxConcurrent: 1 });
  const pickedOne = selectNextDueJobs([lowJob, highJob, futureJob], now, cfgSingle);
  assert.equal(pickedOne.length, 1);
  assert.equal(pickedOne[0].id, 'sched_high_0002');

  const cfgDouble = clampOffPeakConfig({ autoRunEnabled: true, maxConcurrent: 2 });
  const pickedTwo = selectNextDueJobs([lowJob, highJob, futureJob], now, cfgDouble);
  assert.deepEqual(
    pickedTwo.map((j) => j.id),
    ['sched_high_0002', 'sched_low_0001']
  );

  // If one is already downloading and maxConcurrent is 1, pick none
  const runningJob = { ...highJob, status: 'downloading' as const };
  assert.deepEqual(selectNextDueJobs([runningJob, lowJob], now, cfgSingle), []);
});

test('sortScheduledQueue and summarizeScheduleQueue aggregate accurately', () => {
  const now = 2_000_000_000;
  const completed = {
    ...createScheduledDownloadItem({
      id: 'sched_comp_0001',
      draft: {
        title: 'Done Video',
        sourceUrl: 'https://example.com/done.mp4',
        downloadUrl: '/api/universal-download?url=https%3A%2F%2Fexample.com%2Fdone.mp4',
        formatLabel: '720p MP4',
        platformName: 'YouTube',
        estimatedSizeLabel: '100 MB',
      },
      ownerId: 'local_device',
      scheduledForMs: now - 20_000,
      offPeakPreset: 'overnight',
      nowMs: now - 30_000,
    }),
    status: 'completed' as const,
  };

  const upcoming = createScheduledDownloadItem({
    id: 'sched_next_0002',
    draft: {
      title: 'Upcoming 4K',
      sourceUrl: 'https://example.com/4k.mp4',
      downloadUrl: '/api/universal-download?url=https%3A%2F%2Fexample.com%2F4k.mp4',
      formatLabel: '4K MP4',
      platformName: 'YouTube',
      estimatedSizeLabel: '500 MB',
    },
    ownerId: 'local_device',
    scheduledForMs: now + 120_000,
    offPeakPreset: 'overnight',
    nowMs: now - 10_000,
  });

  const sorted = sortScheduledQueue([completed, upcoming]);
  assert.equal(sorted[0].id, 'sched_next_0002');
  assert.equal(sorted[1].id, 'sched_comp_0001');

  const summary = summarizeScheduleQueue([completed, upcoming]);
  assert.equal(summary.total, 2);
  assert.equal(summary.scheduled, 1);
  assert.equal(summary.completed, 1);
  assert.equal(summary.nextRunMs, now + 120_000);
  assert.equal(summary.pendingEstimatedBytes, 500 * 1024 * 1024);
  assert.equal(summary.totalEstimatedBytes, 600 * 1024 * 1024);
});
