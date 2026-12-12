import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { CircuitOpenError, QueueFullError, TimeoutError } from './resilience.ts';

/**
 * Core HTTP security, observability, and error-handling middleware for ClipVault backend.
 */

const SAFE_REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{8,64}$/;

const BLOCKED_STATIC_PATTERNS: RegExp[] = [
  /(^|\/)\.(?!well-known(\/|$))/i,
  /^\/server\.ts$/i,
  /^\/server(?:\/.*)?$/i,
  /^\/firestore\.rules$/i,
  /^\/firebase-blueprint\.json$/i,
  /^\/package(?:-lock)?\.json$/i,
  /^\/tsconfig\.json$/i,
  /^\/vite\.config\.ts$/i,
  /^\/metadata\.json$/i,
  /^\/\.env(?:\..*)?$/i,
  /\.map$/i,
];

const REDACT_SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]'],
  [/sk-[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]'],
  [/ghp_[0-9A-Za-z]{20,}/g, '[REDACTED_TOKEN]'],
  [/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]'],
  [/([?&](?:key|api_key|apikey|token|secret)=)[^&\s]+/gi, '$1[REDACTED]'],
  [/\/app\/applet[^\s)'"]*/g, '[INTERNAL_PATH]'],
];

export function resolveRequestId(incomingHeader: string | string[] | undefined): string {
  const candidate = Array.isArray(incomingHeader) ? incomingHeader[0] : incomingHeader;
  if (typeof candidate === 'string' && SAFE_REQUEST_ID_PATTERN.test(candidate.trim())) {
    return candidate.trim();
  }
  return randomUUID();
}

export function isBlockedStaticPath(rawPath: string): boolean {
  let decodedPath = rawPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    return true;
  }

  // Reject path traversal segments or null bytes
  if (decodedPath.includes('\0') || /(^|\/)\.\.(\/|$)/.test(decodedPath)) {
    return true;
  }

  // Allow Vite dev-mode pre-bundled ESM dependencies under /node_modules/.vite/ (except source maps)
  if (decodedPath.startsWith('/node_modules/.vite/') && !/\.map$/i.test(decodedPath)) {
    return false;
  }

  return BLOCKED_STATIC_PATTERNS.some((pattern) => pattern.test(decodedPath));
}

export function sanitizeErrorMessage(raw: unknown, fallback = 'Internal server error.'): string {
  const candidate =
    typeof raw === 'string'
      ? raw
      : raw instanceof Error
        ? raw.message
        : raw && typeof raw === 'object'
          ? typeof (raw as { message?: unknown }).message === 'string'
            ? ((raw as { message: string }).message)
            : typeof (raw as { error?: unknown }).error === 'string'
              ? ((raw as { error: string }).error)
              : ''
          : '';
  const trimmed = candidate.trim();
  if (!trimmed || /^\[object\s+[^\]]+\]$/i.test(trimmed) || /^object\s*,\s*object$/i.test(trimmed)) {
    return fallback;
  }

  let sanitized = trimmed;
  for (const [pattern, replacement] of REDACT_SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, replacement);
  }

  // Strip multi-line stack traces if accidentally embedded
  const firstLine = sanitized.split(/\r?\n/)[0]?.trim() || fallback;
  return firstLine.length > 320 ? `${firstLine.slice(0, 317)}...` : firstLine;
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const reqId = resolveRequestId(req.headers['x-request-id']);
  res.locals.requestId = reqId;
  res.locals.startedAt = Date.now();
  res.setHeader('X-Request-Id', reqId);
  next();
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'publickey-credentials-create=(self), publickey-credentials-get=(self), camera=(), microphone=(), geolocation=()'
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  next();
}

export function blockSensitiveFilesMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (isBlockedStaticPath(req.path)) {
    res.status(404).end();
    return;
  }
  next();
}

export function apiRequestLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }

  const startMs = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startMs;
    const status = res.statusCode;
    const cacheStatus = res.getHeader('X-Cache');
    const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info';

    const record = {
      level,
      ts: new Date().toISOString(),
      reqId: res.locals.requestId,
      method: req.method,
      path: req.path,
      status,
      durationMs,
      ...(typeof cacheStatus === 'string' ? { cache: cacheStatus } : {}),
    };

    if (level === 'error') {
      console.error(JSON.stringify(record));
    } else if (level === 'warn') {
      console.warn(JSON.stringify(record));
    } else {
      console.log(JSON.stringify(record));
    }
  });

  next();
}

export function apiNotFoundMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }

  res.status(404).json({
    error: `API route not found: ${req.method} ${req.path}`,
    code: 'NOT_FOUND',
    requestId: res.locals.requestId,
  });
}

export function apiErrorHandlerMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (res.headersSent) {
    return;
  }

  const requestId = res.locals.requestId as string | undefined;

  if (err instanceof CircuitOpenError) {
    const retryAfterSec = Math.max(1, Math.ceil(err.retryAfterMs / 1_000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(503).json({
      error: err.message,
      code: 'UPSTREAM_UNAVAILABLE',
      retryAfterSec,
      requestId,
    });
    return;
  }

  if (err instanceof QueueFullError) {
    res.setHeader('Retry-After', String(err.retryAfterSec));
    res.status(503).json({
      error: err.message,
      code: 'QUEUE_BUSY',
      retryAfterSec: err.retryAfterSec,
      requestId,
    });
    return;
  }

  if (err instanceof TimeoutError) {
    res.status(504).json({
      error: err.message,
      code: 'UPSTREAM_TIMEOUT',
      requestId,
    });
    return;
  }

  const anyErr = (err && typeof err === 'object' ? err : {}) as {
    type?: string;
    status?: number;
    statusCode?: number;
    message?: string;
  };

  if (anyErr.type === 'entity.too.large' || anyErr.status === 413) {
    res.status(413).json({
      error: 'Request payload exceeds the maximum allowed size for this endpoint.',
      code: 'PAYLOAD_TOO_LARGE',
      requestId,
    });
    return;
  }

  if (err instanceof SyntaxError && (anyErr.status === 400 || 'body' in anyErr)) {
    res.status(400).json({
      error: 'Malformed JSON request body.',
      code: 'INVALID_JSON',
      requestId,
    });
    return;
  }

  const status =
    typeof anyErr.status === 'number' && anyErr.status >= 400 && anyErr.status < 600
      ? anyErr.status
      : typeof anyErr.statusCode === 'number' && anyErr.statusCode >= 400 && anyErr.statusCode < 600
        ? anyErr.statusCode
        : 500;

  const safeMessage =
    status >= 500
      ? 'An unexpected server error occurred. Please try again.'
      : sanitizeErrorMessage(err, 'Invalid request.');

  if (status >= 500) {
    console.error(
      JSON.stringify({
        level: 'error',
        ts: new Date().toISOString(),
        reqId: requestId,
        path: req.path,
        error: sanitizeErrorMessage(err),
      })
    );
  }

  res.status(status).json({
    error: safeMessage,
    code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
    requestId,
  });
}
