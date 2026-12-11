import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampNoulThreshold,
  DECISION_PRESETS,
  type DecisionItemEvaluation,
  parseDecisionEvaluationAnswers,
  sanitizeDecisionKey,
  sortDecisionBatchResults,
  validateAndBuildDecisionsQuestions,
} from './decisionStudio';

test('validateAndBuildDecisionsQuestions validates all built-in presets cleanly', () => {
  for (const preset of DECISION_PRESETS) {
    const res = validateAndBuildDecisionsQuestions([...preset.questions]);
    assert.equal(res.ok, true, `Preset ${preset.id} should be valid`);
    if (res.ok) {
      assert.equal(Object.keys(res.payload).length, preset.questions.length);
    }
  }
});

test('validateAndBuildDecisionsQuestions rejects invalid keys, duplicate keys, and bad option counts', () => {
  const badKey = validateAndBuildDecisionsQuestions([
    { key: 'bad key!', label: 'Bad', type: 'noul', instructions: 'Check?' },
  ]);
  assert.equal(badKey.ok, false);

  const dupKey = validateAndBuildDecisionsQuestions([
    { key: 'same_key', label: 'A', type: 'noul', instructions: 'One?' },
    { key: 'same_key', label: 'B', type: 'noul', instructions: 'Two?' },
  ]);
  assert.equal(dupKey.ok, false);

  const tooFewChoices = validateAndBuildDecisionsQuestions([
    {
      key: 'cat',
      label: 'Cat',
      type: 'choice',
      instructions: 'Pick one',
      options: [{ id: 'only_one', label: 'Only One', description: '' }],
    },
  ]);
  assert.equal(tooFewChoices.ok, false);

  const tooFewRubric = validateAndBuildDecisionsQuestions([
    {
      key: 'sev',
      label: 'Severity',
      type: 'score',
      instructions: 'Score it',
      rubricLevels: ['Only level'],
    },
  ]);
  assert.equal(tooFewRubric.ok, false);
});

test('clampNoulThreshold keeps thresholds strictly inside (0.01, 0.99)', () => {
  assert.equal(clampNoulThreshold(0.99), 0.95);
  assert.equal(clampNoulThreshold(0.01), 0.05);
  assert.equal(clampNoulThreshold(0.72), 0.72);
  assert.equal(clampNoulThreshold(undefined), 0.6);
});

test('parseDecisionEvaluationAnswers computes calibrated results and composite score', () => {
  const preset = DECISION_PRESETS[0];
  const parsed = parseDecisionEvaluationAnswers(
    {
      archive_4k_worthy: { type: 'noul', noul: 0.91, confidence: 0.91 },
      audio_only_suitable: { type: 'noul', noul: 0.14, confidence: 0.86 },
      content_lane: {
        type: 'choice',
        choice: 'education_reference',
        confidence: 0.88,
        probabilities: {
          education_reference: 0.88,
          audio_music: 0.04,
          product_review: 0.06,
          other: 0.02,
        },
      },
      reference_value: {
        type: 'score',
        score: 2.7,
        confidence: 0.82,
        probabilities: { '0': 0.02, '1': 0.05, '2': 0.16, '3': 0.77 },
        legend: {
          '0': 'Disposable clip',
          '1': 'Light overview',
          '2': 'Useful guide',
          '3': 'Comprehensive evergreen reference',
        },
      },
    },
    [...preset.questions]
  );

  assert.equal(parsed.answers.length, 4);
  assert.equal(parsed.gatesTotal, 2);
  assert.equal(parsed.gatesPassed, 1);
  assert.equal(parsed.primaryCategory, 'Education & Reference');
  assert.ok(parsed.compositeScore >= 65 && parsed.compositeScore <= 80);
  assert.equal(parsed.answers[3].type, 'score');
  if (parsed.answers[3].type === 'score') {
    assert.equal(parsed.answers[3].topLevelIndex, 3);
    assert.equal(parsed.answers[3].normalized, 0.9);
  }
});

test('sortDecisionBatchResults ranks evaluated items deterministically', () => {
  const base: DecisionItemEvaluation[] = [
    {
      id: 'low',
      label: 'Low',
      inputPreview: 'low',
      answers: [],
      compositeScore: 22,
      averageConfidence: 0.95,
      gatesPassed: 0,
      gatesTotal: 2,
      primaryCategory: 'Other',
      totalOutputTokens: 0,
    },
    {
      id: 'high',
      label: 'High',
      inputPreview: 'high',
      answers: [],
      compositeScore: 89,
      averageConfidence: 0.81,
      gatesPassed: 2,
      gatesTotal: 2,
      primaryCategory: 'Education',
      totalOutputTokens: 0,
    },
  ];

  assert.equal(sortDecisionBatchResults(base, 'composite_desc')[0].id, 'high');
  assert.equal(sortDecisionBatchResults(base, 'composite_asc')[0].id, 'low');
  assert.equal(sortDecisionBatchResults(base, 'confidence_desc')[0].id, 'low');
  assert.equal(sortDecisionBatchResults(base, 'gates_desc')[0].id, 'high');
  assert.equal(sanitizeDecisionKey('Needs Legal Sign-Off!'), 'needs_legal_sign-off');
});
