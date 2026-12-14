import test from 'node:test';
import assert from 'node:assert/strict';
import { extractViralHighlights } from './viralHighlights';

test('extractViralHighlights extracts valid moments with timestamps and scores', () => {
  const video = {
    title: 'The Secret 10-Minute Productivity Formula That Changed My Life',
    durationSeconds: 600,
    chapters: [
      { title: 'The Biggest Mistake Everyone Makes', seconds: 0 },
      { title: 'The Secret 3-Step Routine', seconds: 120 },
      { title: 'Insane Results in 30 Days', seconds: 350 },
    ],
  };

  const highlights = extractViralHighlights(video);
  assert.ok(highlights.length >= 3);
  assert.ok(highlights[0].viralityScore >= 80);
  assert.ok(highlights[0].durationSec <= 60);
  assert.ok(highlights[0].startSec >= 0);
  assert.ok(highlights[0].endSec > highlights[0].startSec);
});

test('extractViralHighlights falls back cleanly when no chapters are available', () => {
  const video = {
    title: 'Casual Vlog in Tokyo',
    durationSeconds: 300,
  };

  const highlights = extractViralHighlights(video);
  assert.equal(highlights.length, 3);
  assert.ok(highlights.some((h) => h.tag === 'Viral Hook'));
  assert.ok(highlights.some((h) => h.tag === 'Core Secret'));
  assert.ok(highlights.some((h) => h.tag === 'Peak Energy'));
});
