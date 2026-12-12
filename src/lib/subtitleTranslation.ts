import { type SubtitleCue, type SubtitleFormat, buildSubtitleFilename } from './subtitles';
import { sanitizeFilename } from './youtube';

export type SubtitleTranslationStyle = 'natural' | 'literal' | 'concise';

export interface TranslationLanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
  rtl?: boolean;
  quickPick?: boolean;
}

export interface TranslatedSubtitleTrack {
  languageCode: string;
  languageLabel: string;
  nativeLabel: string;
  rtl: boolean;
  style: SubtitleTranslationStyle;
  cues: SubtitleCue[];
  translatedCount: number;
  cached?: boolean;
}

export const MAX_TRANSLATE_CUES = 400;
export const MAX_CUE_TEXT_CHARS = 500;
export const MAX_TARGET_LANGUAGES_PER_REQUEST = 5;
export const TRANSLATION_CHUNK_SIZE = 50;

export const TRANSLATION_LANGUAGES: readonly TranslationLanguageOption[] = [
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', quickPick: true },
  { code: 'fr', label: 'French', nativeLabel: 'Français', quickPick: true },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch', quickPick: true },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', quickPick: true },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語', quickPick: true },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어', quickPick: true },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', quickPick: true },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', rtl: true, quickPick: true },
  { code: 'zh-CN', label: 'Chinese (Simplified)', nativeLabel: '简体中文' },
  { code: 'zh-TW', label: 'Chinese (Traditional)', nativeLabel: '繁體中文' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский' },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe' },
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt' },
  { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia' },
  { code: 'nl', label: 'Dutch', nativeLabel: 'Nederlands' },
  { code: 'pl', label: 'Polish', nativeLabel: 'Polski' },
  { code: 'en', label: 'English', nativeLabel: 'English' },
] as const;

const LANGUAGE_MAP = new Map<string, TranslationLanguageOption>(
  TRANSLATION_LANGUAGES.map((lang) => [lang.code.toLowerCase(), lang])
);

export function getTranslationLanguageInfo(code: string): TranslationLanguageOption | null {
  if (!code || typeof code !== 'string') return null;
  return LANGUAGE_MAP.get(code.trim().toLowerCase()) ?? null;
}

export function isSubtitleTranslationStyle(value: unknown): value is SubtitleTranslationStyle {
  return value === 'natural' || value === 'literal' || value === 'concise';
}

export interface ValidatedTranslationRequest {
  cues: SubtitleCue[];
  sourceLanguage: string;
  targetLanguages: TranslationLanguageOption[];
  style: SubtitleTranslationStyle;
  videoTitle: string;
}

export function validateTranslationRequestPayload(
  rawBody: unknown
): { ok: true; data: ValidatedTranslationRequest } | { ok: false; error: string } {
  if (!rawBody || typeof rawBody !== 'object') {
    return { ok: false, error: 'Invalid translation request payload.' };
  }

  const body = rawBody as {
    cues?: unknown;
    sourceLanguage?: unknown;
    targetLanguages?: unknown;
    style?: unknown;
    videoTitle?: unknown;
  };

  if (!Array.isArray(body.cues) || body.cues.length === 0) {
    return { ok: false, error: 'Provide at least one subtitle cue to translate.' };
  }

  if (body.cues.length > MAX_TRANSLATE_CUES) {
    return {
      ok: false,
      error: `Up to ${MAX_TRANSLATE_CUES} subtitle cues can be translated per request.`,
    };
  }

  const normalizedCues: SubtitleCue[] = [];
  for (const rawCue of body.cues) {
    if (!rawCue || typeof rawCue !== 'object') continue;
    const candidate = rawCue as { startSec?: unknown; endSec?: unknown; text?: unknown };
    const startSec =
      typeof candidate.startSec === 'number' && Number.isFinite(candidate.startSec) && candidate.startSec >= 0
        ? candidate.startSec
        : 0;
    const endSec =
      typeof candidate.endSec === 'number' && Number.isFinite(candidate.endSec) && candidate.endSec > startSec
        ? candidate.endSec
        : startSec + 2;
    const text =
      typeof candidate.text === 'string'
        ? candidate.text.replace(/\r\n/g, '\n').trim().slice(0, MAX_CUE_TEXT_CHARS)
        : '';
    if (text.length > 0) {
      normalizedCues.push({ startSec, endSec, text });
    }
  }

  if (normalizedCues.length === 0) {
    return { ok: false, error: 'Subtitle cues must contain non-empty text.' };
  }

  if (!Array.isArray(body.targetLanguages) || body.targetLanguages.length === 0) {
    return { ok: false, error: 'Select at least one target language for translation.' };
  }

  const dedupedTargets: TranslationLanguageOption[] = [];
  const seenCodes = new Set<string>();
  for (const rawCode of body.targetLanguages) {
    if (typeof rawCode !== 'string') continue;
    const info = getTranslationLanguageInfo(rawCode);
    if (!info) {
      return { ok: false, error: `Unsupported target language code: "${rawCode.slice(0, 24)}".` };
    }
    if (!seenCodes.has(info.code)) {
      seenCodes.add(info.code);
      dedupedTargets.push(info);
    }
  }

  if (dedupedTargets.length === 0) {
    return { ok: false, error: 'Select at least one supported target language.' };
  }

  if (dedupedTargets.length > MAX_TARGET_LANGUAGES_PER_REQUEST) {
    return {
      ok: false,
      error: `Translate up to ${MAX_TARGET_LANGUAGES_PER_REQUEST} target languages at a time.`,
    };
  }

  const style: SubtitleTranslationStyle = isSubtitleTranslationStyle(body.style)
    ? body.style
    : 'natural';

  const sourceLanguage =
    typeof body.sourceLanguage === 'string' && body.sourceLanguage.trim()
      ? body.sourceLanguage.trim().slice(0, 16)
      : 'auto';

  const videoTitle =
    typeof body.videoTitle === 'string' && body.videoTitle.trim()
      ? body.videoTitle.trim().slice(0, 180)
      : '';

  return {
    ok: true,
    data: {
      cues: normalizedCues,
      sourceLanguage,
      targetLanguages: dedupedTargets,
      style,
      videoTitle,
    },
  };
}

export interface IndexedCueChunkItem {
  index: number;
  text: string;
}

export function chunkCuesForTranslation(
  cues: SubtitleCue[],
  chunkSize = TRANSLATION_CHUNK_SIZE
): IndexedCueChunkItem[][] {
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const chunks: IndexedCueChunkItem[][] = [];

  for (let offset = 0; offset < cues.length; offset += safeSize) {
    const slice = cues.slice(offset, offset + safeSize);
    chunks.push(
      slice.map((cue, localIdx) => ({
        index: offset + localIdx,
        text: cue.text,
      }))
    );
  }

  return chunks;
}

export function parseTranslatedChunkJson(
  rawText: string | undefined
): Array<{ index: number; text: string }> {
  if (!rawText || typeof rawText !== 'string') return [];
  const unfenced = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(unfenced) as
      | { translations?: Array<{ index?: unknown; text?: unknown }> }
      | Array<{ index?: unknown; text?: unknown }>;
    const items = Array.isArray(parsed) ? parsed : parsed?.translations ?? [];
    const result: Array<{ index: number; text: string }> = [];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const idx = typeof item.index === 'number' && Number.isInteger(item.index) ? item.index : -1;
      const text = typeof item.text === 'string' ? item.text.replace(/\r\n/g, '\n').trim() : '';
      if (idx >= 0 && text.length > 0) {
        result.push({ index: idx, text });
      }
    }
    return result;
  } catch {
    return [];
  }
}

/**
 * Merges model translations back onto original cues, strictly preserving every original timestamp.
 */
export function mergeTranslatedCues(
  originalCues: SubtitleCue[],
  translatedEntries: Array<{ index: number; text: string }>
): { cues: SubtitleCue[]; translatedCount: number } {
  const byIndex = new Map<number, string>();
  for (const entry of translatedEntries) {
    if (
      Number.isInteger(entry.index) &&
      entry.index >= 0 &&
      entry.index < originalCues.length &&
      entry.text.trim().length > 0
    ) {
      byIndex.set(entry.index, entry.text.trim());
    }
  }

  let translatedCount = 0;
  const merged = originalCues.map((cue, idx) => {
    const translated = byIndex.get(idx);
    if (translated) {
      translatedCount += 1;
      return {
        startSec: cue.startSec,
        endSec: cue.endSec,
        text: translated,
      };
    }
    return {
      startSec: cue.startSec,
      endSec: cue.endSec,
      text: cue.text,
    };
  });

  return { cues: merged, translatedCount };
}

/**
 * Combines translated cues with original cues for dual-language (bilingual) viewing and SRT/VTT export.
 */
export function buildBilingualCues(
  originalCues: SubtitleCue[],
  translatedCues: SubtitleCue[]
): SubtitleCue[] {
  return translatedCues.map((translated, idx) => {
    const original = originalCues[idx];
    if (!original || original.text.trim() === translated.text.trim()) {
      return translated;
    }
    return {
      startSec: translated.startSec,
      endSec: translated.endSec,
      text: `${translated.text}\n${original.text}`,
    };
  });
}

export function buildTranslatedSubtitleFilename(
  title: string,
  sourceLang: string,
  targetLang: string,
  format: SubtitleFormat,
  bilingual = false
): string {
  if (!bilingual) {
    return buildSubtitleFilename(title, targetLang, format);
  }
  const safeSource = sourceLang.replace(/[^a-zA-Z0-9-]/g, '') || 'src';
  const safeTarget = targetLang.replace(/[^a-zA-Z0-9-]/g, '') || 'tr';
  return sanitizeFilename(`${title} (${safeTarget}+${safeSource} bilingual)`, format);
}
