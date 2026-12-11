import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  fetchPublicUrlSafely,
  fetchWithAllowlistedRedirects,
  isPrivateOrReservedIp,
  isValidPublicHttpUrl,
  isValidYouTubeMediaHost,
  isValidYouTubeThumbnailHost,
  resolveConfinedTempFilePath,
  resolveValidatedRedirectUrl,
} from './serverSecurity.ts';

test('isValidYouTubeMediaHost allows only HTTPS googlevideo hosts without embedded credentials', () => {
  assert.equal(
    isValidYouTubeMediaHost('https://rr1---sn-example.googlevideo.com/videoplayback?id=1'),
    true
  );
  assert.equal(isValidYouTubeMediaHost('https://googlevideo.com/videoplayback'), true);

  assert.equal(isValidYouTubeMediaHost('http://rr1.googlevideo.com/videoplayback'), false);
  assert.equal(isValidYouTubeMediaHost('https://user:pass@rr1.googlevideo.com/videoplayback'), false);
  assert.equal(isValidYouTubeMediaHost('https://googlevideo.com.evil.example/videoplayback'), false);
  assert.equal(isValidYouTubeMediaHost('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isValidYouTubeMediaHost('file:///etc/passwd'), false);
});

test('isValidYouTubeThumbnailHost allows only official HTTPS YouTube thumbnail hosts', () => {
  assert.equal(
    isValidYouTubeThumbnailHost('https://img.youtube.com/vi/dQw4w9WgXcQ/maxresdefault.jpg'),
    true
  );
  assert.equal(
    isValidYouTubeThumbnailHost('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg'),
    true
  );
  assert.equal(isValidYouTubeThumbnailHost('http://img.youtube.com/vi/dQw4w9WgXcQ/hq.jpg'), false);
  assert.equal(isValidYouTubeThumbnailHost('https://127.0.0.1/vi/dQw4w9WgXcQ/hq.jpg'), false);
});

test('isPrivateOrReservedIp and isValidPublicHttpUrl block internal, loopback, and metadata targets', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.10.2'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('fe80::1'), true);
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);
  assert.equal(isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946'), false);

  assert.equal(isValidPublicHttpUrl('https://vimeo.com/76979871'), true);
  assert.equal(isValidPublicHttpUrl('http://localhost:3000/api/video-info'), false);
  assert.equal(isValidPublicHttpUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isValidPublicHttpUrl('http://metadata.google.internal/computeMetadata/v1/'), false);
  assert.equal(isValidPublicHttpUrl('file:///etc/passwd'), false);
});

test('fetchPublicUrlSafely blocks redirects to private hosts and returns finalUrl on valid hops', async () => {
  let calls = 0;
  const okFetch: typeof fetch = async () => {
    calls += 1;
    if (calls === 1) {
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://cdn.example.com/media/video.mp4' },
      });
    }
    return new Response('video-bytes', { status: 200 });
  };

  const result = await fetchPublicUrlSafely(
    'https://example.com/share/1',
    {},
    3,
    okFetch,
    async (u) => {
      if (!isValidPublicHttpUrl(u)) throw new Error('Blocked');
    }
  );
  assert.equal(result.response.status, 200);
  assert.equal(result.finalUrl, 'https://cdn.example.com/media/video.mp4');

  const ssrfRedirectFetch: typeof fetch = async () =>
    new Response(null, {
      status: 302,
      headers: { Location: 'http://169.254.169.254/latest/meta-data/' },
    });

  await assert.rejects(
    () =>
      fetchPublicUrlSafely(
        'https://example.com/redirect',
        {},
        3,
        ssrfRedirectFetch,
        async (u) => {
          if (!isValidPublicHttpUrl(u)) throw new Error('Blocked');
        }
      ),
    /Blocked unsafe redirect target/
  );
});

test('resolveValidatedRedirectUrl rejects redirects to internal or untrusted hosts', () => {
  const current = 'https://rr1.googlevideo.com/videoplayback?id=1';

  assert.equal(
    resolveValidatedRedirectUrl(
      current,
      'https://rr2.googlevideo.com/videoplayback?id=2',
      isValidYouTubeMediaHost
    ),
    'https://rr2.googlevideo.com/videoplayback?id=2'
  );
  assert.equal(
    resolveValidatedRedirectUrl(current, '/videoplayback?id=3', isValidYouTubeMediaHost),
    'https://rr1.googlevideo.com/videoplayback?id=3'
  );
  assert.equal(
    resolveValidatedRedirectUrl(
      current,
      'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
      isValidYouTubeMediaHost
    ),
    null
  );
  assert.equal(
    resolveValidatedRedirectUrl(current, 'https://evil.example/steal', isValidYouTubeMediaHost),
    null
  );
});

test('fetchWithAllowlistedRedirects follows valid allowlisted hops and blocks SSRF redirects', async () => {
  const seenUrls: string[] = [];

  const allowedFetch: typeof fetch = async (input) => {
    const url = String(input);
    seenUrls.push(url);
    if (seenUrls.length === 1) {
      return new Response(null, {
        status: 302,
        headers: { Location: 'https://rr2.googlevideo.com/final' },
      });
    }
    return new Response('ok', { status: 200 });
  };

  const okRes = await fetchWithAllowlistedRedirects(
    'https://rr1.googlevideo.com/start',
    isValidYouTubeMediaHost,
    {},
    3,
    allowedFetch
  );
  assert.equal(okRes.status, 200);
  assert.deepEqual(seenUrls, [
    'https://rr1.googlevideo.com/start',
    'https://rr2.googlevideo.com/final',
  ]);

  const maliciousRedirectFetch: typeof fetch = async () =>
    new Response(null, {
      status: 302,
      headers: { Location: 'http://127.0.0.1:3000/api/video-info' },
    });

  await assert.rejects(
    () =>
      fetchWithAllowlistedRedirects(
        'https://rr1.googlevideo.com/start',
        isValidYouTubeMediaHost,
        {},
        3,
        maliciousRedirectFetch
      ),
    /Blocked unsafe redirect target/
  );
});

test('resolveConfinedTempFilePath confines files to baseDir and rejects traversal attempts', () => {
  const tmpDir = os.tmpdir();
  const safePath = resolveConfinedTempFilePath(tmpDir, 'clipvault-1234.mp3');
  assert.equal(safePath.startsWith(path.resolve(tmpDir) + path.sep), true);

  assert.throws(() => resolveConfinedTempFilePath(tmpDir, '../etc/passwd'));
  assert.throws(() => resolveConfinedTempFilePath(tmpDir, 'nested/file.mp3'));
  assert.throws(() => resolveConfinedTempFilePath(tmpDir, 'bad\\file.mp3'));
  assert.throws(() => resolveConfinedTempFilePath(tmpDir, 'bad\0.mp3'));
});
