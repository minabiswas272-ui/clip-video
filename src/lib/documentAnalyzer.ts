export interface SupportedDocumentSpec {
  extension: '.pdf' | '.docx' | '.xlsx' | '.pptx';
  shortLabel: 'PDF' | 'DOCX' | 'XLSX' | 'PPTX';
  displayName: string;
  mimeType: string;
}

export const SUPPORTED_DOCUMENT_SPECS: readonly SupportedDocumentSpec[] = [
  {
    extension: '.pdf',
    shortLabel: 'PDF',
    displayName: 'PDF Document',
    mimeType: 'application/pdf',
  },
  {
    extension: '.docx',
    shortLabel: 'DOCX',
    displayName: 'Word Document',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  {
    extension: '.xlsx',
    shortLabel: 'XLSX',
    displayName: 'Excel Spreadsheet',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  {
    extension: '.pptx',
    shortLabel: 'PPTX',
    displayName: 'PowerPoint Presentation',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
] as const;

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set<string>(
  SUPPORTED_DOCUMENT_SPECS.map((spec) => spec.mimeType)
);

export const DOCUMENT_ACCEPT_ATTRIBUTE = SUPPORTED_DOCUMENT_SPECS.map(
  (spec) => `${spec.extension},${spec.mimeType}`
).join(',');

export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024; // 20 MB hard cap
export const INLINE_DOCUMENT_THRESHOLD_BYTES = 12 * 1024 * 1024; // >12 MB uses Gemini Files API

export interface DocumentKeyPoint {
  heading: string;
  detail: string;
  reference: string | null;
}

export interface DocumentStructuredField {
  label: string;
  value: string;
  category: string;
}

export interface DocumentExtractedTable {
  title: string;
  columns: string[];
  rows: string[][];
}

export interface DocumentActionItem {
  task: string;
  owner: string | null;
  priority: 'high' | 'medium' | 'low';
}

export interface DocumentAnalysisResult {
  documentType: string;
  title: string;
  executiveSummary: string;
  keyPoints: DocumentKeyPoint[];
  structuredFields: DocumentStructuredField[];
  tables: DocumentExtractedTable[];
  actionItems: DocumentActionItem[];
  detectedUrls: string[];
  suggestedQuestions: string[];
}

export interface DocumentQaTurn {
  id: string;
  question: string;
  answer: string;
  citations: string[];
  createdAtMs: number;
}

export function sanitizeDocumentFileName(rawName: string): string {
  const base = rawName
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    ?.replace(/[\x00-\x1f\x7f<>:"|?*]/g, '')
    .trim();
  if (!base) return 'document.pdf';
  return base.slice(0, 140);
}

export function resolveDocumentSpec(
  fileName: string,
  providedMimeType?: string | null
): SupportedDocumentSpec | null {
  const cleanMime = (providedMimeType ?? '').split(';')[0].trim().toLowerCase();
  if (cleanMime) {
    const byMime = SUPPORTED_DOCUMENT_SPECS.find((spec) => spec.mimeType === cleanMime);
    if (byMime) {
      return byMime;
    }
  }

  const lowerName = fileName.trim().toLowerCase();
  const byExt = SUPPORTED_DOCUMENT_SPECS.find((spec) => lowerName.endsWith(spec.extension));
  return byExt ?? null;
}

export function verifyDocumentMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.byteLength < 4) {
    return false;
  }

  if (mimeType === 'application/pdf') {
    // Allow leading whitespace/BOM before %PDF-
    const scanLimit = Math.min(bytes.byteLength - 4, 64);
    for (let i = 0; i <= scanLimit; i += 1) {
      if (
        bytes[i] === 0x25 && // %
        bytes[i + 1] === 0x50 && // P
        bytes[i + 2] === 0x44 && // D
        bytes[i + 3] === 0x46 && // F
        bytes[i + 4] === 0x2d // -
      ) {
        return true;
      }
    }
    return false;
  }

  if (ALLOWED_DOCUMENT_MIME_TYPES.has(mimeType)) {
    // OOXML (.docx, .xlsx, .pptx) files are ZIP containers starting with PK\x03\x04 or PK\x05\x06
    const isPkHeader =
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06));
    return isPkHeader;
  }

  return false;
}

export function sanitizeExtractedHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatDocumentByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function parseDocumentAnalysisJson(rawText: string | undefined): DocumentAnalysisResult | null {
  if (!rawText || typeof rawText !== 'string') return null;

  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1] : trimmed;

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    const objectMatch = candidate.match(/\{[\s\S]*\}/);
    if (!objectMatch) return null;
    try {
      parsed = JSON.parse(objectMatch[0]);
    } catch {
      return null;
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  const executiveSummary =
    typeof record.executiveSummary === 'string' ? record.executiveSummary.trim() : '';
  if (!executiveSummary) {
    return null;
  }

  const documentType =
    typeof record.documentType === 'string' && record.documentType.trim()
      ? record.documentType.trim().slice(0, 80)
      : 'Document';
  const title =
    typeof record.title === 'string' && record.title.trim()
      ? record.title.trim().slice(0, 180)
      : 'Untitled Document';

  const keyPoints: DocumentKeyPoint[] = Array.isArray(record.keyPoints)
    ? record.keyPoints
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const p = item as Record<string, unknown>;
          const heading = typeof p.heading === 'string' ? p.heading.trim() : '';
          const detail = typeof p.detail === 'string' ? p.detail.trim() : '';
          if (!heading && !detail) return null;
          const refRaw = typeof p.reference === 'string' ? p.reference.trim() : '';
          return {
            heading: (heading || 'Key Point').slice(0, 140),
            detail: (detail || heading).slice(0, 600),
            reference: refRaw ? refRaw.slice(0, 80) : null,
          };
        })
        .filter((item): item is DocumentKeyPoint => item !== null)
        .slice(0, 12)
    : [];

  const structuredFields: DocumentStructuredField[] = Array.isArray(record.structuredFields)
    ? record.structuredFields
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const f = item as Record<string, unknown>;
          const label = typeof f.label === 'string' ? f.label.trim() : '';
          const value = typeof f.value === 'string' ? f.value.trim() : '';
          if (!label || !value) return null;
          const category =
            typeof f.category === 'string' && f.category.trim()
              ? f.category.trim().slice(0, 48)
              : 'General';
          return {
            label: label.slice(0, 100),
            value: value.slice(0, 240),
            category,
          };
        })
        .filter((item): item is DocumentStructuredField => item !== null)
        .slice(0, 20)
    : [];

  const tables: DocumentExtractedTable[] = Array.isArray(record.tables)
    ? record.tables
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const t = item as Record<string, unknown>;
          const columns = Array.isArray(t.columns)
            ? t.columns.map((c) => String(c ?? '').trim()).filter(Boolean).slice(0, 10)
            : [];
          const rows = Array.isArray(t.rows)
            ? t.rows
                .filter((r): r is unknown[] => Array.isArray(r))
                .map((r) => r.slice(0, columns.length || 10).map((cell) => String(cell ?? '').trim()))
                .filter((r) => r.some(Boolean))
                .slice(0, 25)
            : [];
          if (columns.length === 0 || rows.length === 0) return null;
          const tableTitle =
            typeof t.title === 'string' && t.title.trim()
              ? t.title.trim().slice(0, 120)
              : 'Extracted Table';
          return { title: tableTitle, columns, rows };
        })
        .filter((item): item is DocumentExtractedTable => item !== null)
        .slice(0, 4)
    : [];

  const actionItems: DocumentActionItem[] = Array.isArray(record.actionItems)
    ? record.actionItems
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const a = item as Record<string, unknown>;
          const task = typeof a.task === 'string' ? a.task.trim() : '';
          if (!task) return null;
          const rawPriority =
            typeof a.priority === 'string' ? a.priority.trim().toLowerCase() : 'medium';
          const priority: 'high' | 'medium' | 'low' =
            rawPriority === 'high' || rawPriority === 'low' ? rawPriority : 'medium';
          const ownerRaw = typeof a.owner === 'string' ? a.owner.trim() : '';
          return {
            task: task.slice(0, 280),
            owner: ownerRaw ? ownerRaw.slice(0, 80) : null,
            priority,
          };
        })
        .filter((item): item is DocumentActionItem => item !== null)
        .slice(0, 12)
    : [];

  const seenUrls = new Set<string>();
  const detectedUrls: string[] = Array.isArray(record.detectedUrls)
    ? record.detectedUrls
        .map((u) => (typeof u === 'string' ? sanitizeExtractedHttpUrl(u) : null))
        .filter((u): u is string => {
          if (!u || seenUrls.has(u)) return false;
          seenUrls.add(u);
          return true;
        })
        .slice(0, 12)
    : [];

  const suggestedQuestions: string[] = Array.isArray(record.suggestedQuestions)
    ? record.suggestedQuestions
        .map((q) => (typeof q === 'string' ? q.trim() : ''))
        .filter(Boolean)
        .slice(0, 5)
    : [];

  return {
    documentType,
    title,
    executiveSummary: executiveSummary.slice(0, 1600),
    keyPoints,
    structuredFields,
    tables,
    actionItems,
    detectedUrls,
    suggestedQuestions,
  };
}

export function buildDocumentSummaryForDecisions(
  fileName: string,
  analysis: DocumentAnalysisResult
): string {
  const lines: string[] = [
    `File: ${fileName}`,
    `Title: ${analysis.title} (${analysis.documentType})`,
    `Summary: ${analysis.executiveSummary}`,
  ];

  if (analysis.keyPoints.length > 0) {
    lines.push(
      'Key Points:\n' +
        analysis.keyPoints.map((kp) => `- ${kp.heading}: ${kp.detail}`).join('\n')
    );
  }

  if (analysis.structuredFields.length > 0) {
    lines.push(
      'Extracted Fields:\n' +
        analysis.structuredFields.map((f) => `- ${f.label}: ${f.value}`).join('\n')
    );
  }

  if (analysis.actionItems.length > 0) {
    lines.push(
      'Action Items:\n' +
        analysis.actionItems
          .map((a) => `- [${a.priority.toUpperCase()}] ${a.task}${a.owner ? ` (Owner: ${a.owner})` : ''}`)
          .join('\n')
    );
  }

  return lines.join('\n\n').slice(0, 12_000);
}

function escapePdfString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Generates a valid, spec-compliant minimal PDF 1.4 binary in memory so users can test
 * real PDF document analysis and Decisions API evaluation with one click.
 */
export function createSampleBriefPdfBytes(): Uint8Array {
  const lines = [
    'CLIPVAULT Q4 MEDIA PRODUCTION & ARCHIVE BRIEF',
    'Document ID: CV-2026-Q4-014 | Owner: Media Ops Team | Status: Pending Approval',
    '------------------------------------------------------------------------',
    '1. EXECUTIVE SUMMARY',
    'This brief outlines the Q4 4K video archival batch and subtitle localization plan.',
    'Total planned storage allocation is 4.8 TB across 36 educational master recordings.',
    'Off-peak archival transfers are scheduled between 01:00 and 05:00 local time.',
    ' ',
    '2. KEY PRODUCTION METRICS & DELIVERABLES',
    'Deliverable              | Format       | Bitrate   | Size    | Deadline',
    'Master Keynote Series    | 2160p MP4    | 28 Mbps   | 1.8 TB  | 2026-12-18',
    'Podcast Audio Masters    | 320k MP3     | 320 kbps  | 180 GB  | 2026-12-20',
    'Multilingual Subtitles   | SRT + VTT    | UTF-8     | 45 MB   | 2026-12-22',
    ' ',
    '3. COMPLIANCE & ACTION ITEMS',
    '- Verify music licensing clearance for all 12 keynote intros before upload (Legal, High).',
    '- Run Link Verify checks on external sponsor asset URLs (Security, High).',
    '- Queue overnight 4K downloads for off-peak bandwidth windows (Ops Lead, Medium).',
    '- Reference Video: https://www.youtube.com/watch?v=PkZNo7MFNFg',
  ];

  const streamLines: string[] = ['BT', '/F1 11 Tf', '48 750 Td', '16 TL'];
  lines.forEach((line, idx) => {
    const escaped = escapePdfString(line);
    if (idx === 0) {
      streamLines.push(`(${escaped}) Tj`);
    } else {
      streamLines.push(`T* (${escaped}) Tj`);
    }
  });
  streamLines.push('ET');
  const contentStream = streamLines.join('\n');

  const encoder = new TextEncoder();
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${encoder.encode(contentStream).byteLength} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).byteLength);
    pdf += obj;
  }

  const xrefStart = encoder.encode(pdf).byteLength;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return encoder.encode(pdf);
}
