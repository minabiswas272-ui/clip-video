import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extractErrorMessage, redactSensitiveValues, toSafeString } from './errorUtils.ts';

describe('redactSensitiveValues', () => {
  it('redacts Google API keys, secret tokens, bearer headers, and query params', () => {
    const raw =
      'Request to https://generativelanguage.googleapis.com/v1?key=AIzaSySecretKey1234567890abcdef failed with Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig and sk-proj-1234567890abcdefghij';
    const cleaned = redactSensitiveValues(raw);
    assert.equal(cleaned.includes('AIzaSySecretKey'), false);
    assert.equal(cleaned.includes('eyJhbGciOiJIUzI1NiJ9'), false);
    assert.equal(cleaned.includes('sk-proj-1234567890'), false);
    assert.equal(cleaned.includes('[REDACTED'), true);
  });
});

describe('extractErrorMessage', () => {
  it('returns plain non-empty strings unchanged', () => {
    assert.equal(
      extractErrorMessage('Invalid YouTube video ID.', 'Fallback'),
      'Invalid YouTube video ID.'
    );
  });

  it('redacts embedded API keys inside extracted error messages', () => {
    const leaked = {
      error: {
        code: 403,
        message: 'API key AIzaSyFakeSecretKey1234567890abcdef is invalid',
      },
    };
    const result = extractErrorMessage(leaked, 'Fallback');
    assert.equal(result.includes('AIzaSyFakeSecretKey'), false);
    assert.equal(result, 'API key [REDACTED_KEY] is invalid');
  });

  it('extracts message from Google Cloud / gateway { code, message, status } objects', () => {
    const gatewayError = {
      code: 503,
      message: 'Service temporarily unavailable',
      status: 'UNAVAILABLE',
    };
    assert.equal(
      extractErrorMessage(gatewayError, 'Fallback'),
      'Service temporarily unavailable'
    );
  });

  it('unwraps nested { error: { code, message } } payloads', () => {
    const nested = {
      error: {
        code: 401,
        message: 'Authentication required for this endpoint.',
        status: 'UNAUTHENTICATED',
      },
    };
    assert.equal(
      extractErrorMessage(nested, 'Fallback'),
      'Authentication required for this endpoint.'
    );
  });

  it('unwraps JSON-stringified Gemini SDK error messages inside Error instances', () => {
    const sdkErr = new Error(
      JSON.stringify({
        error: {
          code: 503,
          message: 'The model is overloaded. Please try again later.',
          status: 'UNAVAILABLE',
        },
      })
    );
    assert.equal(
      extractErrorMessage(sdkErr, 'Fallback'),
      'The model is overloaded. Please try again later.'
    );
  });

  it('falls back cleanly when only an error code is present', () => {
    assert.equal(
      extractErrorMessage({ code: 502 }, 'Fallback'),
      'Request failed (error code 502).'
    );
  });

  it('returns fallback for null, undefined, empty string, or empty object', () => {
    assert.equal(extractErrorMessage(null, 'Fallback message'), 'Fallback message');
    assert.equal(extractErrorMessage(undefined, 'Fallback message'), 'Fallback message');
    assert.equal(extractErrorMessage('   ', 'Fallback message'), 'Fallback message');
    assert.equal(extractErrorMessage({}, 'Fallback message'), 'Fallback message');
  });

  it('never returns a non-string even for deeply nested or circular-like structures', () => {
    const deep = { error: { error: { error: { error: { error: { code: 500 } } } } } };
    const result = extractErrorMessage(deep, 'Safe fallback');
    assert.equal(typeof result, 'string');
    assert.equal(result, 'Safe fallback');
  });

  it('rejects [object Object] and object, object strings and returns safe fallback', () => {
    assert.equal(extractErrorMessage('[object Object]', 'Fallback'), 'Fallback');
    assert.equal(extractErrorMessage(new Error('[object Object]'), 'Fallback'), 'Fallback');
    assert.equal(extractErrorMessage('object, object', 'Fallback'), 'Fallback');
    assert.equal(
      extractErrorMessage({ error: { message: '[object Object]' } }, 'Fallback'),
      'Fallback'
    );
  });
});

describe('toSafeString', () => {
  it('returns strings and finite numbers, rejecting objects', () => {
    assert.equal(toSafeString('hello', 'fb'), 'hello');
    assert.equal(toSafeString(42, 'fb'), '42');
    assert.equal(toSafeString({ code: 500, message: 'boom' }, 'fb'), 'fb');
    assert.equal(toSafeString(null, 'fb'), 'fb');
  });
});
