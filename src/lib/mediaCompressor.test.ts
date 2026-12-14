import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateMediaCompressionBudget } from './mediaCompressor';

test('calculateMediaCompressionBudget calculates accurate bitrate for Discord 25MB', () => {
  const result = calculateMediaCompressionBudget({
    durationSeconds: 120, // 2 minutes
    targetMb: 24.5,
  });

  assert.equal(result.targetMb, 24.5);
  assert.ok(result.totalBitrateKbps > 1500);
  assert.ok(result.videoBitrateKbps > 1300);
  assert.equal(result.isFeasible, true);
  assert.ok(result.estimatedOutputMb <= 25);
});

test('calculateMediaCompressionBudget detects over-long videos and provides advice', () => {
  const result = calculateMediaCompressionBudget({
    durationSeconds: 7200, // 2 hours
    targetMb: 10,
  });

  assert.equal(result.isFeasible, false);
  assert.equal(result.qualityVerdict, 'Heavy Compression');
  assert.ok(result.advice.includes('Warning'));
});
