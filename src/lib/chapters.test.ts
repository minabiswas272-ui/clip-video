import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuickJumpMarkers,
  buildYouTubeEmbedUrl,
  buildYouTubeTimestampUrl,
  extractChaptersFromDescription,
  extractChaptersFromYouTubeHtml,
  formatChapterDuration,
  formatChaptersForClipboard,
  parseChapterTimestampToSeconds,
} from './chapters';

test('parses MM:SS and HH:MM:SS chapter timestamps accurately', () => {
  assert.equal(parseChapterTimestampToSeconds('0:00'), 0);
  assert.equal(parseChapterTimestampToSeconds('01:24'), 84);
  assert.equal(parseChapterTimestampToSeconds('[1:05:30]'), 3930);
  assert.equal(parseChapterTimestampToSeconds('(00:45)'), 45);
  assert.equal(parseChapterTimestampToSeconds('1:99'), null);
  assert.equal(parseChapterTimestampToSeconds('invalid'), null);
});

test('extracts leading, bracketed, range, and trailing chapter markers from description', () => {
  const description = [
    'Welcome to the full walkthrough!',
    '',
    '0:00 - Introduction & Setup',
    '01:15 - 02:45 Core Architecture',
    '[02:45] Live Benchmark Tests',
    'Final Verdict (04:00)',
    '',
    'Follow us at https://example.com',
  ].join('\n');

  const chapters = extractChaptersFromDescription(description, 300);
  assert.equal(chapters.length, 4);

  assert.equal(chapters[0].index, 1);
  assert.equal(chapters[0].startSec, 0);
  assert.equal(chapters[0].endSec, 75);
  assert.equal(chapters[0].durationSec, 75);
  assert.equal(chapters[0].title, 'Introduction & Setup');
  assert.equal(chapters[0].startLabel, '0:00');
  assert.equal(chapters[0].durationLabel, '1m 15s');
  assert.equal(chapters[0].percentWidth, 25);

  assert.equal(chapters[1].title, 'Core Architecture');
  assert.equal(chapters[1].startSec, 75);
  assert.equal(chapters[1].endSec, 165);

  assert.equal(chapters[2].title, 'Live Benchmark Tests');
  assert.equal(chapters[2].startSec, 165);

  assert.equal(chapters[3].title, 'Final Verdict');
  assert.equal(chapters[3].startSec, 240);
  assert.equal(chapters[3].endSec, 300);
  assert.equal(chapters[3].durationLabel, '1m');
});

test('ignores descriptions with fewer than 2 valid chapter markers and out-of-range timestamps', () => {
  assert.deepEqual(
    extractChaptersFromDescription('Watch 1:30 for the funniest moment!', 200),
    []
  );

  const outOfRange = extractChaptersFromDescription(
    '0:00 Start\n01:00 Middle\n99:00 Way Past End',
    180
  );
  assert.equal(outOfRange.length, 2);
  assert.equal(outOfRange[1].endSec, 180);
});

test('builds safe YouTube watch timestamp and nocookie embed jump URLs', () => {
  assert.equal(
    buildYouTubeTimestampUrl('dQw4w9WgXcQ', 84),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=84s'
  );
  assert.equal(
    buildYouTubeTimestampUrl('dQw4w9WgXcQ', 0),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  );
  assert.equal(
    buildYouTubeEmbedUrl('dQw4w9WgXcQ', 125, true),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&autoplay=1&start=125'
  );
  assert.equal(
    buildYouTubeEmbedUrl('dQw4w9WgXcQ', 0, false),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0'
  );
  assert.equal(buildYouTubeEmbedUrl('bad-id', 10, true), 'about:blank');
});

test('generates quick jump markers and clipboard chapter text', () => {
  const shortJumps = buildQuickJumpMarkers(200);
  assert.equal(shortJumps.length, 4);
  assert.equal(shortJumps[1].startSec, 50);
  assert.equal(shortJumps[1].timeLabel, '0:50');

  const longJumps = buildQuickJumpMarkers(1200);
  assert.equal(longJumps.length, 5);
  assert.equal(longJumps[2].startSec, 480);

  assert.equal(formatChapterDuration(3665), '1h 1m');
  assert.equal(formatChapterDuration(45), '45s');

  const chapters = extractChaptersFromDescription('0:00 Intro\n1:00 Demo', 120);
  const text = formatChaptersForClipboard('Test Video', chapters);
  assert.match(text, /Test Video/);
  assert.match(text, /0:00 Intro/);
  assert.match(text, /1:00 Demo/);
});

test('extracts structured chapterRenderer markers from YouTube watch HTML', () => {
  const sampleHtml = `
    "chapterRenderer":{"title":{"simpleText":"Intro \\u0026 Overview"},"timeRangeStartMillis":0},
    "chapterRenderer":{"title":{"simpleText":"Running JavaScript"},"timeRangeStartMillis":84000},
    "chapterRenderer":{"title":{"simpleText":"Comment Your Code"},"timeRangeStartMillis":263000}
  `;
  const chapters = extractChaptersFromYouTubeHtml(sampleHtml, 360);
  assert.equal(chapters.length, 3);
  assert.equal(chapters[0].title, 'Intro & Overview');
  assert.equal(chapters[0].startSec, 0);
  assert.equal(chapters[0].endSec, 84);
  assert.equal(chapters[1].title, 'Running JavaScript');
  assert.equal(chapters[1].startLabel, '1:24');
  assert.equal(chapters[2].startLabel, '4:23');
  assert.equal(chapters[2].endSec, 360);
});
