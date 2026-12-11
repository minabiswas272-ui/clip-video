import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeUrlHeuristics,
  computeTrustScoreAndLevel,
  detectMimeExtensionMismatch,
  evaluateNetworkProbeChecks,
  extractHtmlPageTitle,
  getRegistrableDomain,
  isKnownShortenerHost,
  isKnownTrustedHost,
  parseAiLinkVerdictJson,
  sanitizeLinkUrlForDisplay,
} from './linkIntelligence';

test('recognizes trusted platforms and URL shorteners accurately', () => {
  assert.deepEqual(isKnownTrustedHost('www.youtube.com'), { trusted: true, label: 'YouTube' });
  assert.deepEqual(isKnownTrustedHost('raw.githubusercontent.com'), {
    trusted: true,
    label: 'GitHub Raw',
  });
  assert.deepEqual(isKnownTrustedHost('unknown-blog.example.org'), {
    trusted: false,
    label: null,
  });

  assert.equal(isKnownShortenerHost('bit.ly'), true);
  assert.equal(isKnownShortenerHost('www.tinyurl.com'), true);
  assert.equal(isKnownShortenerHost('vimeo.com'), false);
});

test('computes registrable domain including multi-part ccTLDs', () => {
  assert.equal(getRegistrableDomain('cdn.videos.youtube.com'), 'youtube.com');
  assert.equal(getRegistrableDomain('media.bbc.co.uk'), 'bbc.co.uk');
  assert.equal(getRegistrableDomain('example.com'), 'example.com');
});

test('sanitizes embedded URL credentials before display', () => {
  const sanitized = sanitizeLinkUrlForDisplay('https://user:secretpass@example.com/video.mp4');
  assert.equal(sanitized, 'https://example.com/video.mp4');
});

test('gives trusted HTTPS YouTube links a high trust score', () => {
  const heuristicChecks = analyzeUrlHeuristics('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  const networkChecks = evaluateNetworkProbeChecks({
    httpStatus: 200,
    redirectChain: [
      {
        step: 1,
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        host: 'www.youtube.com',
        statusCode: 200,
        crossDomain: false,
      },
    ],
    hasHsts: true,
    isHttps: true,
    supportsResume: true,
    responseTimeMs: 140,
  });

  const result = computeTrustScoreAndLevel([...heuristicChecks, ...networkChecks]);
  assert.ok(result.trustScore >= 90, `Expected >= 90, got ${result.trustScore}`);
  assert.equal(result.riskLevel, 'trusted');
  assert.equal(result.verdictLabel, 'Verified Safe');
});

test('flags unencrypted HTTP, punycode domains, and URL shorteners', () => {
  const httpChecks = analyzeUrlHeuristics('http://xn--pple-43d.com/video.mp4');
  assert.ok(httpChecks.some((c) => c.id === 'transport-https' && c.status === 'fail'));
  assert.ok(httpChecks.some((c) => c.id === 'punycode-idn' && c.status === 'warn'));

  const shortChecks = analyzeUrlHeuristics('https://bit.ly/3xyzabc');
  assert.ok(shortChecks.some((c) => c.id === 'url-shortener' && c.status === 'warn'));
});

test('flags embedded credentials and executable downloads as high risk', () => {
  const credChecks = analyzeUrlHeuristics('https://youtube.com:pass@evil-host.net/watch');
  assert.ok(credChecks.some((c) => c.id === 'embedded-credentials' && c.status === 'fail'));
  const credScore = computeTrustScoreAndLevel(credChecks);
  assert.equal(credScore.riskLevel, 'high_risk');
  assert.ok(credScore.trustScore <= 40);

  const exeChecks = analyzeUrlHeuristics('https://files.example.org/installer.exe');
  assert.ok(exeChecks.some((c) => c.id === 'executable-extension' && c.status === 'fail'));
  const exeScore = computeTrustScoreAndLevel(exeChecks);
  assert.equal(exeScore.riskLevel, 'high_risk');
});

test('detects MIME vs file extension spoofing and clean matches', () => {
  const spoofCheck = detectMimeExtensionMismatch(
    'https://cdn.example.org/movie.mp4',
    'application/x-msdownload',
    'movie.mp4'
  );
  assert.ok(spoofCheck);
  assert.equal(spoofCheck?.status, 'fail');
  assert.match(spoofCheck?.label ?? '', /Spoofing/i);

  const htmlInsteadOfMp4 = detectMimeExtensionMismatch(
    'https://site.example.org/clip.mp4',
    'text/html; charset=utf-8',
    null
  );
  assert.equal(htmlInsteadOfMp4?.status, 'warn');

  const cleanMatch = detectMimeExtensionMismatch(
    'https://cdn.example.org/sample.mp4',
    'video/mp4',
    'sample.mp4'
  );
  assert.equal(cleanMatch?.status, 'pass');
});

test('flags cross-domain redirect chains', () => {
  const checks = evaluateNetworkProbeChecks({
    httpStatus: 200,
    redirectChain: [
      {
        step: 1,
        url: 'https://bit.ly/abc',
        host: 'bit.ly',
        statusCode: 301,
        crossDomain: false,
      },
      {
        step: 2,
        url: 'https://tracker.net/go',
        host: 'tracker.net',
        statusCode: 302,
        crossDomain: true,
      },
      {
        step: 3,
        url: 'https://downloads.unknown-site.org/file.zip',
        host: 'downloads.unknown-site.org',
        statusCode: 200,
        crossDomain: true,
      },
    ],
    hasHsts: false,
    isHttps: true,
    supportsResume: false,
    responseTimeMs: 420,
  });

  const redirectCheck = checks.find((c) => c.id === 'redirect-hygiene');
  assert.equal(redirectCheck?.status, 'warn');
  assert.match(redirectCheck?.detail ?? '', /crossing 2 different domains/);
});

test('extracts HTML title safely and parses AI verdict JSON', () => {
  const title = extractHtmlPageTitle(
    '<html><head><meta property="og:title" content="4K Nature &amp; Wildlife Reel" /><title>Fallback</title></head></html>'
  );
  assert.equal(title, '4K Nature & Wildlife Reel');

  const parsed = parseAiLinkVerdictJson(
    '```json\n{"summary":"Trusted HTTPS YouTube video link.","contentAssessment":"Standard YouTube watch page delivering streaming video.","safetySignals":["Uses HTTPS with HSTS","Zero redirects"],"recommendation":"safe_to_download"}\n```'
  );
  assert.ok(parsed);
  assert.equal(parsed?.recommendation, 'safe_to_download');
  assert.equal(parsed?.safetySignals.length, 2);

  assert.equal(parseAiLinkVerdictJson('not valid json'), null);
});
