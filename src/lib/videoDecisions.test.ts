import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVideoDecisionAnswers } from './videoDecisions';

test('parseVideoDecisionAnswers maps choice, noul, and score outputs cleanly', () => {
  const result = parseVideoDecisionAnswers({
    category: {
      type: 'choice',
      choice: 'music_audio',
      confidence: 0.94,
      probabilities: { music_audio: 0.94, entertainment_vlog: 0.06 },
    },
    recommended_format: {
      type: 'choice',
      choice: 'mp3_audio',
      confidence: 0.89,
    },
    is_audio_friendly: {
      type: 'noul',
      noul: 0.92,
      confidence: 0.92,
    },
    reference_depth: {
      type: 'score',
      score: 1.15,
      confidence: 0.78,
      probabilities: { '0': 0.15, '1': 0.65, '2': 0.15, '3': 0.05 },
      legend: {
        '0': 'Casual entertainment or clip',
        '1': 'Light commentary or overview',
        '2': 'Informative guide or analysis',
        '3': 'Deep reference or step-by-step tutorial',
      },
    },
  });

  assert.equal(result.category.label, 'Music & Audio');
  assert.equal(result.recommendedFormat.label, 'MP3 Audio Recommended');
  assert.equal(result.isAudioFriendly.verdict, 'Audio-Friendly');
  assert.equal(result.referenceDepth.topLabel, 'Light commentary or overview');
  assert.equal(result.referenceDepth.maxScore, 3);
});

test('parseVideoDecisionAnswers throws when answers are missing or incomplete', () => {
  assert.throws(
    () => parseVideoDecisionAnswers(undefined),
    /Decision model did not return evaluation answers/
  );
  assert.throws(
    () => parseVideoDecisionAnswers({ category: { type: 'choice', choice: 'other' } }),
    /Incomplete evaluation response/
  );
});
