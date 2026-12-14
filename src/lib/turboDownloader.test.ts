import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateChunkByteRanges,
  formatEtaCountdown,
  formatThroughputSpeed,
  initializeTurboThreads,
  updateThreadProgress,
} from './turboDownloader';

test('calculateChunkByteRanges partitions byte space across concurrent threads accurately', () => {
  const total = 10 * 1024 * 1024; // 10 MB
  const ranges = calculateChunkByteRanges(total, 4);

  assert.equal(ranges.length, 4);
  assert.equal(ranges[0].startByte, 0);
  assert.equal(ranges[3].endByte, total - 1);

  // Check continuity
  for (let i = 0; i < ranges.length - 1; i++) {
    assert.equal(ranges[i].endByte + 1, ranges[i + 1].startByte);
  }

  // Sum of chunk sizes should equal total
  const sum = ranges.reduce((acc, r) => acc + r.sizeBytes, 0);
  assert.equal(sum, total);
});

test('calculateChunkByteRanges handles edge cases with small files or 1 thread', () => {
  const smallRanges = calculateChunkByteRanges(1000, 8);
  assert.equal(smallRanges.length, 1);
  assert.equal(smallRanges[0].startByte, 0);
  assert.equal(smallRanges[0].endByte, 999);
  assert.equal(smallRanges[0].sizeBytes, 1000);

  const zeroRanges = calculateChunkByteRanges(0, 4);
  assert.equal(zeroRanges.length, 1);
  assert.equal(zeroRanges[0].sizeBytes, 0);
});

test('formatThroughputSpeed formats KB/s and MB/s cleanly', () => {
  assert.equal(formatThroughputSpeed(0), '0 MB/s');
  assert.equal(formatThroughputSpeed(500 * 1024), '500 KB/s');
  assert.equal(formatThroughputSpeed(15 * 1024 * 1024), '15.0 MB/s');
  assert.equal(formatThroughputSpeed(34.56 * 1024 * 1024), '34.6 MB/s');
});

test('formatEtaCountdown formats seconds and minutes correctly', () => {
  assert.equal(formatEtaCountdown(0), '0s');
  assert.equal(formatEtaCountdown(14), '14s');
  assert.equal(formatEtaCountdown(65), '1m 5s');
  assert.equal(formatEtaCountdown(130), '2m 10s');
});

test('initializeTurboThreads initializes correct thread list', () => {
  const threads = initializeTurboThreads(8 * 1024 * 1024, 8);
  assert.equal(threads.length, 8);
  assert.equal(threads[0].id, 1);
  assert.equal(threads[0].status, 'pending');
  assert.equal(threads[0].loadedBytes, 0);
  assert.equal(threads[7].id, 8);
});

test('updateThreadProgress correctly aggregates bytes and speeds', () => {
  const threads = initializeTurboThreads(2 * 1024 * 1024, 2);
  const { updatedThreads, totalLoaded, aggregateSpeed } = updateThreadProgress(
    threads,
    1,
    512 * 1024,
    1024 * 1024
  );

  assert.equal(updatedThreads[0].loadedBytes, 512 * 1024);
  assert.equal(updatedThreads[0].status, 'downloading');
  assert.equal(totalLoaded, 512 * 1024);
  assert.equal(aggregateSpeed, 1024 * 1024);
});
