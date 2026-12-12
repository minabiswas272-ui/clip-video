import { GoogleGenAI } from '@google/genai';
import {
  CircuitBreaker,
  callWithTimeout,
  withRetry,
  type CircuitBreakerSnapshot,
} from './resilience.ts';

/**
 * Pooled Gemini & Decisions API client manager wrapped with circuit breakers,
 * exponential backoff retries for transient upstream faults, and hard timeout guards.
 */

const USER_AGENT_HEADERS = { 'User-Agent': 'aistudio-build' };

let cachedApiKey: string | null = null;
let cachedGeminiClient: GoogleGenAI | null = null;
let cachedDecisionsClient: GoogleGenAI | null = null;

export const geminiCircuitBreaker = new CircuitBreaker({
  name: 'gemini-api',
  failureThreshold: 5,
  resetTimeoutMs: 30_000,
});

export const decisionsCircuitBreaker = new CircuitBreaker({
  name: 'decisions-api',
  failureThreshold: 5,
  resetTimeoutMs: 30_000,
});

function readApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

export function isGeminiConfigured(): boolean {
  return readApiKey() !== null;
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = readApiKey();
  if (!apiKey) return null;

  if (cachedGeminiClient && cachedApiKey === apiKey) {
    return cachedGeminiClient;
  }

  cachedApiKey = apiKey;
  cachedGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: USER_AGENT_HEADERS,
    },
  });
  // Invalidate decisions client if key rotated
  cachedDecisionsClient = null;
  return cachedGeminiClient;
}

export function getDecisionsClient(): GoogleGenAI | null {
  const apiKey = readApiKey();
  if (!apiKey) return null;

  if (cachedDecisionsClient && cachedApiKey === apiKey) {
    return cachedDecisionsClient;
  }

  cachedApiKey = apiKey;
  cachedDecisionsClient = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: USER_AGENT_HEADERS,
    },
  });
  cachedGeminiClient = null;
  return cachedDecisionsClient;
}

export async function executeGeminiCall<T>(
  label: string,
  fn: (client: GoogleGenAI) => Promise<T>,
  options?: { timeoutMs?: number; maxAttempts?: number }
): Promise<T> {
  const client = getGeminiClient();
  if (!client) {
    const err = new Error('AI service is not configured on the server.');
    (err as { status?: number }).status = 503;
    throw err;
  }

  const timeoutMs = options?.timeoutMs ?? 60_000;
  const maxAttempts = options?.maxAttempts ?? 2;

  return geminiCircuitBreaker.execute(() =>
    withRetry(
      () => callWithTimeout(label, timeoutMs, () => fn(client)),
      {
        maxAttempts,
        baseDelayMs: 400,
        maxDelayMs: 2_500,
      }
    )
  );
}

export async function executeDecisionsCall<T>(
  label: string,
  fn: (client: GoogleGenAI) => Promise<T>,
  options?: { timeoutMs?: number; maxAttempts?: number }
): Promise<T> {
  const client = getDecisionsClient();
  if (!client) {
    const err = new Error('Decisions API is not configured on the server.');
    (err as { status?: number }).status = 503;
    throw err;
  }

  const timeoutMs = options?.timeoutMs ?? 30_000;
  const maxAttempts = options?.maxAttempts ?? 2;

  return decisionsCircuitBreaker.execute(() =>
    withRetry(
      () => callWithTimeout(label, timeoutMs, () => fn(client)),
      {
        maxAttempts,
        baseDelayMs: 350,
        maxDelayMs: 2_000,
      }
    )
  );
}

export function getAiServiceStatus(): {
  configured: boolean;
  circuits: {
    gemini: CircuitBreakerSnapshot;
    decisions: CircuitBreakerSnapshot;
  };
} {
  return {
    configured: isGeminiConfigured(),
    circuits: {
      gemini: geminiCircuitBreaker.getSnapshot(),
      decisions: decisionsCircuitBreaker.getSnapshot(),
    },
  };
}
