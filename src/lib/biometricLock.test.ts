import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  createDefaultBiometricLockConfig,
  getLockoutRemainingMs,
  hashPinWithSalt,
  hasEnrolledBiometric,
  isValidPinFormat,
  MAX_PIN_ATTEMPTS_BEFORE_LOCKOUT,
  recordPinAttemptResult,
  shouldAutoLockOnIdle,
  verifyPinHash,
} from './biometricLock';

test('isValidPinFormat allows 4 to 6 numeric digits only', () => {
  assert.equal(isValidPinFormat('2580'), true);
  assert.equal(isValidPinFormat('123456'), true);
  assert.equal(isValidPinFormat('123'), false);
  assert.equal(isValidPinFormat('1234567'), false);
  assert.equal(isValidPinFormat('12ab'), false);
  assert.equal(isValidPinFormat(''), false);
});

test('hashPinWithSalt and verifyPinHash securely validate PINs with unique random salts', async () => {
  const first = await hashPinWithSalt('2580');
  const second = await hashPinWithSalt('2580');

  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.hash, second.hash);

  assert.equal(await verifyPinHash('2580', first.hash, first.salt), true);
  assert.equal(await verifyPinHash('2581', first.hash, first.salt), false);
  assert.equal(await verifyPinHash('9999', first.hash, first.salt), false);
  assert.equal(await verifyPinHash('2580', null, first.salt), false);
});

test('recordPinAttemptResult enforces lockout after 5 failures and resets on success', () => {
  let config = createDefaultBiometricLockConfig();
  const now = 1_000_000;

  for (let i = 1; i < MAX_PIN_ATTEMPTS_BEFORE_LOCKOUT; i += 1) {
    const step = recordPinAttemptResult(config, false, now);
    config = step.nextConfig;
    assert.equal(step.lockoutMs, 0);
    assert.equal(step.remainingAttempts, MAX_PIN_ATTEMPTS_BEFORE_LOCKOUT - i);
  }

  const locked = recordPinAttemptResult(config, false, now);
  config = locked.nextConfig;
  assert.equal(locked.lockoutMs, 30_000);
  assert.equal(getLockoutRemainingMs(config, now + 5_000), 25_000);
  assert.equal(getLockoutRemainingMs(config, now + 31_000), 0);

  const unlocked = recordPinAttemptResult(config, true, now + 32_000);
  assert.equal(unlocked.nextConfig.failedAttempts, 0);
  assert.equal(unlocked.nextConfig.lockedUntilMs, null);
});

test('shouldAutoLockOnIdle triggers accurately based on configured timeout', () => {
  const base = createDefaultBiometricLockConfig();
  const now = 10_000_000;

  // Disabled -> never locks
  assert.equal(shouldAutoLockOnIdle(base, now - 999_999, now), false);

  // Enabled with 5 min timeout
  const enabled = { ...base, enabled: true, autoLockMinutes: 5 as const };
  assert.equal(shouldAutoLockOnIdle(enabled, now - 4 * 60_000, now), false);
  assert.equal(shouldAutoLockOnIdle(enabled, now - 5 * 60_000, now), true);

  // Manual only (-1) -> never auto-locks on idle
  const manual = { ...enabled, autoLockMinutes: -1 as const };
  assert.equal(shouldAutoLockOnIdle(manual, now - 60 * 60_000, now), false);
});

test('bytesToBase64Url round-trips cleanly and hasEnrolledBiometric filters by type', () => {
  const sample = new Uint8Array([0, 15, 128, 254, 255, 42]);
  const encoded = bytesToBase64Url(sample);
  assert.ok(!encoded.includes('+') && !encoded.includes('/') && !encoded.includes('='));
  assert.deepEqual(Array.from(base64UrlToBytes(encoded)), Array.from(sample));

  const config = {
    ...createDefaultBiometricLockConfig(),
    credentials: [
      {
        id: encoded,
        type: 'fingerprint' as const,
        label: 'Touch ID',
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
      },
    ],
  };

  assert.equal(hasEnrolledBiometric(config), true);
  assert.equal(hasEnrolledBiometric(config, 'fingerprint'), true);
  assert.equal(hasEnrolledBiometric(config, 'face'), false);
});

test('buildStandaloneBiometricUrl appends openLock=1 cleanly and strips hashes', async () => {
  const { buildStandaloneBiometricUrl } = await import('./biometricLock');
  assert.equal(
    buildStandaloneBiometricUrl('https://clipvault.example.com/?tab=video#downloader'),
    'https://clipvault.example.com/?tab=video&openLock=1'
  );
  assert.equal(
    buildStandaloneBiometricUrl('http://localhost:3000/'),
    'http://localhost:3000/?openLock=1'
  );
});

test('mapWebAuthnError maps plain objects, DOMException names, and rejects [object Object]', async () => {
  const { mapWebAuthnError } = await import('./biometricLock');

  const notAllowedPlain = mapWebAuthnError({ name: 'NotAllowedError' }, 'enroll');
  assert.ok(notAllowedPlain.includes('standalone tab'));

  const unknownPlain = mapWebAuthnError({ name: 'UnknownError' }, 'unlock');
  assert.ok(unknownPlain.includes('Recovery PIN'));

  const objectLeak = mapWebAuthnError(new Error('[object Object]'), 'enroll');
  assert.ok(!objectLeak.includes('object Object'));
  assert.ok(objectLeak.includes('Unable to register device biometrics'));

  const rawObject = mapWebAuthnError({ error: { message: 'object, object' } }, 'unlock');
  assert.ok(!rawObject.includes('object'));
  assert.ok(rawObject.includes('Recovery PIN'));
});

test('inspectWebAuthnCredentialResponse validates well-formed register & authenticate responses', async () => {
  const { inspectWebAuthnCredentialResponse } = await import('./biometricLock');

  const rawId = new Uint8Array([10, 20, 30, 40]).buffer;
  const registerClientData = new TextEncoder().encode(
    JSON.stringify({ type: 'webauthn.create', challenge: 'abc123', origin: 'http://localhost:3000' })
  ).buffer;

  const regResult = inspectWebAuthnCredentialResponse(
    {
      type: 'public-key',
      rawId,
      response: {
        clientDataJSON: registerClientData,
        attestationObject: new Uint8Array([1, 2, 3]).buffer,
      },
    },
    'register'
  );
  assert.equal(regResult.ok, true);
  if (regResult.ok) {
    assert.equal(regResult.flow, 'register');
    assert.ok(regResult.credentialIdBase64Url.length > 0);
  }

  const authClientData = new TextEncoder().encode(
    JSON.stringify({ type: 'webauthn.get', challenge: 'xyz789', origin: 'http://localhost:3000' })
  );
  const authResult = inspectWebAuthnCredentialResponse(
    {
      type: 'public-key',
      rawId: new Uint8Array([10, 20, 30, 40]),
      response: {
        clientDataJSON: authClientData,
        signature: new Uint8Array([9, 8, 7]),
      },
    },
    'authenticate'
  );
  assert.equal(authResult.ok, true);
});

test('inspectWebAuthnCredentialResponse rejects null, bridge errors, wrong types, and malformed payloads cleanly', async () => {
  const { inspectWebAuthnCredentialResponse } = await import('./biometricLock');

  const nullRes = inspectWebAuthnCredentialResponse(null, 'register');
  assert.equal(nullRes.ok, false);
  if (!nullRes.ok) assert.ok(nullRes.errorMessage.includes('no credential'));

  const bridgeErrorRes = inspectWebAuthnCredentialResponse(
    { error: { message: '[object Object]' }, name: 'NotAllowedError' },
    'register'
  );
  assert.equal(bridgeErrorRes.ok, false);
  if (!bridgeErrorRes.ok) {
    assert.ok(!bridgeErrorRes.errorMessage.includes('[object Object]'));
    assert.ok(bridgeErrorRes.errorMessage.includes('standalone tab'));
  }

  const wrongTypeRes = inspectWebAuthnCredentialResponse(
    {
      type: 'password',
      rawId: new Uint8Array([1, 2, 3]).buffer,
      response: {
        clientDataJSON: new TextEncoder().encode(
          JSON.stringify({ type: 'webauthn.create', challenge: 'abc' })
        ).buffer,
      },
    },
    'register'
  );
  assert.equal(wrongTypeRes.ok, false);
  if (!wrongTypeRes.ok) assert.ok(wrongTypeRes.errorMessage.includes('non-passkey'));

  const missingClientDataRes = inspectWebAuthnCredentialResponse(
    {
      type: 'public-key',
      rawId: new Uint8Array([1, 2, 3]).buffer,
      response: {},
    },
    'authenticate'
  );
  assert.equal(missingClientDataRes.ok, false);
  if (!missingClientDataRes.ok) assert.ok(missingClientDataRes.errorMessage.includes('client verification'));

  const mismatchedCeremonyRes = inspectWebAuthnCredentialResponse(
    {
      type: 'public-key',
      rawId: new Uint8Array([1, 2, 3]).buffer,
      response: {
        clientDataJSON: new TextEncoder().encode(
          JSON.stringify({ type: 'webauthn.get', challenge: 'abc' })
        ).buffer,
      },
    },
    'register'
  );
  assert.equal(mismatchedCeremonyRes.ok, false);
  if (!mismatchedCeremonyRes.ok) assert.ok(mismatchedCeremonyRes.errorMessage.includes('ceremony'));
});

test('isValidEnrolledCredential, formatEnrolledCredentialDate, and server payload inspectors enforce strict types', async () => {
  const {
    formatEnrolledCredentialDate,
    inspectChallengePayload,
    inspectVerifyPayload,
    isBiometricCancellationError,
    isValidEnrolledCredential,
  } = await import('./biometricLock');

  assert.equal(
    isValidEnrolledCredential({
      id: 'cred_123',
      type: 'fingerprint',
      label: 'Touch ID',
      createdAt: '2026-12-12T00:00:00.000Z',
      lastUsedAt: null,
    }),
    true
  );
  assert.equal(
    isValidEnrolledCredential({
      id: 'cred_123',
      type: 'fingerprint',
      label: '[object Object]',
      createdAt: '2026-12-12T00:00:00.000Z',
      lastUsedAt: null,
    }),
    false
  );
  assert.equal(isValidEnrolledCredential({ id: '', type: 'face', label: 'Face', createdAt: 'x', lastUsedAt: null }), false);

  assert.equal(formatEnrolledCredentialDate('not-a-date'), 'recently');
  assert.notEqual(formatEnrolledCredentialDate('2026-12-12T00:00:00.000Z'), 'recently');

  const badChallenge = inspectChallengePayload({ error: { message: 'object, object' } });
  assert.equal(badChallenge.ok, false);
  if (!badChallenge.ok) assert.ok(!badChallenge.errorMessage.includes('object'));

  const goodChallenge = inspectChallengePayload({ challengeId: 'id-1', challenge: 'ch-1' });
  assert.equal(goodChallenge.ok, true);

  const badVerify = inspectVerifyPayload({ verified: false, error: { detail: '[object Object]' } });
  assert.equal(badVerify.ok, false);
  if (!badVerify.ok) assert.ok(!badVerify.errorMessage.includes('[object Object]'));

  assert.equal(isBiometricCancellationError({ name: 'AbortError' }), true);
  assert.equal(isBiometricCancellationError({ name: 'NotAllowedError' }), false);
});
