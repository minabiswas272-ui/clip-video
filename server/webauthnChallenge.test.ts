import test from 'node:test';
import assert from 'node:assert/strict';
import { WebAuthnChallengeStore } from './webauthnChallenge';

function encodeClientData(payload: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(payload), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

test('WebAuthnChallengeStore issues single-use challenges and blocks replay', () => {
  const store = new WebAuthnChallengeStore({ ttlMs: 60_000 });
  const issued = store.issue('authenticate');

  assert.ok(issued.challenge.length >= 40);
  const clientDataJSONBase64Url = encodeClientData({
    type: 'webauthn.get',
    challenge: issued.challenge,
    origin: 'https://clipvault.example.com',
  });

  const first = store.verifyAndConsume({
    challengeId: issued.challengeId,
    clientDataJSONBase64Url,
    expectedFlow: 'authenticate',
    expectedOrigin: 'https://clipvault.example.com',
  });
  assert.equal(first.ok, true);

  // Replay attempt must fail immediately
  const replay = store.verifyAndConsume({
    challengeId: issued.challengeId,
    clientDataJSONBase64Url,
    expectedFlow: 'authenticate',
    expectedOrigin: 'https://clipvault.example.com',
  });
  assert.equal(replay.ok, false);
});

test('WebAuthnChallengeStore rejects expired, wrong-origin, and tampered challenges', () => {
  let clock = 10_000;
  const store = new WebAuthnChallengeStore({ ttlMs: 5_000, now: () => clock });

  // Expired
  const exp = store.issue('register');
  clock += 6_000;
  const expRes = store.verifyAndConsume({
    challengeId: exp.challengeId,
    clientDataJSONBase64Url: encodeClientData({
      type: 'webauthn.create',
      challenge: exp.challenge,
      origin: 'https://clipvault.example.com',
    }),
    expectedFlow: 'register',
    expectedOrigin: 'https://clipvault.example.com',
  });
  assert.equal(expRes.ok, false);

  // Wrong origin
  const wrongOrigin = store.issue('register');
  const originRes = store.verifyAndConsume({
    challengeId: wrongOrigin.challengeId,
    clientDataJSONBase64Url: encodeClientData({
      type: 'webauthn.create',
      challenge: wrongOrigin.challenge,
      origin: 'https://evil.example.com',
    }),
    expectedFlow: 'register',
    expectedOrigin: 'https://clipvault.example.com',
  });
  assert.equal(originRes.ok, false);

  // Tampered challenge
  const tampered = store.issue('authenticate');
  const tamperedRes = store.verifyAndConsume({
    challengeId: tampered.challengeId,
    clientDataJSONBase64Url: encodeClientData({
      type: 'webauthn.get',
      challenge: 'wrong-challenge-value',
      origin: 'https://clipvault.example.com',
    }),
    expectedFlow: 'authenticate',
    expectedOrigin: 'https://clipvault.example.com',
  });
  assert.equal(tamperedRes.ok, false);
});
