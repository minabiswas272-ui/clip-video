const MAX_ERROR_DEPTH = 4;
const MAX_ERROR_LENGTH = 400;

function truncateMessage(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_ERROR_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_ERROR_LENGTH - 1)}…`;
}

function tryParseJsonString(text: string): unknown {
  const trimmed = text.trim();
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  return null;
}

function isObjectCoercionString(text: string): boolean {
  return /^\[object\s+[^\]]+\]$/i.test(text) || /^object\s*,\s*object$/i.test(text);
}

function extractInternal(raw: unknown, depth: number): string | null {
  if (depth > MAX_ERROR_DEPTH || raw === null || raw === undefined) {
    return null;
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || isObjectCoercionString(trimmed)) return null;

    // Unwrap JSON-stringified API errors (e.g. Gemini SDK or Cloud proxy error bodies)
    const parsed = tryParseJsonString(trimmed);
    if (parsed !== null && typeof parsed === 'object') {
      const unwrapped = extractInternal(parsed, depth + 1);
      if (unwrapped) {
        return unwrapped;
      }
    }

    return truncateMessage(trimmed);
  }

  if (raw instanceof Error) {
    return extractInternal(raw.message, depth + 1);
  }

  if (Array.isArray(raw)) {
    for (const item of raw) {
      const candidate = extractInternal(item, depth + 1);
      if (candidate) return candidate;
    }
    return null;
  }

  if (typeof raw === 'object') {
    const record = raw as Record<string, unknown>;

    // Prefer nested error / message / detail / reason / error_description
    const candidateKeys = [
      'message',
      'error',
      'detail',
      'error_description',
      'errorMessage',
      'description',
      'reason',
      'statusText',
      'status',
    ];
    for (const key of candidateKeys) {
      if (key in record) {
        const extracted = extractInternal(record[key], depth + 1);
        if (extracted) {
          return extracted;
        }
      }
    }

    if (typeof record.code === 'number' || typeof record.code === 'string') {
      const codeStr = String(record.code).trim();
      if (codeStr && !isObjectCoercionString(codeStr)) {
        return `Request failed (error code ${codeStr}).`;
      }
    }
  }

  return null;
}

const SECRET_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  // Google / Firebase / Gemini API keys
  { pattern: /\bAIza[0-9A-Za-z_-]{20,}\b/g, replacement: '[REDACTED_KEY]' },
  // Common provider secret keys & OAuth tokens
  { pattern: /\b(?:sk|pk|rk)-(?:live|test|proj-)?[0-9A-Za-z_-]{16,}\b/g, replacement: '[REDACTED_KEY]' },
  { pattern: /\bgh[pousr]_[0-9A-Za-z]{20,}\b/g, replacement: '[REDACTED_KEY]' },
  { pattern: /\bya29\.[0-9A-Za-z._-]{20,}\b/g, replacement: '[REDACTED_TOKEN]' },
  // Authorization Bearer headers
  { pattern: /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, replacement: '$1[REDACTED]' },
  // Sensitive query parameters (e.g., ?key=..., &api_key=..., &token=...)
  {
    pattern: /([?&](?:key|api_key|apikey|token|access_token|secret|client_secret)=)[^&\s"'<>]+/gi,
    replacement: '$1[REDACTED]',
  },
];

/**
 * Redacts API keys, bearer tokens, and secret query parameters from any string
 * before displaying it in the UI or writing it to server logs.
 */
export function redactSensitiveValues(text: string): string {
  let sanitized = text;
  for (const { pattern, replacement } of SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, replacement);
  }
  return sanitized;
}

/**
 * Safely extracts a human-readable string from any error value or API payload
 * (plain strings, Google JSON `{ error: { code, message, status } }` objects,
 * JSON-stringified SDK errors, Error instances, or unknown values).
 *
 * Guarantees a non-empty string return value with sensitive keys/tokens redacted
 * so an object or secret can never be leaked into React JSX children or API responses.
 */
export function extractErrorMessage(raw: unknown, fallback: string): string {
  const extracted = extractInternal(raw, 0);
  if (extracted) {
    return redactSensitiveValues(extracted);
  }
  const safeFallback =
    typeof fallback === 'string' && fallback.trim().length > 0
      ? fallback.trim()
      : 'An unexpected error occurred.';
  return redactSensitiveValues(safeFallback);
}

/**
 * Coerces an unknown value to a safe display string, returning `fallback`
 * whenever the value is missing or a non-primitive object.
 */
export function toSafeString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || isObjectCoercionString(trimmed)) {
      return fallback;
    }
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}
