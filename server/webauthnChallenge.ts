import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

/**
 * Single-use cryptographic WebAuthn challenge store & clientDataJSON verifier
 * backing ClipVault's Fingerprint and Face Lock platform authenticators.
 */

export type WebAuthnFlowType = 'register' | 'authenticate';

export interface IssuedWebAuthnChallenge {
  challengeId: string;
  challenge: string; // base64url 32-byte random nonce
  flow: WebAuthnFlowType;
  expiresAt: number;
}

interface StoredChallenge {
  challenge: string;
  flow: WebAuthnFlowType;
  expiresAt: number;
}

export interface VerifyClientDataInput {
  challengeId: string;
  clientDataJSONBase64Url: string;
  expectedFlow: WebAuthnFlowType;
  expectedOrigin: string | null;
}

export interface VerifyClientDataResult {
  ok: boolean;
  error?: string;
  origin?: string;
}

function toBase64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export class WebAuthnChallengeStore {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;
  private readonly store = new Map<string, StoredChallenge>();

  constructor(options?: { ttlMs?: number; maxEntries?: number; now?: () => number }) {
    this.ttlMs = options?.ttlMs ?? 120_000;
    this.maxEntries = options?.maxEntries ?? 2_000;
    this.now = options?.now ?? (() => Date.now());
  }

  issue(flow: WebAuthnFlowType): IssuedWebAuthnChallenge {
    const now = this.now();
    this.pruneExpired(now);

    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (!oldestKey) break;
      this.store.delete(oldestKey);
    }

    const challengeId = randomUUID();
    const challenge = toBase64Url(randomBytes(32));
    const expiresAt = now + this.ttlMs;

    this.store.set(challengeId, { challenge, flow, expiresAt });
    return { challengeId, challenge, flow, expiresAt };
  }

  /**
   * Consumes the challenge atomically (single-use) and verifies clientDataJSON
   * type, challenge match, and origin match.
   */
  verifyAndConsume(input: VerifyClientDataInput): VerifyClientDataResult {
    const now = this.now();
    const record = this.store.get(input.challengeId);
    if (!record) {
      return { ok: false, error: 'Biometric challenge was not found or was already used.' };
    }

    // Consume immediately to prevent replay attacks
    this.store.delete(input.challengeId);

    if (record.expiresAt <= now) {
      return { ok: false, error: 'Biometric challenge expired. Please try again.' };
    }

    if (record.flow !== input.expectedFlow) {
      return { ok: false, error: 'Biometric challenge flow mismatch.' };
    }

    let parsedClientData: { type?: unknown; challenge?: unknown; origin?: unknown } | null = null;
    try {
      const decoded = fromBase64Url(input.clientDataJSONBase64Url).toString('utf8');
      parsedClientData = JSON.parse(decoded) as {
        type?: unknown;
        challenge?: unknown;
        origin?: unknown;
      };
    } catch {
      return { ok: false, error: 'Malformed biometric clientDataJSON payload.' };
    }

    const expectedType =
      input.expectedFlow === 'register' ? 'webauthn.create' : 'webauthn.get';
    if (parsedClientData?.type !== expectedType) {
      return { ok: false, error: 'Unexpected WebAuthn ceremony type.' };
    }

    if (
      typeof parsedClientData.challenge !== 'string' ||
      !safeEqualStrings(parsedClientData.challenge, record.challenge)
    ) {
      return { ok: false, error: 'Biometric challenge verification failed.' };
    }

    const clientOrigin =
      typeof parsedClientData.origin === 'string' ? parsedClientData.origin.trim() : '';
    if (!clientOrigin) {
      return { ok: false, error: 'Missing origin in biometric assertion.' };
    }

    if (input.expectedOrigin) {
      try {
        const expected = new URL(input.expectedOrigin).origin;
        const actual = new URL(clientOrigin).origin;
        if (expected !== actual) {
          return { ok: false, error: 'Origin mismatch on biometric assertion.' };
        }
      } catch {
        return { ok: false, error: 'Invalid origin in biometric assertion.' };
      }
    }

    return { ok: true, origin: clientOrigin };
  }

  pruneExpired(now = this.now()): number {
    let removed = 0;
    for (const [id, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) {
        this.store.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  get size(): number {
    return this.store.size;
  }
}
