import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBilingualCues,
  buildTranslatedSubtitleFilename,
  chunkCuesForTranslation,
  getTranslationLanguageInfo,
  MAX_TARGET_LANGUAGES_PER_REQUEST,
  MAX_TRANSLATE_CUES,
  mergeTranslatedCues,
  parseTranslatedChunkJson,
  validateTranslationRequestPayload,
} from './subtitleTranslation';
import type { SubtitleCue } from './subtitles';

const SAMPLE_CUES: SubtitleCue[] = [
  { startSec: 0, endSec: 2.5, text: 'Hello everyone and welcome back.' },
  { startSec: 2.5, endSec: 5.2, text: 'Today we are exploring clean audio tools.' },
  { startSec: 5.2, endSec: 8.0, text: 'Let us get started right away.' },
];

test('getTranslationLanguageInfo resolves codes case-insensitively and marks RTL languages', () => {
  const spanish = getTranslationLanguageInfo('ES');
  assert.equal(spanish?.code, 'es');
  assert.equal(spanish?.label, 'Spanish');

  const arabic = getTranslationLanguageInfo('ar');
  assert.equal(arabic?.rtl, true);

  const zh = getTranslationLanguageInfo('zh-cn');
  assert.equal(zh?.code, 'zh-CN');

  assert.equal(getTranslationLanguageInfo('xx-invalid'), null);
});

test('validateTranslationRequestPayload validates cues, deduplicates languages, and rejects invalid inputs', () => {
  const valid = validateTranslationRequestPayload({
    cues: SAMPLE_CUES,
    sourceLanguage: 'en',
    targetLanguages: ['es', 'ja', 'es'],
    style: 'concise',
    videoTitle: 'Demo Clip',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.cues.length, 3);
    assert.deepEqual(
      valid.data.targetLanguages.map((l) => l.code),
      ['es', 'ja']
    );
    assert.equal(valid.data.style, 'concise');
  }

  const empty = validateTranslationRequestPayload({ cues: [], targetLanguages: ['es'] });
  assert.equal(empty.ok, false);

  const badLang = validateTranslationRequestPayload({ cues: SAMPLE_CUES, targetLanguages: ['klingon'] });
  assert.equal(badLang.ok, false);

  const tooManyLangs = validateTranslationRequestPayload({
    cues: SAMPLE_CUES,
    targetLanguages: ['es', 'fr', 'de', 'pt', 'ja', 'ko'],
  });
  assert.equal(tooManyLangs.ok, false);
  assert.equal(MAX_TARGET_LANGUAGES_PER_REQUEST, 5);

  const tooManyCues = validateTranslationRequestPayload({
    cues: Array.from({ length: MAX_TRANSLATE_CUES + 1 }, (_, i) => ({
      startSec: i,
      endSec: i + 1,
      text: `Line ${i}`,
    })),
    targetLanguages: ['es'],
  });
  assert.equal(tooManyCues.ok, false);
});

test('chunkCuesForTranslation preserves absolute indices across chunks', () => {
  const chunks = chunkCuesForTranslation(SAMPLE_CUES, 2);
  assert.equal(chunks.length, 2);
  assert.deepEqual(chunks[0], [
    { index: 0, text: 'Hello everyone and welcome back.' },
    { index: 1, text: 'Today we are exploring clean audio tools.' },
  ]);
  assert.deepEqual(chunks[1], [{ index: 2, text: 'Let us get started right away.' }]);
});

test('parseTranslatedChunkJson parses JSON objects, arrays, and markdown fences', () => {
  const fenced = '```json\n{"translations":[{"index":0,"text":"Hola"},{"index":1,"text":"Hoy"}]}\n```';
  assert.deepEqual(parseTranslatedChunkJson(fenced), [
    { index: 0, text: 'Hola' },
    { index: 1, text: 'Hoy' },
  ]);
  assert.deepEqual(parseTranslatedChunkJson('not json'), []);
});

test('mergeTranslatedCues preserves exact timestamps and safely falls back on missing indices', () => {
  const { cues, translatedCount } = mergeTranslatedCues(SAMPLE_CUES, [
    { index: 2, text: 'Empecemos de inmediato.' },
    { index: 0, text: 'Hola a todos y bienvenidos de nuevo.' },
  ]);

  assert.equal(translatedCount, 2);
  assert.equal(cues[0].startSec, 0);
  assert.equal(cues[0].endSec, 2.5);
  assert.equal(cues[0].text, 'Hola a todos y bienvenidos de nuevo.');
  // Index 1 omitted -> preserves original text safely
  assert.equal(cues[1].text, SAMPLE_CUES[1].text);
  assert.equal(cues[2].startSec, 5.2);
  assert.equal(cues[2].text, 'Empecemos de inmediato.');
});

test('buildBilingualCues stacks translated and original text without duplicating identical lines', () => {
  const translated: SubtitleCue[] = [
    { startSec: 0, endSec: 2.5, text: 'Hola a todos.' },
    { startSec: 2.5, endSec: 5.2, text: SAMPLE_CUES[1].text },
  ];
  const bilingual = buildBilingualCues(SAMPLE_CUES.slice(0, 2), translated);
  assert.equal(bilingual[0].text, 'Hola a todos.\nHello everyone and welcome back.');
  assert.equal(bilingual[1].text, SAMPLE_CUES[1].text);
});

test('buildTranslatedSubtitleFilename formats standard and bilingual filenames cleanly', () => {
  assert.equal(
    buildTranslatedSubtitleFilename('My Demo Video', 'en', 'es', 'srt', false),
    'My Demo Video (es).srt'
  );
  assert.equal(
    buildTranslatedSubtitleFilename('My Demo Video', 'en', 'ja', 'vtt', true),
    'My Demo Video (ja+en bilingual).vtt'
  );
});
