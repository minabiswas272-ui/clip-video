/**
 * Biometric App Lock (Fingerprint & Face ID via WebAuthn Platform Authenticators)
 * + Salted PBKDF2-SHA256 Recovery PIN & Auto-Lock state engine.
 */

import { extractErrorMessage } from './errorUtils';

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

export const BIOMETRIC_LOCK_STORAGE_KEY = 'clipvault.biometricLock.v1';
export const MAX_PIN_ATTEMPTS_BEFORE_LOCKOUT = 5;
export const LOCKOUT_COOLDOWN_MS = 30_000;
export const EXTENDED_LOCKOUT_COOLDOWN_MS = 60_000;
const PBKDF2_ITERATIONS = 100_000;
const PIN_REGEX = /^\d{4,6}$/;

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
          .map((c) => ({
            id: c.id,
            type: c.type,
            label: typeof c.label === 'string' && c.label.trim() ? c.label.trim().slice(0, 80) : c.type === 'face' ? 'Face Lock' : 'Fingerprint',
            createdAt: typeof c.createdAt === 'string' ? c.createdAt : new Date().toISOString(),
            lastUsedAt: typeof c.lastUsedAt === 'string' ? c.lastUsedAt : null,
          }))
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
  const payload = (await response.json().catch(() => null)) as {
    challengeId?: unknown;
    challenge?: unknown;
    error?: unknown;
  } | null;

  if (
    !response.ok ||
    typeof payload?.challengeId !== 'string' ||
    typeof payload?.challenge !== 'string' ||
    !payload.challengeId ||
    !payload.challenge
  ) {
    throw new Error(
      extractErrorMessage(payload, 'Could not initialize cryptographic biometric challenge.')
    );
  }
  return { challengeId: payload.challengeId, challenge: payload.challenge };
}

async function verifyServerChallenge(
  challengeId: string,
  flow: 'register' | 'authenticate',
  clientDataJSON: ArrayBuffer,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch('/api/biometric/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      challengeId,
      flow,
      clientDataJSON: bytesToBase64Url(new Uint8Array(clientDataJSON)),
    }),
    signal,
  });
  const payload = (await response.json().catch(() => null)) as {
    verified?: unknown;
    error?: unknown;
  } | null;
  if (!response.ok || payload?.verified !== true) {
    throw new Error(
      extractErrorMessage(payload, 'Server failed to verify biometric response.')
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

    const credential = (await navigator.credentials.create({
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
    })) as PublicKeyCredential | null;

    if (!credential) {
      throw new Error('Biometric registration returned no credential.');
    }

    await verifyServerChallenge(
      challengeId,
      'register',
      credential.response.clientDataJSON,
      combinedSignal
    );

    return {
      id: bytesToBase64Url(new Uint8Array(credential.rawId)),
      type,
      label: label.slice(0, 80),
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };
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

  const matching = preferredType
    ? credentials.filter((c) => c.type === preferredType)
    : credentials;
  const candidates = matching.length > 0 ? matching : credentials;

  if (candidates.length === 0) {
    throw new Error('No biometric passkey is enrolled yet. Set up Fingerprint or Face Lock in settings.');
  }

  const { signal: combinedSignal, cleanup } = createCombinedSignal(signal, 45_000);

  try {
    const { challengeId, challenge } = await requestServerChallenge('authenticate', combinedSignal);

    const assertion = (await navigator.credentials.get({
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
    })) as PublicKeyCredential | null;

    if (!assertion) {
      throw new Error('Biometric verification did not complete.');
    }

    await verifyServerChallenge(
      challengeId,
      'authenticate',
      assertion.response.clientDataJSON,
      combinedSignal
    );

    return {
      credentialId: bytesToBase64Url(new Uint8Array(assertion.rawId)),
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
