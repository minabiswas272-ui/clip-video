import { formatDuration, YOUTUBE_VIDEO_ID_REGEX } from './youtube';

export interface VideoChapterMarker {
  index: number;
  title: string;
  startSec: number;
  endSec: number | null;
  durationSec: number | null;
  startLabel: string;
  durationLabel: string | null;
  percentWidth: number;
}

export interface QuickJumpMarker {
  id: string;
  label: string;
  startSec: number;
  timeLabel: string;
}

const TIMESTAMP_PATTERN = '(?:\\d{1,2}:)?\\d{1,2}:\\d{2}';

export function parseChapterTimestampToSeconds(raw: string): number | null {
  const cleaned = raw.trim().replace(/^[\[(]+|[\])]+$/g, '');
  if (!cleaned) return null;
  const parts = cleaned.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  if (!parts.every((p) => /^\d{1,2}$/.test(p))) return null;

  const nums = parts.map(Number);
  if (parts.length === 2) {
    const [mins, secs] = nums;
    if (secs >= 60) return null;
    return mins * 60 + secs;
  }
  const [hours, mins, secs] = nums;
  if (mins >= 60 || secs >= 60) return null;
  return hours * 3600 + mins * 60 + secs;
}

export function formatChapterDuration(durationSec: number | null): string | null {
  if (durationSec === null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return null;
  }
  const total = Math.round(durationSec);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  if (mins > 0) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  return `${secs}s`;
}

function cleanChapterTitle(rawTitle: string): string {
  return rawTitle
    .replace(/^[\s\-–—|:•·.)\]]+/, '')
    .replace(/[\s\-–—|:•·(\[]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

interface RawChapterCandidate {
  startSec: number;
  title: string;
}

function extractCandidateFromLine(line: string): RawChapterCandidate | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 260) return null;

  // Strip common list prefixes like "1.", "01)", "-", "•", "*"
  const withoutBullet = trimmed.replace(/^(?:[-•*▪▸]|\d{1,2}[.)])\s+/, '');

  // Pattern A: Leading timestamp or range, e.g. "00:00 - 01:20 Intro", "[01:24] Verse 1", "0:00 — Setup"
  const leadingRangeRe = new RegExp(
    `^[\\[(]?(${TIMESTAMP_PATTERN})[\\])]?\\s*(?:[-–—~to]+\\s*[\\[(]?${TIMESTAMP_PATTERN}[\\])]?)?\\s*[-–—|:•·]*\\s*(.+)$`,
    'i'
  );
  const leadingMatch = leadingRangeRe.exec(withoutBullet);
  if (leadingMatch) {
    const startSec = parseChapterTimestampToSeconds(leadingMatch[1]);
    const title = cleanChapterTitle(leadingMatch[2]);
    if (startSec !== null && title.length >= 2 && !/^https?:\/\//i.test(title)) {
      return { startSec, title };
    }
  }

  // Pattern B: Trailing timestamp, e.g. "Intro - 0:00" or "Performance Test (04:15)"
  const trailingRe = new RegExp(
    `^(.+?)\\s*[-–—|:•·]*\\s*[\\[(]?(${TIMESTAMP_PATTERN})[\\])]?$`,
    'i'
  );
  const trailingMatch = trailingRe.exec(withoutBullet);
  if (trailingMatch) {
    const startSec = parseChapterTimestampToSeconds(trailingMatch[2]);
    const title = cleanChapterTitle(trailingMatch[1]);
    if (startSec !== null && title.length >= 2 && !/^https?:\/\//i.test(title)) {
      return { startSec, title };
    }
  }

  return null;
}

export function extractChaptersFromDescription(
  description: string | null | undefined,
  durationSeconds: number | null = null
): VideoChapterMarker[] {
  if (!description || typeof description !== 'string') {
    return [];
  }

  const lines = description.split(/\r?\n/);
  const candidates: RawChapterCandidate[] = [];

  for (const line of lines) {
    const parsed = extractCandidateFromLine(line);
    if (!parsed) continue;
    if (durationSeconds !== null && durationSeconds > 0 && parsed.startSec >= durationSeconds) {
      continue;
    }
    candidates.push(parsed);
  }

  if (candidates.length < 2) {
    return [];
  }

  // Sort ascending by startSec and deduplicate identical timestamps (keep first)
  candidates.sort((a, b) => a.startSec - b.startSec);
  const deduped: RawChapterCandidate[] = [];
  for (const item of candidates) {
    const prev = deduped[deduped.length - 1];
    if (!prev || item.startSec !== prev.startSec) {
      deduped.push(item);
    }
  }

  if (deduped.length < 2) {
    return [];
  }

  const capped = deduped.slice(0, 60);
  const inferredTotal =
    durationSeconds !== null && durationSeconds > 0
      ? durationSeconds
      : capped[capped.length - 1].startSec + 60;

  return capped.map((item, idx) => {
    const next = capped[idx + 1];
    const endSec = next
      ? next.startSec
      : durationSeconds !== null && durationSeconds > item.startSec
        ? durationSeconds
        : null;
    const durationSec = endSec !== null ? Math.max(0, endSec - item.startSec) : null;
    const percentWidth =
      durationSec !== null && inferredTotal > 0
        ? Math.max(1, Math.min(100, Number(((durationSec / inferredTotal) * 100).toFixed(2))))
        : Number((100 / capped.length).toFixed(2));

    return {
      index: idx + 1,
      title: item.title,
      startSec: item.startSec,
      endSec,
      durationSec,
      startLabel: formatDuration(item.startSec),
      durationLabel: formatChapterDuration(durationSec),
      percentWidth,
    };
  });
}

export function buildYouTubeTimestampUrl(videoId: string, startSec: number): string {
  const safeSec = Math.max(0, Math.floor(Number.isFinite(startSec) ? startSec : 0));
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    return 'https://www.youtube.com/';
  }
  return safeSec > 0
    ? `https://www.youtube.com/watch?v=${videoId}&t=${safeSec}s`
    : `https://www.youtube.com/watch?v=${videoId}`;
}

export function buildYouTubeEmbedUrl(
  videoId: string,
  startSec?: number | null,
  autoplay = false
): string {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    return 'about:blank';
  }
  const params = new URLSearchParams({ rel: '0' });
  if (autoplay) {
    params.set('autoplay', '1');
  }
  if (typeof startSec === 'number' && Number.isFinite(startSec) && startSec > 0) {
    params.set('start', String(Math.floor(startSec)));
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

export function buildQuickJumpMarkers(durationSeconds: number | null): QuickJumpMarker[] {
  if (!durationSeconds || !Number.isFinite(durationSeconds) || durationSeconds < 20) {
    return [
      { id: 'start', label: 'Start', startSec: 0, timeLabel: '0:00' },
    ];
  }

  const points: Array<{ id: string; label: string; ratio: number }> =
    durationSeconds >= 600
      ? [
          { id: 'start', label: 'Start', ratio: 0 },
          { id: 'p20', label: '20%', ratio: 0.2 },
          { id: 'p40', label: '40%', ratio: 0.4 },
          { id: 'p60', label: '60%', ratio: 0.6 },
          { id: 'p80', label: '80%', ratio: 0.8 },
        ]
      : [
          { id: 'start', label: 'Start', ratio: 0 },
          { id: 'p25', label: '25%', ratio: 0.25 },
          { id: 'p50', label: '50%', ratio: 0.5 },
          { id: 'p75', label: '75%', ratio: 0.75 },
        ];

  return points.map((pt) => {
    const startSec = Math.floor(durationSeconds * pt.ratio);
    return {
      id: pt.id,
      label: pt.label,
      startSec,
      timeLabel: formatDuration(startSec),
    };
  });
}

export function formatChaptersForClipboard(
  videoTitle: string,
  chapters: VideoChapterMarker[]
): string {
  const lines = chapters.map((ch) => `${ch.startLabel} ${ch.title}`);
  return `${videoTitle}\n\nChapters (${chapters.length}):\n${lines.join('\n')}`;
}

function decodeJsonStringLiteral(rawEscaped: string): string {
  try {
    return JSON.parse(`"${rawEscaped}"`) as string;
  } catch {
    return rawEscaped.replace(/\\u0026/g, '&').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
}

export function extractDurationSecondsFromYouTubeHtml(html: string): number | null {
  if (!html) return null;
  const lenMatch = /"lengthSeconds"\s*:\s*"(\d+)"/.exec(html);
  if (lenMatch?.[1]) {
    const num = Number(lenMatch[1]);
    if (Number.isFinite(num) && num > 0) return Math.floor(num);
  }
  const approxMatch = /"approxDurationMs"\s*:\s*"(\d+)"/.exec(html);
  if (approxMatch?.[1]) {
    const ms = Number(approxMatch[1]);
    if (Number.isFinite(ms) && ms > 0) return Math.floor(ms / 1000);
  }
  return null;
}

export function extractChaptersFromYouTubeHtml(
  html: string | null | undefined,
  durationSeconds: number | null = null
): VideoChapterMarker[] {
  if (!html || typeof html !== 'string') {
    return [];
  }

  const effectiveDuration = durationSeconds ?? extractDurationSecondsFromYouTubeHtml(html);
  const candidates: RawChapterCandidate[] = [];

  // 1. Official YouTube structured chapterRenderer objects
  const chapterRendererRe =
    /"chapterRenderer"\s*:\s*\{"title"\s*:\s*\{"simpleText"\s*:\s*"((?:[^"\\]|\\.)*)"\}\s*,\s*"timeRangeStartMillis"\s*:\s*(\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = chapterRendererRe.exec(html)) !== null && candidates.length < 100) {
    const title = cleanChapterTitle(decodeJsonStringLiteral(match[1]));
    const millis = Number(match[2]);
    if (title.length >= 1 && Number.isFinite(millis) && millis >= 0) {
      candidates.push({ startSec: Math.floor(millis / 1000), title });
    }
  }

  // 2. Fallback to macroMarkersListItemRenderer if chapterRenderer wasn't present
  if (candidates.length < 2) {
    const macroRe =
      /"macroMarkersListItemRenderer"\s*:\s*\{"title"\s*:\s*\{"simpleText"\s*:\s*"((?:[^"\\]|\\.)*)"\}\s*,\s*"timeDescription"\s*:\s*\{[^}]{0,300}?"simpleText"\s*:\s*"((?:\d{1,2}:)?\d{1,2}:\d{2})"/g;
    while ((match = macroRe.exec(html)) !== null && candidates.length < 100) {
      const title = cleanChapterTitle(decodeJsonStringLiteral(match[1]));
      const startSec = parseChapterTimestampToSeconds(match[2]);
      if (title.length >= 1 && startSec !== null) {
        candidates.push({ startSec, title });
      }
    }
  }

  // 3. Fallback to embedded shortDescription
  if (candidates.length < 2) {
    const descMatch = /"shortDescription"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(html);
    if (descMatch?.[1]) {
      return extractChaptersFromDescription(
        decodeJsonStringLiteral(descMatch[1]),
        effectiveDuration
      );
    }
    return [];
  }

  candidates.sort((a, b) => a.startSec - b.startSec);
  const deduped: RawChapterCandidate[] = [];
  for (const item of candidates) {
    const prev = deduped[deduped.length - 1];
    if (!prev || item.startSec !== prev.startSec) {
      deduped.push(item);
    }
  }

  if (deduped.length < 2) {
    return [];
  }

  const capped = deduped.slice(0, 60);
  const inferredTotal =
    effectiveDuration !== null && effectiveDuration > 0
      ? effectiveDuration
      : capped[capped.length - 1].startSec + 60;

  return capped.map((item, idx) => {
    const next = capped[idx + 1];
    const endSec = next
      ? next.startSec
      : effectiveDuration !== null && effectiveDuration > item.startSec
        ? effectiveDuration
        : null;
    const durationSec = endSec !== null ? Math.max(0, endSec - item.startSec) : null;
    const percentWidth =
      durationSec !== null && inferredTotal > 0
        ? Math.max(1, Math.min(100, Number(((durationSec / inferredTotal) * 100).toFixed(2))))
        : Number((100 / capped.length).toFixed(2));

    return {
      index: idx + 1,
      title: item.title,
      startSec: item.startSec,
      endSec,
      durationSec,
      startLabel: formatDuration(item.startSec),
      durationLabel: formatChapterDuration(durationSec),
      percentWidth,
    };
  });
}
