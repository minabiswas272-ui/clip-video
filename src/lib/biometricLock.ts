/**
 * Biometric App Lock (Fingerprint & Face ID via WebAuthn Platform Authenticators)
 * + Salted PBKDF2-SHA256 Recovery PIN & Auto-Lock state engine.
 */

import { extractErrorMessage, toSafeString } from './errorUtils';

export type BiometricCredentialType = 'fingerprint' | 'face';

export type AutoLockTimeoutMinutes = 0 | 1 | 5 | 15 | -1;

export interface EnrolledBiometricCredential {
  id: string; // base64url WebAuthn credential ID
  type: BiometricCredentialType;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface BiometricLockConfig {
  enabled: boolean;
  pinHash: string | null;
  pinSalt: string | null;
  credentials: EnrolledBiometricCredential[];
  autoLockMinutes: AutoLockTimeoutMinutes;
  lockOnTabHidden: boolean;
  failedAttempts: number;
  lockedUntilMs: number | null;
  updatedAt: string;
}

export interface BiometricSupportInfo {
  webAuthnSupported: boolean;
  platformAuthenticatorAvailable: boolean;
  inCrossOriginIframe: boolean;
  webAuthnCreateAllowedInFrame: boolean;
  webAuthnGetAllowedInFrame: boolean;
  platformLabel: string;
}

export type CredentialInspectionResult =
  | {
      ok: true;
      credentialIdBase64Url: string;
      rawIdBytes: Uint8Array;
      clientDataJsonBytes: Uint8Array;
      flow: 'register' | 'authenticate';
    }
  | {
      ok: false;
      errorMessage: string;
    };

export const BIOMETRIC_LOCK_STORAGE_KEY = 'clipvault.biometricLock.v1';
export const MAX_PIN_ATTEMPTS_BEFORE_LOCKOUT = 5;
export const LOCKOUT_COOLDOWN_MS = 30_000;
export const EXTENDED_LOCKOUT_COOLDOWN_MS = 60_000;
const PBKDF2_ITERATIONS = 100_000;
const PIN_REGEX = /^\d{4,6}$/;
const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;

export function createDefaultBiometricLockConfig(): BiometricLockConfig {
  return {
    enabled: false,
    pinHash: null,
    pinSalt: null,
    credentials: [],
    autoLockMinutes: 5,
    lockOnTabHidden: false,
    failedAttempts: 0,
    lockedUntilMs: null,
    updatedAt: new Date().toISOString(),
  };
}

export function isValidPinFormat(pin: string): boolean {
  return PIN_REGEX.test(pin.trim());
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function constantTimeEquals(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function hashPinWithSalt(
  pin: string,
  existingSaltBase64Url?: string
): Promise<{ hash: string; salt: string }> {
  const trimmed = pin.trim();
  if (!isValidPinFormat(trimmed)) {
    throw new Error('PIN must be 4 to 6 numeric digits.');
  }

  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) {
    throw new Error('Secure Web Crypto API is unavailable in this browser context.');
  }

  const saltBytes = existingSaltBase64Url
    ? base64UrlToBytes(existingSaltBase64Url)
    : cryptoApi.getRandomValues(new Uint8Array(16));

  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    new TextEncoder().encode(trimmed),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await cryptoApi.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return {
    hash: bytesToBase64Url(new Uint8Array(derivedBits)),
    salt: bytesToBase64Url(saltBytes),
  };
}

export async function verifyPinHash(
  pin: string,
  storedHash: string | null,
  storedSalt: string | null
): Promise<boolean> {
  if (!storedHash || !storedSalt || !isValidPinFormat(pin)) {
    return false;
  }
  try {
    const derived = await hashPinWithSalt(pin, storedSalt);
    return constantTimeEquals(base64UrlToBytes(derived.hash), base64UrlToBytes(storedHash));
  } catch {
    return false;
  }
}

export function getLockoutRemainingMs(config: BiometricLockConfig, nowMs = Date.now()): number {
  if (!config.lockedUntilMs || config.lockedUntilMs <= nowMs) {
    return 0;
  }
  return config.lockedUntilMs - nowMs;
}

export function recordPinAttemptResult(
  config: BiometricLockConfig,
  succeeded: boolean,
  nowMs = Date.now()
): { nextConfig: BiometricLockConfig; lockoutMs: number; remainingAttempts: number } {
  if (succeeded) {
    return {
      nextConfig: {
        ...config,
        failedAttempts: 0,
        lockedUntilMs: null,
        updatedAt: new Date(nowMs).toISOString(),
      },
      lockoutMs: 0,
      remainingAttempts: MAX_PIN_ATTEMPTS_BEFORE_LOCKOUT,
    };
  }

  const nextFailures = config.failedAttempts + 1;
  let lockoutMs = 0;
  if (nextFailures >= 8) {
    lockoutMs = EXTENDED_LOCKOUT_COOLDOWN_MS;
  } else if (nextFailures >= MAX_PIN_ATTEMPTS_BEFORE_LOCKOUT) {
    lockoutMs = LOCKOUT_COOLDOWN_MS;
  }

  const remainingAttempts = Math.max(0, MAX_PIN_ATTEMPTS_BEFORE_LOCKOUT - nextFailures);

  return {
    nextConfig: {
      ...config,
      failedAttempts: nextFailures,
      lockedUntilMs: lockoutMs > 0 ? nowMs + lockoutMs : null,
      updatedAt: new Date(nowMs).toISOString(),
    },
    lockoutMs,
    remainingAttempts,
  };
}

export function shouldAutoLockOnIdle(
  config: BiometricLockConfig,
  lastActivityMs: number,
  nowMs = Date.now()
): boolean {
  if (!config.enabled) return false;
  if (config.autoLockMinutes <= 0) return false;
  const thresholdMs = config.autoLockMinutes * 60_000;
  return nowMs - lastActivityMs >= thresholdMs;
}

export function hasEnrolledBiometric(
  config: BiometricLockConfig,
  type?: BiometricCredentialType
): boolean {
  if (!type) return config.credentials.length > 0;
  return config.credentials.some((cred) => cred.type === type);
}

function isObjectCoercionLabel(text: string): boolean {
  const trimmed = text.trim();
  return /^\[object\s+[^\]]+\]$/i.test(trimmed) || /^object\s*,\s*object$/i.test(trimmed);
}

export function isValidEnrolledCredential(value: unknown): value is EnrolledBiometricCredential {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || record.id.trim().length === 0) {
    return false;
  }
  if (record.type !== 'fingerprint' && record.type !== 'face') {
    return false;
  }
  if (typeof record.label !== 'string' || record.label.trim().length === 0 || isObjectCoercionLabel(record.label)) {
    return false;
  }
  if (typeof record.createdAt !== 'string' || record.createdAt.trim().length === 0) {
    return false;
  }
  if (record.lastUsedAt !== null && typeof record.lastUsedAt !== 'string') {
    return false;
  }
  return true;
}

export function formatEnrolledCredentialDate(isoString: unknown): string {
  if (typeof isoString !== 'string' || !isoString.trim()) {
    return 'recently';
  }
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return 'recently';
  }
  return parsed.toLocaleDateString();
}

export function loadBiometricLockConfig(): BiometricLockConfig {
  const defaults = createDefaultBiometricLockConfig();
  if (typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }

  try {
    const raw = window.localStorage.getItem(BIOMETRIC_LOCK_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<BiometricLockConfig> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const credentials: EnrolledBiometricCredential[] = Array.isArray(parsed.credentials)
      ? parsed.credentials
          .filter(
            (c): c is EnrolledBiometricCredential =>
              Boolean(c) &&
              typeof c === 'object' &&
              typeof c.id === 'string' &&
              c.id.length > 0 &&
              (c.type === 'fingerprint' || c.type === 'face')
          )
          .slice(0, 10)
          .map((c) => {
            const safeLabel = toSafeString(c.label, '').trim();
            return {
              id: c.id,
              type: c.type,
              label:
                safeLabel && !isObjectCoercionLabel(safeLabel)
                  ? safeLabel.slice(0, 80)
                  : c.type === 'face'
                    ? 'Face Lock'
                    : 'Fingerprint',
              createdAt: typeof c.createdAt === 'string' ? c.createdAt : new Date().toISOString(),
              lastUsedAt: typeof c.lastUsedAt === 'string' ? c.lastUsedAt : null,
            };
          })
      : [];

    const validTimeouts: AutoLockTimeoutMinutes[] = [0, 1, 5, 15, -1];
    const autoLockMinutes = validTimeouts.includes(parsed.autoLockMinutes as AutoLockTimeoutMinutes)
      ? (parsed.autoLockMinutes as AutoLockTimeoutMinutes)
      : 5;

    const pinHash = typeof parsed.pinHash === 'string' && parsed.pinHash ? parsed.pinHash : null;
    const pinSalt = typeof parsed.pinSalt === 'string' && parsed.pinSalt ? parsed.pinSalt : null;

    // Never allow enabled=true if neither a valid PIN nor a biometric credential exists
    const canBeEnabled = Boolean((pinHash && pinSalt) || credentials.length > 0);

    return {
      enabled: Boolean(parsed.enabled) && canBeEnabled,
      pinHash,
      pinSalt,
      credentials,
      autoLockMinutes,
      lockOnTabHidden: Boolean(parsed.lockOnTabHidden),
      failedAttempts:
        typeof parsed.failedAttempts === 'number' && parsed.failedAttempts >= 0
          ? Math.floor(parsed.failedAttempts)
          : 0,
      lockedUntilMs:
        typeof parsed.lockedUntilMs === 'number' && Number.isFinite(parsed.lockedUntilMs)
          ? parsed.lockedUntilMs
          : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : defaults.updatedAt,
    };
  } catch {
    return defaults;
  }
}

export function saveBiometricLockConfig(config: BiometricLockConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(BIOMETRIC_LOCK_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore quota errors
  }
}

export function detectDeviceBiometricLabel(): string {
  if (typeof navigator === 'undefined') return 'Device Biometrics';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad/i.test(ua)) return 'Face ID / Touch ID';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS Touch ID';
  if (/Android/i.test(ua)) return 'Android Fingerprint / Face Unlock';
  if (/Windows/i.test(ua)) return 'Windows Hello (Face / Fingerprint)';
  return 'Device Biometric Sensor';
}

export function buildStandaloneBiometricUrl(currentHref: string): string {
  try {
    const parsed = new URL(currentHref);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return currentHref;
    }
    parsed.searchParams.set('openLock', '1');
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return currentHref;
  }
}

function checkDocumentFeatureAllowed(feature: string, fallback: boolean): boolean {
  if (typeof document === 'undefined') return fallback;
  const docWithPolicy = document as Document & {
    permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
    featurePolicy?: { allowsFeature?: (name: string) => boolean };
  };
  try {
    if (typeof docWithPolicy.permissionsPolicy?.allowsFeature === 'function') {
      return Boolean(docWithPolicy.permissionsPolicy.allowsFeature(feature));
    }
    if (typeof docWithPolicy.featurePolicy?.allowsFeature === 'function') {
      return Boolean(docWithPolicy.featurePolicy.allowsFeature(feature));
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export async function detectBiometricSupport(): Promise<BiometricSupportInfo> {
  const platformLabel = detectDeviceBiometricLabel();
  if (typeof window === 'undefined' || typeof PublicKeyCredential === 'undefined') {
    return {
      webAuthnSupported: false,
      platformAuthenticatorAvailable: false,
      inCrossOriginIframe: false,
      webAuthnCreateAllowedInFrame: false,
      webAuthnGetAllowedInFrame: false,
      platformLabel,
    };
  }

  let inCrossOriginIframe = false;
  try {
    inCrossOriginIframe = window.self !== window.top && window.top?.location.origin !== window.location.origin;
  } catch {
    inCrossOriginIframe = true;
  }

  let platformAuthenticatorAvailable = false;
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      platformAuthenticatorAvailable =
        await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    platformAuthenticatorAvailable = false;
  }

  const webAuthnCreateAllowedInFrame = checkDocumentFeatureAllowed(
    'publickey-credentials-create',
    !inCrossOriginIframe
  );
  const webAuthnGetAllowedInFrame = checkDocumentFeatureAllowed(
    'publickey-credentials-get',
    !inCrossOriginIframe
  );

  return {
    webAuthnSupported:
      typeof navigator !== 'undefined' &&
      typeof navigator.credentials?.create === 'function' &&
      typeof navigator.credentials?.get === 'function',
    platformAuthenticatorAvailable,
    inCrossOriginIframe,
    webAuthnCreateAllowedInFrame,
    webAuthnGetAllowedInFrame,
    platformLabel,
  };
}

function readErrorName(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const candidate = (error as { name?: unknown }).name;
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : null;
}

export function isBiometricCancellationError(error: unknown): boolean {
  if (readErrorName(error) === 'AbortError') return true;
  if (error instanceof Error && /^biometric (?:setup )?prompt was canceled\b/i.test(error.message.trim())) {
    return true;
  }
  return false;
}

export function mapWebAuthnError(error: unknown, action: 'enroll' | 'unlock'): string {
  const errorName = readErrorName(error);
  if (errorName === 'NotAllowedError') {
    return action === 'enroll'
      ? 'Biometric enrollment was canceled or blocked by the browser. If you are inside an embedded preview, open ClipVault in a standalone tab or use your Recovery PIN.'
      : 'Biometric verification was canceled or timed out. Try again or unlock with your Recovery PIN.';
  }
  if (errorName === 'SecurityError') {
    return 'Browser security policy blocked biometric prompts in this embedded frame. Open ClipVault directly in a browser tab or unlock with your Recovery PIN.';
  }
  if (errorName === 'InvalidStateError') {
    return 'This device biometric sensor is already registered for ClipVault.';
  }
  if (errorName === 'NotSupportedError') {
    return 'This device or browser does not expose a hardware Fingerprint or Face authenticator. Use your Recovery PIN instead.';
  }
  if (errorName === 'AbortError') {
    return action === 'enroll'
      ? 'Biometric setup prompt was canceled. Tap Enroll again or set a Recovery PIN below.'
      : 'Biometric prompt was canceled. Try again or enter your Recovery PIN.';
  }
  if (errorName === 'TimeoutError') {
    return 'Timed out waiting for the device Fingerprint or Face sensor. Make sure your device screen lock is enabled and try again.';
  }
  if (errorName === 'ConstraintError' || errorName === 'UnknownError') {
    return 'Your device could not complete Fingerprint or Face verification in this browser session. Make sure device screen lock / biometrics are set up, or use your Recovery PIN.';
  }

  const fallback =
    action === 'enroll'
      ? 'Unable to register device biometrics right now. Try opening ClipVault in your main browser tab or use a Recovery PIN.'
      : 'Biometric unlock failed. Try again or use your Recovery PIN.';

  return extractErrorMessage(error, fallback);
}

function toBufferBytes(value: unknown): Uint8Array | null {
  if (value === null || value === undefined || typeof value !== 'object') {
    return null;
  }
  if (value instanceof ArrayBuffer) {
    return value.byteLength > 0 ? new Uint8Array(value) : null;
  }
  if (ArrayBuffer.isView(value)) {
    return value.byteLength > 0
      ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
      : null;
  }
  const tag = Object.prototype.toString.call(value);
  if (tag === '[object ArrayBuffer]') {
    const buffer = value as ArrayBuffer;
    return buffer.byteLength > 0 ? new Uint8Array(buffer) : null;
  }
  if (/^\[object (?:Uint8Array|Int8Array|Uint8ClampedArray|DataView)\]$/.test(tag)) {
    const view = value as ArrayBufferView;
    if (view.buffer && typeof view.byteLength === 'number' && view.byteLength > 0) {
      return new Uint8Array(view.buffer, view.byteOffset || 0, view.byteLength);
    }
  }
  return null;
}

function inspectClientDataJsonBytes(
  bytes: Uint8Array,
  expectedFlow: 'register' | 'authenticate'
): { valid: boolean; reason?: string } {
  try {
    const decoded = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(decoded) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, reason: 'Biometric verification payload was malformed.' };
    }
    const record = parsed as Record<string, unknown>;
    const expectedType = expectedFlow === 'register' ? 'webauthn.create' : 'webauthn.get';
    if (typeof record.type !== 'string' || record.type !== expectedType) {
      return {
        valid: false,
        reason: 'Biometric verification payload did not match the expected passkey ceremony.',
      };
    }
    if (typeof record.challenge !== 'string' || !record.challenge.trim()) {
      return {
        valid: false,
        reason: 'Biometric verification payload is missing its cryptographic challenge.',
      };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Biometric client verification data could not be decoded.' };
  }
}

/**
 * Runtime type-checker and inspector for browser `navigator.credentials.create` / `.get`
 * responses. Rejects null, bridge error objects, non-passkey credentials, and missing/malformed
 * binary buffers before encoding or sending to the backend.
 */
export function inspectWebAuthnCredentialResponse(
  credential: unknown,
  expectedFlow: 'register' | 'authenticate'
): CredentialInspectionResult {
  const action = expectedFlow === 'register' ? 'enroll' : 'unlock';

  if (credential === null || credential === undefined) {
    return {
      ok: false,
      errorMessage:
        expectedFlow === 'register'
          ? 'Biometric registration returned no credential from your device.'
          : 'Biometric verification returned no passkey assertion.',
    };
  }

  if (typeof credential !== 'object' || Array.isArray(credential)) {
    return {
      ok: false,
      errorMessage: 'Browser returned an unrecognized biometric response format.',
    };
  }

  const record = credential as Record<string, unknown>;

  if ('error' in record || 'errorMessage' in record || 'error_description' in record) {
    return {
      ok: false,
      errorMessage: mapWebAuthnError(record, action),
    };
  }

  if (typeof record.type === 'string' && record.type !== 'public-key') {
    return {
      ok: false,
      errorMessage: 'Received a non-passkey credential type instead of a device biometric key.',
    };
  }

  let rawIdBytes = toBufferBytes(record.rawId);
  if (!rawIdBytes && typeof record.id === 'string' && BASE64URL_REGEX.test(record.id.trim())) {
    try {
      const decoded = base64UrlToBytes(record.id.trim());
      if (decoded.byteLength > 0) {
        rawIdBytes = decoded;
      }
    } catch {
      rawIdBytes = null;
    }
  }

  if (!rawIdBytes) {
    return {
      ok: false,
      errorMessage: 'Biometric credential response is missing a valid hardware key identifier.',
    };
  }

  const responseValue = record.response;
  if (!responseValue || typeof responseValue !== 'object' || Array.isArray(responseValue)) {
    return {
      ok: false,
      errorMessage: 'Biometric credential response is missing authenticator verification data.',
    };
  }

  const responseRecord = responseValue as Record<string, unknown>;
  const clientDataJsonBytes = toBufferBytes(responseRecord.clientDataJSON);
  if (!clientDataJsonBytes) {
    return {
      ok: false,
      errorMessage: 'Biometric credential response is missing signed client verification data.',
    };
  }

  const clientDataCheck = inspectClientDataJsonBytes(clientDataJsonBytes, expectedFlow);
  if (!clientDataCheck.valid) {
    return {
      ok: false,
      errorMessage:
        clientDataCheck.reason || 'Biometric verification payload failed client validation.',
    };
  }

  if (
    expectedFlow === 'register' &&
    'attestationObject' in responseRecord &&
    responseRecord.attestationObject !== undefined &&
    !toBufferBytes(responseRecord.attestationObject)
  ) {
    return {
      ok: false,
      errorMessage: 'Biometric registration attestation payload was invalid.',
    };
  }

  if (
    expectedFlow === 'authenticate' &&
    'signature' in responseRecord &&
    responseRecord.signature !== undefined &&
    !toBufferBytes(responseRecord.signature)
  ) {
    return {
      ok: false,
      errorMessage: 'Biometric unlock assertion signature was invalid.',
    };
  }

  return {
    ok: true,
    credentialIdBase64Url: bytesToBase64Url(rawIdBytes),
    rawIdBytes,
    clientDataJsonBytes,
    flow: expectedFlow,
  };
}

export function inspectChallengePayload(
  payload: unknown
): { ok: true; challengeId: string; challenge: string } | { ok: false; errorMessage: string } {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      ok: false,
      errorMessage: 'Could not initialize cryptographic biometric challenge.',
    };
  }
  const record = payload as Record<string, unknown>;
  if (
    typeof record.challengeId !== 'string' ||
    !record.challengeId.trim() ||
    typeof record.challenge !== 'string' ||
    !record.challenge.trim()
  ) {
    return {
      ok: false,
      errorMessage: extractErrorMessage(
        record,
        'Could not initialize cryptographic biometric challenge.'
      ),
    };
  }
  return {
    ok: true,
    challengeId: record.challengeId,
    challenge: record.challenge,
  };
}

export function inspectVerifyPayload(
  payload: unknown
): { ok: true } | { ok: false; errorMessage: string } {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {
      ok: false,
      errorMessage: 'Server failed to verify biometric response.',
    };
  }
  const record = payload as Record<string, unknown>;
  if (record.verified !== true) {
    return {
      ok: false,
      errorMessage: extractErrorMessage(record, 'Server failed to verify biometric response.'),
    };
  }
  return { ok: true };
}

async function requestServerChallenge(
  flow: 'register' | 'authenticate',
  signal?: AbortSignal
): Promise<{ challengeId: string; challenge: string }> {
  const response = await fetch('/api/biometric/challenge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ flow }),
    signal,
  });
  const payload = (await response.json().catch(() => null)) as unknown;
  const checked = inspectChallengePayload(payload);
  if (!response.ok || !checked.ok) {
    throw new Error(
      checked.ok
        ? extractErrorMessage(payload, 'Could not initialize cryptographic biometric challenge.')
        : checked.errorMessage
    );
  }
  return { challengeId: checked.challengeId, challenge: checked.challenge };
}

async function verifyServerChallenge(
  challengeId: string,
  flow: 'register' | 'authenticate',
  clientDataJsonBytes: Uint8Array,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch('/api/biometric/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      challengeId,
      flow,
      clientDataJSON: bytesToBase64Url(clientDataJsonBytes),
    }),
    signal,
  });
  const payload = (await response.json().catch(() => null)) as unknown;
  const checked = inspectVerifyPayload(payload);
  if (!response.ok || !checked.ok) {
    throw new Error(
      checked.ok
        ? extractErrorMessage(payload, 'Server failed to verify biometric response.')
        : checked.errorMessage
    );
  }
}

function createCombinedSignal(externalSignal?: AbortSignal, timeoutMs = 45_000): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => {
    controller.abort(new DOMException('Biometric prompt timed out.', 'TimeoutError'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(
      externalSignal?.reason ?? new DOMException('Biometric prompt canceled.', 'AbortError')
    );
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export async function enrollPlatformBiometric(
  type: BiometricCredentialType,
  customLabel?: string,
  userIdentifier?: string,
  signal?: AbortSignal
): Promise<EnrolledBiometricCredential> {
  if (typeof window === 'undefined' || typeof PublicKeyCredential === 'undefined' || !navigator.credentials?.create) {
    throw new Error('This browser does not support WebAuthn Fingerprint or Face Lock.');
  }

  const { signal: combinedSignal, cleanup } = createCombinedSignal(signal, 45_000);

  try {
    const { challengeId, challenge } = await requestServerChallenge('register', combinedSignal);
    const userIdBytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const displayName = userIdentifier?.trim() || 'ClipVault Owner';
    const label =
      customLabel?.trim() ||
      (type === 'face'
        ? `Face Lock (${detectDeviceBiometricLabel()})`
        : `Fingerprint (${detectDeviceBiometricLabel()})`);

    const rp: PublicKeyCredentialRpEntity = window.location.hostname
      ? { name: 'ClipVault', id: window.location.hostname }
      : { name: 'ClipVault' };

    const rawCredential: unknown = await navigator.credentials.create({
      signal: combinedSignal,
      publicKey: {
        challenge: base64UrlToBytes(challenge).buffer as ArrayBuffer,
        rp,
        user: {
          id: userIdBytes.buffer as ArrayBuffer,
          name: displayName,
          displayName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 45_000,
        attestation: 'none',
      },
    });

    const inspected = inspectWebAuthnCredentialResponse(rawCredential, 'register');
    if (!inspected.ok) {
      throw new Error(inspected.errorMessage);
    }

    await verifyServerChallenge(
      challengeId,
      'register',
      inspected.clientDataJsonBytes,
      combinedSignal
    );

    const enrolled: EnrolledBiometricCredential = {
      id: inspected.credentialIdBase64Url,
      type,
      label: label.slice(0, 80),
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };

    if (!isValidEnrolledCredential(enrolled)) {
      throw new Error('Biometric credential metadata could not be validated.');
    }

    return enrolled;
  } catch (error) {
    if (combinedSignal.aborted && readErrorName(combinedSignal.reason)) {
      throw new Error(mapWebAuthnError(combinedSignal.reason, 'enroll'));
    }
    throw new Error(mapWebAuthnError(error, 'enroll'));
  } finally {
    cleanup();
  }
}

export async function authenticatePlatformBiometric(
  credentials: EnrolledBiometricCredential[],
  preferredType?: BiometricCredentialType,
  signal?: AbortSignal
): Promise<{ credentialId: string }> {
  if (typeof window === 'undefined' || typeof PublicKeyCredential === 'undefined' || !navigator.credentials?.get) {
    throw new Error('Biometric verification is unavailable in this browser.');
  }

  const validCredentials = credentials.filter((c) => isValidEnrolledCredential(c));
  const matching = preferredType
    ? validCredentials.filter((c) => c.type === preferredType)
    : validCredentials;
  const candidates = matching.length > 0 ? matching : validCredentials;

  if (candidates.length === 0) {
    throw new Error('No biometric passkey is enrolled yet. Set up Fingerprint or Face Lock in settings.');
  }

  const { signal: combinedSignal, cleanup } = createCombinedSignal(signal, 45_000);

  try {
    const { challengeId, challenge } = await requestServerChallenge('authenticate', combinedSignal);

    const rawAssertion: unknown = await navigator.credentials.get({
      signal: combinedSignal,
      publicKey: {
        challenge: base64UrlToBytes(challenge).buffer as ArrayBuffer,
        ...(window.location.hostname ? { rpId: window.location.hostname } : {}),
        userVerification: 'required',
        timeout: 45_000,
        allowCredentials: candidates.map((cred) => ({
          type: 'public-key',
          id: base64UrlToBytes(cred.id).buffer as ArrayBuffer,
          transports: ['internal'],
        })),
      },
    });

    const inspected = inspectWebAuthnCredentialResponse(rawAssertion, 'authenticate');
    if (!inspected.ok) {
      throw new Error(inspected.errorMessage);
    }

    await verifyServerChallenge(
      challengeId,
      'authenticate',
      inspected.clientDataJsonBytes,
      combinedSignal
    );

    return {
      credentialId: inspected.credentialIdBase64Url,
    };
  } catch (error) {
    if (combinedSignal.aborted && readErrorName(combinedSignal.reason)) {
      throw new Error(mapWebAuthnError(combinedSignal.reason, 'unlock'));
    }
    throw new Error(mapWebAuthnError(error, 'unlock'));
  } finally {
    cleanup();
  }
}
