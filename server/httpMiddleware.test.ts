import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBlockedStaticPath,
  resolveRequestId,
  sanitizeErrorMessage,
} from './httpMiddleware';

test('isBlockedStaticPath blocks backend source, dotfiles, config files, and traversal', () => {
  assert.equal(isBlockedStaticPath('/.env'), true);
  assert.equal(isBlockedStaticPath('/.env.local'), true);
  assert.equal(isBlockedStaticPath('/.git/config'), true);
  assert.equal(isBlockedStaticPath('/server.ts'), true);
  assert.equal(isBlockedStaticPath('/server/cache.ts'), true);
  assert.equal(isBlockedStaticPath('/server/geminiService.ts'), true);
  assert.equal(isBlockedStaticPath('/firestore.rules'), true);
  assert.equal(isBlockedStaticPath('/package.json'), true);
  assert.equal(isBlockedStaticPath('/assets/app.js.map'), true);
  assert.equal(isBlockedStaticPath('/%2e%2e/etc/passwd'), true);
  assert.equal(isBlockedStaticPath('/..%2fserver.ts'), true);

  // Legitimate app paths remain allowed
  assert.equal(isBlockedStaticPath('/'), false);
  assert.equal(isBlockedStaticPath('/index.html'), false);
  assert.equal(isBlockedStaticPath('/src/App.tsx'), false);
  assert.equal(isBlockedStaticPath('/assets/main.js'), false);
  assert.equal(isBlockedStaticPath('/.well-known/security.txt'), false);
  assert.equal(isBlockedStaticPath('/node_modules/.vite/deps/react.js'), false);
  assert.equal(isBlockedStaticPath('/node_modules/.vite/deps/react.js.map'), true);
  assert.equal(isBlockedStaticPath('/node_modules/.env'), true);
});

test('resolveRequestId preserves valid incoming IDs and regenerates invalid ones', () => {
  assert.equal(resolveRequestId('req_12345-abcde.9'), 'req_12345-abcde.9');

  const fromInvalid = resolveRequestId('bad id <script>');
  assert.match(fromInvalid, /^[0-9a-f-]{36}$/i);

  const fromMissing = resolveRequestId(undefined);
  assert.match(fromMissing, /^[0-9a-f-]{36}$/i);
});

test('sanitizeErrorMessage redacts secrets, tokens, internal paths, and stack traces', () => {
  const leaky = new Error(
    'Failed calling https://api.example.com?key=AIzaSyD1234567890abcdefghijk with Bearer secretToken123 at /app/applet/server/geminiService.ts:42\n    at Object.run (/app/applet/server.ts:10)'
  );
  const cleaned = sanitizeErrorMessage(leaky);

  assert.ok(!cleaned.includes('AIzaSy'));
  assert.ok(!cleaned.includes('secretToken123'));
  assert.ok(!cleaned.includes('/app/applet'));
  assert.ok(!cleaned.includes('\n'));
  assert.ok(cleaned.includes('[REDACTED]'));
});
