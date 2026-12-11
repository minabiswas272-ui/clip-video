export type DecisionQuestionType = 'noul' | 'choice' | 'score';

export interface DecisionChoiceOption {
  id: string;
  label: string;
  description: string;
}

export interface DecisionQuestionConfig {
  key: string;
  label: string;
  type: DecisionQuestionType;
  instructions: string;
  /** Strictly inside (0.01, 0.99) for noul gates */
  passThreshold?: number;
  trueDescription?: string;
  falseDescription?: string;
  /** 2 to 25 option entries for choice questions */
  options?: DecisionChoiceOption[];
  /** 2 to 10 ordered rubric level descriptions (lowest first) for score questions */
  rubricLevels?: string[];
}

export interface DecisionPreset {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  sampleSingleInput: string;
  sampleBatchItems: Array<{ label: string; text: string }>;
  questions: DecisionQuestionConfig[];
}

export interface DecisionNoulResult {
  key: string;
  label: string;
  type: 'noul';
  probability: number;
  confidence: number;
  passThreshold: number;
  passed: boolean;
}

export interface DecisionChoiceResult {
  key: string;
  label: string;
  type: 'choice';
  choice: string;
  choiceLabel: string;
  confidence: number;
  probabilities: Array<{ id: string; label: string; probability: number }>;
}

export interface DecisionScoreResult {
  key: string;
  label: string;
  type: 'score';
  score: number;
  maxScore: number;
  normalized: number;
  confidence: number;
  topLevelIndex: number;
  topLevelLabel: string;
  levels: Array<{ index: number; label: string; probability: number }>;
}

export type DecisionAnswerResult =
  | DecisionNoulResult
  | DecisionChoiceResult
  | DecisionScoreResult;

export interface DecisionItemEvaluation {
  id: string;
  label: string;
  inputPreview: string;
  answers: DecisionAnswerResult[];
  compositeScore: number; // 0..100 for deterministic sorting
  averageConfidence: number; // 0..1
  gatesPassed: number;
  gatesTotal: number;
  primaryCategory: string | null;
  totalOutputTokens: number;
}

export type DecisionBatchSortBy = 'composite_desc' | 'composite_asc' | 'confidence_desc' | 'gates_desc';

export const DECISION_KEY_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
export const MAX_DECISION_QUESTIONS = 20;
export const MAX_DECISION_BATCH_ITEMS = 10;
export const MAX_DECISION_PDF_BYTES = 10 * 1024 * 1024; // 10 MB PDF limit for Decisions API

export const DECISION_PRESETS: readonly DecisionPreset[] = [
  {
    id: 'media_triage',
    name: 'Media & Video Intake Triage',
    shortLabel: 'Media Triage',
    description: 'Gate download readiness, classify content category, and score reference depth on a 4-level rubric.',
    sampleSingleInput:
      'Title: Complete 3-Hour TypeScript Systems Architecture Masterclass (4K 60fps)\nChannel: Systems Engineering Lab\nNotes: Full live-coded walkthrough covering event loops, stream backpressure, and memory profiling with 14 chapter markers and downloadable starter repo.',
    sampleBatchItems: [
      {
        label: 'TypeScript 4K Masterclass',
        text: 'Complete 3-hour TypeScript systems architecture masterclass with 14 chapters, diagrams, and code walkthroughs.',
      },
      {
        label: 'Lo-Fi Study Beats Mix',
        text: '2-hour instrumental lo-fi hip hop stream for focus and coding. Static looping background artwork, pure audio.',
      },
      {
        label: 'Phone Camera Unbox Clip',
        text: '45-second vertical short unboxing a new smartphone with background music and no spoken review.',
      },
      {
        label: 'FFmpeg Muxing Deep Dive',
        text: 'Technical documentary and step-by-step reference guide on H.264/AV1 encoding pipelines and lossless audio remuxing.',
      },
    ],
    questions: [
      {
        key: 'archive_4k_worthy',
        label: '4K Archive Worthy',
        type: 'noul',
        instructions:
          'Does this item warrant high-resolution 4K/1080p video archival rather than low-bandwidth or audio-only saving?',
        passThreshold: 0.6,
        trueDescription: 'High visual detail, tutorials, technical diagrams, or flagship footage worth preserving in HD/4K.',
        falseDescription: 'Audio-only, static visuals, or short disposable clips that do not need 4K video.',
      },
      {
        key: 'audio_only_suitable',
        label: 'Audio-Only Suitable',
        type: 'noul',
        instructions: 'Can a listener get the primary value from audio alone without watching the screen?',
        passThreshold: 0.55,
        trueDescription: 'Music, podcasts, interviews, or spoken lectures that work well as MP3/M4A.',
        falseDescription: 'Visual demonstrations, code screens, or cinematography where video is essential.',
      },
      {
        key: 'content_lane',
        label: 'Content Category',
        type: 'choice',
        instructions: 'Which primary library folder should this item be sorted into?',
        options: [
          {
            id: 'education_reference',
            label: 'Education & Reference',
            description: 'Courses, tutorials, engineering deep dives, or technical guides.',
          },
          {
            id: 'audio_music',
            label: 'Music & Podcasts',
            description: 'Songs, mixes, live sessions, ambient audio, or podcasts.',
          },
          {
            id: 'product_review',
            label: 'Reviews & Demos',
            description: 'Hardware tests, product demos, unboxings, or benchmarks.',
          },
          {
            id: 'other',
            label: 'General / Other',
            description: 'Clips, entertainment, or anything outside the categories above.',
          },
        ],
      },
      {
        key: 'reference_value',
        label: 'Reference Depth Rubric',
        type: 'score',
        instructions: 'Rate the long-term informational and reference value of this item on the ordered rubric.',
        rubricLevels: [
          'Disposable clip with minimal lasting reference value',
          'Light overview or casual entertainment',
          'Useful guide, structured analysis, or curated session',
          'Comprehensive evergreen reference or deep technical course',
        ],
      },
    ],
  },
  {
    id: 'document_review',
    name: 'Document & Brief Review Gate',
    shortLabel: 'Document Gate',
    description: 'Screen PDFs, briefs, and proposals for action items, compliance risks, department routing, and urgency.',
    sampleSingleInput:
      'Q4 Media Production Brief (CV-2026-Q4-014): Requests 4.8 TB archival storage allocation for 36 master videos. Flags unresolved music licensing clearance for 12 keynote intros due December 18 and sponsor URL verification.',
    sampleBatchItems: [
      {
        label: 'Music Licensing Blocker Brief',
        text: 'Urgent legal memo: 12 keynote intros contain uncleared third-party audio tracks scheduled for public release on Friday. Legal sign-off required immediately.',
      },
      {
        label: 'Monthly Newsletter Draft',
        text: 'Internal team recap celebrating Q3 milestones, upcoming team lunch poll, and optional reading links. No deadlines or budget changes.',
      },
      {
        label: 'CDN Bandwidth Invoice Audit',
        text: 'Finance review showing 42% spike in 4K egress bandwidth costs ($14,200 over budget) requiring off-peak scheduling policy approval by next week.',
      },
    ],
    questions: [
      {
        key: 'requires_immediate_action',
        label: 'Action Required',
        type: 'noul',
        instructions: 'Does this document require concrete follow-up action, approval, or remediation from a team member?',
        passThreshold: 0.6,
        trueDescription: 'Contains deadlines, approvals, unresolved blockers, or explicit tasks.',
        falseDescription: 'Purely informational update or FYI note with no required action.',
      },
      {
        key: 'compliance_or_budget_risk',
        label: 'Risk / Compliance Flag',
        type: 'noul',
        instructions: 'Does this document mention legal, licensing, security, compliance, or budget risk?',
        passThreshold: 0.55,
        trueDescription: 'Mentions licensing issues, legal review, security risks, or significant cost overruns.',
        falseDescription: 'Routine operational or creative content with no legal, security, or budget risk.',
      },
      {
        key: 'routing_department',
        label: 'Routing Department',
        type: 'choice',
        instructions: 'Which department should own the next step for this document?',
        options: [
          {
            id: 'legal_compliance',
            label: 'Legal & Compliance',
            description: 'Licensing, contracts, copyright clearance, or policy governance.',
          },
          {
            id: 'media_operations',
            label: 'Media Operations',
            description: 'Video encoding, storage, archival schedules, and delivery pipelines.',
          },
          {
            id: 'finance_procurement',
            label: 'Finance & Budget',
            description: 'Invoices, bandwidth spend, vendor quotes, or budget approvals.',
          },
          {
            id: 'other',
            label: 'General / Other',
            description: 'General communications or teams outside the departments above.',
          },
        ],
      },
      {
        key: 'urgency_impact',
        label: 'Urgency & Impact Rubric',
        type: 'score',
        instructions: 'Score the urgency and operational impact of this document from lowest to highest.',
        rubricLevels: [
          'Informational only, no time sensitivity',
          'Routine follow-up within the next month',
          'Important operational priority needed this week',
          'Critical blocker with imminent deadline or legal/financial exposure',
        ],
      },
    ],
  },
  {
    id: 'submission_quality',
    name: 'Submission & Priority Scorer',
    shortLabel: 'Priority Scorer',
    description: 'Triage incoming requests, tickets, or content pitches with calibrated routing and severity scoring.',
    sampleSingleInput:
      'Support Request #419: Batch playlist export times out when queuing more than 40 4K videos on Safari, but Chrome completes cleanly. User needs overnight scheduling enabled before Monday broadcast.',
    sampleBatchItems: [
      {
        label: 'Safari Batch Timeout Bug',
        text: 'Batch playlist export fails on Safari for 40+ videos; Chrome works as a workaround. Needed before Monday.',
      },
      {
        label: 'Complete Login Outage',
        text: 'Production sign-in fails with HTTP 500 for all enterprise users across every browser with no workaround.',
      },
      {
        label: 'Tooltip Alignment Polish',
        text: 'Minor 2px vertical misalignment on the copy-link tooltip hover label on ultrawide monitors.',
      },
    ],
    questions: [
      {
        key: 'has_workaround',
        label: 'Workaround Available',
        type: 'noul',
        instructions: 'Does the report indicate that a viable workaround currently exists?',
        passThreshold: 0.6,
        trueDescription: 'User can complete the task via another browser, format, or manual step.',
        falseDescription: 'Task is completely blocked with no workaround mentioned.',
      },
      {
        key: 'triage_queue',
        label: 'Triage Queue',
        type: 'choice',
        instructions: 'Which queue should this submission be routed to?',
        options: [
          {
            id: 'incident_p0',
            label: 'Incident Response',
            description: 'Outages, broken authentication, or data loss.',
          },
          {
            id: 'engineering_bug',
            label: 'Engineering Bug',
            description: 'Reproducible defects, browser issues, or timeouts.',
          },
          {
            id: 'ui_polish',
            label: 'Design & UI Polish',
            description: 'Visual spacing, copy tweaks, or minor cosmetic refinements.',
          },
          {
            id: 'other',
            label: 'General / Other',
            description: 'Feature ideas, questions, or anything outside the above.',
          },
        ],
      },
      {
        key: 'severity_rubric',
        label: 'Severity Rubric',
        type: 'score',
        instructions: 'How severe is this issue for the user?',
        rubricLevels: [
          'Cosmetic: appearance only with no lost functionality',
          'Minor friction: slight inconvenience but workflow succeeds',
          'Workaround available: a task fails in one path, but another way works',
          'Fully blocked: critical workflow fails with no workaround',
        ],
      },
    ],
  },
] as const;

export function sanitizeDecisionKey(raw: string, fallback = 'question_1'): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (!cleaned || !DECISION_KEY_REGEX.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

export function clampNoulThreshold(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0.6;
  }
  return Math.min(0.95, Math.max(0.05, Number(value.toFixed(2))));
}

export interface SdkDecisionQuestionPayload {
  type: DecisionQuestionType;
  instructions: string;
  criteria?:
    | { true_description?: string; false_description?: string }
    | Record<string, string>
    | string[];
}

export function validateAndBuildDecisionsQuestions(
  questions: DecisionQuestionConfig[]
): { ok: true; payload: Record<string, SdkDecisionQuestionPayload>; normalized: DecisionQuestionConfig[] } | { ok: false; error: string } {
  if (!Array.isArray(questions) || questions.length === 0) {
    return { ok: false, error: 'Add at least one decision question (Yes/No, Choice, or Rubric Score).' };
  }
  if (questions.length > MAX_DECISION_QUESTIONS) {
    return { ok: false, error: `A maximum of ${MAX_DECISION_QUESTIONS} questions can be evaluated per request.` };
  }

  const payload: Record<string, SdkDecisionQuestionPayload> = {};
  const normalized: DecisionQuestionConfig[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    if (!q || typeof q !== 'object') {
      return { ok: false, error: `Question #${i + 1} is invalid.` };
    }

    const key = typeof q.key === 'string' ? q.key.trim() : '';
    if (!DECISION_KEY_REGEX.test(key)) {
      return {
        ok: false,
        error: `Question key "${key || `#${i + 1}`}" must use only letters, numbers, underscores, or hyphens (1-64 chars).`,
      };
    }
    if (seenKeys.has(key)) {
      return { ok: false, error: `Duplicate question key "${key}". Each question must have a unique key.` };
    }
    seenKeys.add(key);

    const instructions = typeof q.instructions === 'string' ? q.instructions.trim() : '';
    if (!instructions) {
      return { ok: false, error: `Question "${q.label || key}" requires non-empty instructions.` };
    }

    const label =
      typeof q.label === 'string' && q.label.trim() ? q.label.trim().slice(0, 80) : key;

    if (q.type === 'noul') {
      const trueDesc = typeof q.trueDescription === 'string' ? q.trueDescription.trim() : '';
      const falseDesc = typeof q.falseDescription === 'string' ? q.falseDescription.trim() : '';
      const criteria =
        trueDesc || falseDesc
          ? {
              ...(trueDesc ? { true_description: trueDesc.slice(0, 300) } : {}),
              ...(falseDesc ? { false_description: falseDesc.slice(0, 300) } : {}),
            }
          : undefined;
      payload[key] = {
        type: 'noul',
        instructions: instructions.slice(0, 600),
        ...(criteria ? { criteria } : {}),
      };
      normalized.push({
        key,
        label,
        type: 'noul',
        instructions: instructions.slice(0, 600),
        passThreshold: clampNoulThreshold(q.passThreshold),
        trueDescription: trueDesc || undefined,
        falseDescription: falseDesc || undefined,
      });
      continue;
    }

    if (q.type === 'choice') {
      const options = Array.isArray(q.options) ? q.options : [];
      if (options.length < 2 || options.length > 25) {
        return {
          ok: false,
          error: `Choice question "${label}" must define between 2 and 25 options.`,
        };
      }
      const criteriaMap: Record<string, string> = {};
      const cleanOptions: DecisionChoiceOption[] = [];
      for (const opt of options) {
        const optId = typeof opt?.id === 'string' ? opt.id.trim() : '';
        if (!DECISION_KEY_REGEX.test(optId)) {
          return {
            ok: false,
            error: `Option ID "${optId}" in "${label}" must match [A-Za-z0-9_-]{1,64}.`,
          };
        }
        if (optId in criteriaMap) {
          return {
            ok: false,
            error: `Duplicate option ID "${optId}" in choice question "${label}".`,
          };
        }
        const desc = typeof opt.description === 'string' ? opt.description.trim().slice(0, 300) : '';
        criteriaMap[optId] = desc;
        cleanOptions.push({
          id: optId,
          label:
            typeof opt.label === 'string' && opt.label.trim()
              ? opt.label.trim().slice(0, 64)
              : optId,
          description: desc,
        });
      }

      payload[key] = {
        type: 'choice',
        instructions: instructions.slice(0, 600),
        criteria: criteriaMap,
      };
      normalized.push({
        key,
        label,
        type: 'choice',
        instructions: instructions.slice(0, 600),
        options: cleanOptions,
      });
      continue;
    }

    if (q.type === 'score') {
      const levels = Array.isArray(q.rubricLevels)
        ? q.rubricLevels.map((l) => (typeof l === 'string' ? l.trim() : '')).filter(Boolean)
        : [];
      if (levels.length < 2 || levels.length > 10) {
        return {
          ok: false,
          error: `Rubric score question "${label}" must define between 2 and 10 non-empty levels (lowest first).`,
        };
      }
      const cleanLevels = levels.map((l) => l.slice(0, 260));
      payload[key] = {
        type: 'score',
        instructions: instructions.slice(0, 600),
        criteria: cleanLevels,
      };
      normalized.push({
        key,
        label,
        type: 'score',
        instructions: instructions.slice(0, 600),
        rubricLevels: cleanLevels,
      });
      continue;
    }

    return { ok: false, error: `Unsupported question type for "${label}".` };
  }

  return { ok: true, payload, normalized };
}

export type RawGenericDecisionAnswers = Record<
  string,
  | {
      type?: string;
      noul?: number;
      choice?: string;
      score?: number;
      confidence?: number;
      probabilities?: Record<string, number>;
      legend?: Record<string, string>;
    }
  | undefined
>;

export function parseDecisionEvaluationAnswers(
  rawAnswers: RawGenericDecisionAnswers | undefined,
  questions: DecisionQuestionConfig[]
): {
  answers: DecisionAnswerResult[];
  compositeScore: number;
  averageConfidence: number;
  gatesPassed: number;
  gatesTotal: number;
  primaryCategory: string | null;
} {
  if (!rawAnswers || typeof rawAnswers !== 'object') {
    throw new Error('Decisions API did not return evaluation answers.');
  }

  const answers: DecisionAnswerResult[] = [];
  const scoreComponents: number[] = [];
  const confidences: number[] = [];
  let gatesPassed = 0;
  let gatesTotal = 0;
  let primaryCategory: string | null = null;

  for (const q of questions) {
    const raw = rawAnswers[q.key];
    if (!raw || raw.type !== q.type) {
      throw new Error(`Missing or mismatched answer for question "${q.label}".`);
    }

    if (q.type === 'noul') {
      if (typeof raw.noul !== 'number' || !Number.isFinite(raw.noul)) {
        throw new Error(`Invalid noul probability for "${q.label}".`);
      }
      const threshold = clampNoulThreshold(q.passThreshold);
      const confidence =
        typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)
          ? raw.confidence
          : Math.max(raw.noul, 1 - raw.noul);
      const passed = raw.noul >= threshold;
      gatesTotal += 1;
      if (passed) gatesPassed += 1;
      confidences.push(confidence);
      scoreComponents.push(raw.noul);
      answers.push({
        key: q.key,
        label: q.label,
        type: 'noul',
        probability: raw.noul,
        confidence,
        passThreshold: threshold,
        passed,
      });
      continue;
    }

    if (q.type === 'choice') {
      if (typeof raw.choice !== 'string' || !raw.choice) {
        throw new Error(`Invalid choice answer for "${q.label}".`);
      }
      const optionLabelMap = new Map((q.options ?? []).map((opt) => [opt.id, opt.label]));
      const choiceLabel = optionLabelMap.get(raw.choice) ?? raw.choice;
      const confidence =
        typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)
          ? raw.confidence
          : 0;
      const probabilities = Object.entries(raw.probabilities ?? {})
        .map(([id, probability]) => ({
          id,
          label: optionLabelMap.get(id) ?? id,
          probability: Number(probability ?? 0),
        }))
        .sort((a, b) => b.probability - a.probability);

      if (!primaryCategory) {
        primaryCategory = choiceLabel;
      }
      confidences.push(confidence);
      answers.push({
        key: q.key,
        label: q.label,
        type: 'choice',
        choice: raw.choice,
        choiceLabel,
        confidence,
        probabilities,
      });
      continue;
    }

    if (q.type === 'score') {
      if (typeof raw.score !== 'number' || !Number.isFinite(raw.score)) {
        throw new Error(`Invalid score answer for "${q.label}".`);
      }
      const rubric = q.rubricLevels ?? [];
      const maxScore = Math.max(1, rubric.length - 1);
      const normalized = Math.min(1, Math.max(0, raw.score / maxScore));
      const confidence =
        typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)
          ? raw.confidence
          : 0;

      const levels = rubric.map((levelLabel, idx) => ({
        index: idx,
        label: raw.legend?.[String(idx)] || levelLabel,
        probability: Number(raw.probabilities?.[String(idx)] ?? 0),
      }));

      const topLevel = [...levels].sort((a, b) => b.probability - a.probability)[0] ?? {
        index: Math.min(rubric.length - 1, Math.max(0, Math.round(raw.score))),
        label:
          rubric[Math.min(rubric.length - 1, Math.max(0, Math.round(raw.score)))] ??
          String(raw.score),
      };

      confidences.push(confidence);
      // Weight rubric score strongly in composite ranking
      scoreComponents.push(normalized, normalized);
      answers.push({
        key: q.key,
        label: q.label,
        type: 'score',
        score: raw.score,
        maxScore,
        normalized,
        confidence,
        topLevelIndex: topLevel.index,
        topLevelLabel: topLevel.label,
        levels,
      });
    }
  }

  const averageConfidence =
    confidences.length > 0
      ? confidences.reduce((sum, c) => sum + c, 0) / confidences.length
      : 0;

  const compositeScore =
    scoreComponents.length > 0
      ? Math.round(
          (scoreComponents.reduce((sum, v) => sum + v, 0) / scoreComponents.length) * 100
        )
      : Math.round(averageConfidence * 100);

  return {
    answers,
    compositeScore,
    averageConfidence,
    gatesPassed,
    gatesTotal,
    primaryCategory,
  };
}

export function sortDecisionBatchResults(
  items: DecisionItemEvaluation[],
  sortBy: DecisionBatchSortBy
): DecisionItemEvaluation[] {
  return [...items].sort((a, b) => {
    if (sortBy === 'composite_asc') {
      return a.compositeScore - b.compositeScore || b.averageConfidence - a.averageConfidence;
    }
    if (sortBy === 'confidence_desc') {
      return b.averageConfidence - a.averageConfidence || b.compositeScore - a.compositeScore;
    }
    if (sortBy === 'gates_desc') {
      const aRatio = a.gatesTotal > 0 ? a.gatesPassed / a.gatesTotal : 0;
      const bRatio = b.gatesTotal > 0 ? b.gatesPassed / b.gatesTotal : 0;
      return bRatio - aRatio || b.compositeScore - a.compositeScore;
    }
    return b.compositeScore - a.compositeScore || b.averageConfidence - a.averageConfidence;
  });
}
