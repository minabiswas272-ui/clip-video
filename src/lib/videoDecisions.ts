export const CATEGORY_LABELS = {
  education_tutorial: 'Education & Tutorial',
  music_audio: 'Music & Audio',
  tech_review: 'Tech & Reviews',
  entertainment_vlog: 'Entertainment & Vlogs',
  other: 'General / Other',
} as const;

export const FORMAT_LABELS = {
  mp4_video: 'MP4 Video Recommended',
  mp3_audio: 'MP3 Audio Recommended',
  either_format: 'MP4 or MP3 Suitable',
} as const;

export const REFERENCE_RUBRIC_CRITERIA = [
  'Casual entertainment or clip',
  'Light commentary or overview',
  'Informative guide or analysis',
  'Deep reference or step-by-step tutorial',
] as const;

export interface VideoDecisionAnalysis {
  category: {
    key: string;
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  recommendedFormat: {
    key: string;
    label: string;
    confidence: number;
  };
  isAudioFriendly: {
    probability: number;
    confidence: number;
    verdict: 'Audio-Friendly' | 'Visual-First';
  };
  referenceDepth: {
    score: number;
    maxScore: number;
    normalized: number;
    topLabel: string;
    confidence: number;
  };
}

export interface RawDecisionAnswers {
  category?: {
    type?: string;
    choice?: string;
    confidence?: number;
    probabilities?: Record<string, number>;
  };
  recommended_format?: {
    type?: string;
    choice?: string;
    confidence?: number;
  };
  is_audio_friendly?: {
    type?: string;
    noul?: number;
    confidence?: number;
  };
  reference_depth?: {
    type?: string;
    score?: number;
    confidence?: number;
    probabilities?: Record<string, number>;
    legend?: Record<string, string>;
  };
}

export function parseVideoDecisionAnswers(
  answers: RawDecisionAnswers | undefined
): VideoDecisionAnalysis {
  if (!answers || typeof answers !== 'object') {
    throw new Error('Decision model did not return evaluation answers.');
  }

  const cat = answers.category;
  const fmt = answers.recommended_format;
  const audio = answers.is_audio_friendly;
  const depth = answers.reference_depth;

  if (
    cat?.type !== 'choice' ||
    !cat.choice ||
    fmt?.type !== 'choice' ||
    !fmt.choice ||
    audio?.type !== 'noul' ||
    typeof audio.noul !== 'number' ||
    depth?.type !== 'score' ||
    typeof depth.score !== 'number'
  ) {
    throw new Error('Incomplete evaluation response returned by Decisions API.');
  }

  const categoryKey = cat.choice;
  const categoryLabel =
    CATEGORY_LABELS[categoryKey as keyof typeof CATEGORY_LABELS] ?? categoryKey;

  const formatKey = fmt.choice;
  const formatLabel =
    FORMAT_LABELS[formatKey as keyof typeof FORMAT_LABELS] ?? formatKey;

  const topDepthEntry = Object.entries(depth.probabilities ?? {}).sort(
    ([, a], [, b]) => b - a
  )[0]?.[0];
  const topDepthLabel =
    (topDepthEntry && depth.legend?.[topDepthEntry]) ||
    REFERENCE_RUBRIC_CRITERIA[
      Math.min(
        REFERENCE_RUBRIC_CRITERIA.length - 1,
        Math.max(0, Math.round(depth.score))
      )
    ];

  const maxScore = REFERENCE_RUBRIC_CRITERIA.length - 1;

  return {
    category: {
      key: categoryKey,
      label: categoryLabel,
      confidence: Number(cat.confidence ?? 0),
      probabilities: cat.probabilities ?? {},
    },
    recommendedFormat: {
      key: formatKey,
      label: formatLabel,
      confidence: Number(fmt.confidence ?? 0),
    },
    isAudioFriendly: {
      probability: audio.noul,
      confidence: Number(audio.confidence ?? Math.max(audio.noul, 1 - audio.noul)),
      verdict: audio.noul >= 0.55 ? 'Audio-Friendly' : 'Visual-First',
    },
    referenceDepth: {
      score: depth.score,
      maxScore,
      normalized: maxScore > 0 ? depth.score / maxScore : 0,
      topLabel: topDepthLabel,
      confidence: Number(depth.confidence ?? 0),
    },
  };
}
