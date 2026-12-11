export type LinkRiskLevel = 'trusted' | 'caution' | 'high_risk' | 'blocked';

export type LinkCheckStatus = 'pass' | 'warn' | 'fail' | 'info';

export interface LinkSecurityCheck {
  id: string;
  label: string;
  status: LinkCheckStatus;
  detail: string;
  scoreDelta: number;
}

export interface RedirectHop {
  step: number;
  url: string;
  host: string;
  statusCode: number;
  crossDomain: boolean;
}

export type AiLinkRecommendation = 'safe_to_download' | 'verify_source' | 'avoid';

export interface AiLinkVerdict {
  summary: string;
  contentAssessment: string;
  safetySignals: string[];
  recommendation: AiLinkRecommendation;
}

export type AiAnalysisStatus = 'available' | 'unavailable' | 'error';

export interface LinkVerificationReport {
  inputUrl: string;
  finalUrl: string;
  hostname: string;
  platformName: string;
  platformTrusted: boolean;
  isHttps: boolean;
  httpStatus: number | null;
  responseTimeMs: number | null;
  contentType: string | null;
  contentCategory: string;
  contentLengthBytes: number | null;
  contentSizeLabel: string | null;
  filename: string | null;
  supportsResume: boolean;
  hasHsts: boolean;
  pageTitle: string | null;
  redirectChain: RedirectHop[];
  crossDomainRedirectCount: number;
  trustScore: number;
  riskLevel: LinkRiskLevel;
  verdictLabel: string;
  checks: LinkSecurityCheck[];
  aiStatus: AiAnalysisStatus;
  aiAnalysis: AiLinkVerdict | null;
  aiError: string | null;
  verifiedAt: string;
}

const TRUSTED_DOMAINS: Array<{ domain: string; label: string }> = [
  { domain: 'youtube.com', label: 'YouTube' },
  { domain: 'youtu.be', label: 'YouTube' },
  { domain: 'vimeo.com', label: 'Vimeo' },
  { domain: 'dailymotion.com', label: 'Dailymotion' },
  { domain: 'twitch.tv', label: 'Twitch' },
  { domain: 'soundcloud.com', label: 'SoundCloud' },
  { domain: 'spotify.com', label: 'Spotify' },
  { domain: 'reddit.com', label: 'Reddit' },
  { domain: 'redd.it', label: 'Reddit' },
  { domain: 'tiktok.com', label: 'TikTok' },
  { domain: 'instagram.com', label: 'Instagram' },
  { domain: 'x.com', label: 'X (Twitter)' },
  { domain: 'twitter.com', label: 'X (Twitter)' },
  { domain: 'github.com', label: 'GitHub' },
  { domain: 'githubusercontent.com', label: 'GitHub Raw' },
  { domain: 'gitlab.com', label: 'GitLab' },
  { domain: 'dropbox.com', label: 'Dropbox' },
  { domain: 'dropboxusercontent.com', label: 'Dropbox' },
  { domain: 'drive.google.com', label: 'Google Drive' },
  { domain: 'docs.google.com', label: 'Google Docs' },
  { domain: 'storage.googleapis.com', label: 'Google Cloud Storage' },
  { domain: 'wikimedia.org', label: 'Wikimedia' },
  { domain: 'wikipedia.org', label: 'Wikipedia' },
  { domain: 'archive.org', label: 'Internet Archive' },
  { domain: 'mozilla.org', label: 'Mozilla' },
  { domain: 'w3.org', label: 'W3C' },
  { domain: 'apple.com', label: 'Apple' },
  { domain: 'microsoft.com', label: 'Microsoft' },
  { domain: 'cloudflare.com', label: 'Cloudflare' },
  { domain: 'example.com', label: 'Example Domain' },
];

const SHORTENER_DOMAINS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'is.gd',
  'v.gd',
  'ow.ly',
  'rb.gy',
  'cutt.ly',
  'shorturl.at',
  'rebrand.ly',
  'buff.ly',
  'goo.gl',
  'lnkd.in',
  's.id',
  'tiny.cc',
  'bl.ink',
]);

const RISKY_EXECUTABLE_EXTENSIONS = new Set([
  'exe',
  'msi',
  'bat',
  'cmd',
  'scr',
  'pif',
  'com',
  'vbs',
  'vbe',
  'js',
  'jse',
  'wsf',
  'wsh',
  'ps1',
  'sh',
  'apk',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'jar',
  'hta',
  'iso',
  'img',
  'dll',
  'sys',
  'lnk',
]);

const RISKY_EXECUTABLE_MIMES = [
  'application/x-msdownload',
  'application/x-dosexec',
  'application/vnd.microsoft.portable-executable',
  'application/x-msdos-program',
  'application/x-executable',
  'application/x-mach-binary',
  'application/vnd.android.package-archive',
  'application/x-apple-diskimage',
  'application/x-sh',
  'application/x-shellscript',
  'application/x-bat',
  'application/hta',
  'application/java-archive',
];

const EXTENSION_MIME_EXPECTATIONS: Record<string, string[]> = {
  mp4: ['video/', 'application/octet-stream'],
  m4v: ['video/', 'application/octet-stream'],
  webm: ['video/', 'audio/', 'application/octet-stream'],
  mov: ['video/', 'application/octet-stream'],
  mkv: ['video/', 'application/octet-stream'],
  avi: ['video/', 'application/octet-stream'],
  mp3: ['audio/', 'application/octet-stream'],
  wav: ['audio/', 'application/octet-stream'],
  ogg: ['audio/', 'video/', 'application/ogg', 'application/octet-stream'],
  flac: ['audio/', 'application/octet-stream'],
  m4a: ['audio/', 'video/', 'application/octet-stream'],
  aac: ['audio/', 'application/octet-stream'],
  jpg: ['image/'],
  jpeg: ['image/'],
  png: ['image/'],
  webp: ['image/'],
  gif: ['image/'],
  svg: ['image/svg'],
  pdf: ['application/pdf', 'application/octet-stream'],
  zip: ['application/zip', 'application/x-zip', 'application/octet-stream'],
  gz: ['application/gzip', 'application/x-gzip', 'application/octet-stream'],
  json: ['application/json', 'text/plain', 'text/json'],
  csv: ['text/csv', 'text/plain', 'application/csv'],
  txt: ['text/plain'],
};

const SUSPICIOUS_URL_TOKENS = [
  'login-verify',
  'verify-account',
  'account-suspended',
  'secure-update',
  'wallet-connect',
  'free-nitro',
  'crack-keygen',
  'keygen-download',
  'urgent-billing',
  'password-reset-now',
  'paypal-verify',
  'appleid-locked',
];

export function sanitizeLinkUrlForDisplay(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.username = '';
    parsed.password = '';
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

export function normalizeHostname(host: string): string {
  return host.trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
}

export function getRegistrableDomain(hostname: string): string {
  const clean = normalizeHostname(hostname);
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  // Handle common two-part ccTLDs like co.uk, com.au, com.br
  const lastTwo = parts.slice(-2).join('.');
  const twoPartTlds = new Set(['co.uk', 'org.uk', 'com.au', 'com.br', 'co.jp', 'co.in', 'com.mx']);
  if (twoPartTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

export function isKnownTrustedHost(hostname: string): { trusted: boolean; label: string | null } {
  const clean = normalizeHostname(hostname);
  for (const entry of TRUSTED_DOMAINS) {
    if (clean === entry.domain || clean.endsWith(`.${entry.domain}`)) {
      return { trusted: true, label: entry.label };
    }
  }
  return { trusted: false, label: null };
}

export function isKnownShortenerHost(hostname: string): boolean {
  const clean = normalizeHostname(hostname);
  if (SHORTENER_DOMAINS.has(clean)) return true;
  for (const shortener of SHORTENER_DOMAINS) {
    if (clean.endsWith(`.${shortener}`)) return true;
  }
  return false;
}

export function extractUrlExtension(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const lastSegment = segments[segments.length - 1] ?? '';
    const match = /\.([a-zA-Z0-9]{1,8})$/.exec(lastSegment);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

export function isRiskyExecutableExtension(ext: string | null): boolean {
  if (!ext) return false;
  return RISKY_EXECUTABLE_EXTENSIONS.has(ext.toLowerCase().replace(/^\./, ''));
}

export function isRiskyExecutableMime(contentType: string | null): boolean {
  if (!contentType) return false;
  const mime = contentType.split(';')[0].trim().toLowerCase();
  return RISKY_EXECUTABLE_MIMES.some((risky) => mime === risky || mime.startsWith(risky));
}

function isIpLiteralHost(hostname: string): boolean {
  const unwrapped = hostname.replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(unwrapped)) return true;
  if (unwrapped.includes(':')) return true;
  return false;
}

export function analyzeUrlHeuristics(rawUrl: string): LinkSecurityCheck[] {
  const checks: LinkSecurityCheck[] = [];
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    checks.push({
      id: 'url-syntax',
      label: 'URL Structure',
      status: 'fail',
      detail: 'Link could not be parsed as a valid web URL.',
      scoreDelta: -50,
    });
    return checks;
  }

  const hostname = parsed.hostname.toLowerCase();
  const trustedMatch = isKnownTrustedHost(hostname);

  // 1. Transport encryption
  if (parsed.protocol === 'https:') {
    checks.push({
      id: 'transport-https',
      label: 'HTTPS Encryption',
      status: 'pass',
      detail: 'Connection uses encrypted HTTPS transport.',
      scoreDelta: 10,
    });
  } else {
    checks.push({
      id: 'transport-https',
      label: 'Unencrypted HTTP',
      status: 'fail',
      detail: 'Link uses plain HTTP without TLS encryption; downloads can be intercepted or altered.',
      scoreDelta: -24,
    });
  }

  // 2. Embedded credentials phishing check
  if (parsed.username || parsed.password) {
    checks.push({
      id: 'embedded-credentials',
      label: 'Embedded URL Credentials',
      status: 'fail',
      detail: 'URL contains embedded username/password tokens often used to spoof trusted domains.',
      scoreDelta: -35,
    });
  }

  // 3. Punycode / IDN homograph indicator
  const labels = hostname.split('.').filter(Boolean);
  if (labels.some((label) => label.startsWith('xn--'))) {
    checks.push({
      id: 'punycode-idn',
      label: 'Internationalized (Punycode) Domain',
      status: 'warn',
      detail: 'Domain uses Punycode encoding (xn--), which can sometimes imitate familiar brand names.',
      scoreDelta: -20,
    });
  }

  // 4. Raw IP literal
  if (isIpLiteralHost(hostname)) {
    checks.push({
      id: 'raw-ip-host',
      label: 'Raw IP Address Host',
      status: 'warn',
      detail: 'Link points directly to an IP address rather than a registered domain name.',
      scoreDelta: -18,
    });
  }

  // 5. Excessive subdomains
  if (labels.length >= 5 && !trustedMatch.trusted) {
    checks.push({
      id: 'subdomain-depth',
      label: 'Deep Subdomain Nesting',
      status: 'warn',
      detail: `Hostname contains ${labels.length} nested labels, a pattern occasionally seen in lookalike links.`,
      scoreDelta: -12,
    });
  }

  // 6. URL shortener
  if (isKnownShortenerHost(hostname)) {
    checks.push({
      id: 'url-shortener',
      label: 'Shortened Link',
      status: 'warn',
      detail: 'Source uses a URL shortener; review the resolved destination host below before saving.',
      scoreDelta: -8,
    });
  }

  // 7. Known platform reputation
  if (trustedMatch.trusted && trustedMatch.label) {
    checks.push({
      id: 'domain-reputation',
      label: 'Recognized Platform',
      status: 'pass',
      detail: `Hosted on established platform domain (${trustedMatch.label}).`,
      scoreDelta: 12,
    });
  } else if (!isIpLiteralHost(hostname)) {
    checks.push({
      id: 'domain-reputation',
      label: 'Independent Public Host',
      status: 'info',
      detail: `Domain (${normalizeHostname(hostname)}) is not on a curated major platform list; verify publisher trust.`,
      scoreDelta: 0,
    });
  }

  // 8. Suspicious bait/phishing tokens
  const lowerCombined = `${hostname}${parsed.pathname}${parsed.search}`.toLowerCase();
  const matchedToken = SUSPICIOUS_URL_TOKENS.find((token) => lowerCombined.includes(token));
  if (matchedToken && !trustedMatch.trusted) {
    checks.push({
      id: 'suspicious-tokens',
      label: 'Suspicious URL Pattern',
      status: 'warn',
      detail: `Link contains high-risk phrasing ("${matchedToken}") frequently linked to phishing or deceptive downloads.`,
      scoreDelta: -18,
    });
  }

  // 9. Executable extension in URL path
  const ext = extractUrlExtension(rawUrl);
  if (isRiskyExecutableExtension(ext)) {
    checks.push({
      id: 'executable-extension',
      label: 'Executable File Type',
      status: 'fail',
      detail: `Link targets an executable or script file (.${ext}). Only run binaries from publishers you explicitly trust.`,
      scoreDelta: -36,
    });
  }

  return checks;
}

export function detectMimeExtensionMismatch(
  rawUrl: string,
  contentType: string | null,
  dispositionFilename: string | null
): LinkSecurityCheck | null {
  const mime = contentType ? contentType.split(';')[0].trim().toLowerCase() : null;

  let declaredExt: string | null = null;
  if (dispositionFilename) {
    const m = /\.([a-zA-Z0-9]{1,8})$/.exec(dispositionFilename.trim());
    if (m) declaredExt = m[1].toLowerCase();
  }
  if (!declaredExt) {
    declaredExt = extractUrlExtension(rawUrl);
  }

  if (isRiskyExecutableMime(mime)) {
    const spoofed = declaredExt && !isRiskyExecutableExtension(declaredExt);
    return {
      id: 'mime-integrity',
      label: spoofed ? 'File Type Spoofing Detected' : 'Executable Payload Header',
      status: 'fail',
      detail: spoofed
        ? `Link claims to be a .${declaredExt} file, but the server returns an executable binary (${mime}).`
        : `Server Content-Type (${mime}) delivers an executable or installer package.`,
      scoreDelta: spoofed ? -42 : -36,
    };
  }

  if (declaredExt && isRiskyExecutableExtension(declaredExt)) {
    return {
      id: 'mime-integrity',
      label: 'Executable Filename',
      status: 'fail',
      detail: `Response filename declares executable extension (.${declaredExt}).`,
      scoreDelta: -36,
    };
  }

  if (!mime || !declaredExt) {
    return null;
  }

  const expectedPrefixes = EXTENSION_MIME_EXPECTATIONS[declaredExt];
  if (!expectedPrefixes) {
    return null;
  }

  const matches = expectedPrefixes.some((prefix) =>
    prefix.endsWith('/') ? mime.startsWith(prefix) : mime === prefix || mime.startsWith(prefix)
  );

  if (matches) {
    return {
      id: 'mime-integrity',
      label: 'File & MIME Match',
      status: 'pass',
      detail: `Declared .${declaredExt} file matches server Content-Type (${mime}).`,
      scoreDelta: 6,
    };
  }

  if (mime === 'text/html' || mime === 'application/xhtml+xml') {
    return {
      id: 'mime-integrity',
      label: 'Webpage Instead of Direct File',
      status: 'warn',
      detail: `Link ends in .${declaredExt} but server returned an HTML webpage (${mime}) rather than the raw file.`,
      scoreDelta: -14,
    };
  }

  return {
    id: 'mime-integrity',
    label: 'MIME / Extension Mismatch',
    status: 'warn',
    detail: `Link suggests .${declaredExt}, but server responded with ${mime}.`,
    scoreDelta: -16,
  };
}

export function evaluateNetworkProbeChecks(params: {
  httpStatus: number | null;
  redirectChain: RedirectHop[];
  hasHsts: boolean;
  isHttps: boolean;
  supportsResume: boolean;
  responseTimeMs: number | null;
  probeError?: string | null;
}): LinkSecurityCheck[] {
  const checks: LinkSecurityCheck[] = [];

  // 1. Live Reachability
  if (params.probeError || params.httpStatus === null) {
    checks.push({
      id: 'reachability',
      label: 'Destination Reachability',
      status: 'fail',
      detail: params.probeError || 'Could not establish a live response from the destination server.',
      scoreDelta: -32,
    });
  } else if (params.httpStatus >= 200 && params.httpStatus < 300) {
    const latencyText =
      params.responseTimeMs !== null ? ` in ${Math.round(params.responseTimeMs)} ms` : '';
    checks.push({
      id: 'reachability',
      label: 'Live Server Response',
      status: 'pass',
      detail: `Destination responded HTTP ${params.httpStatus} OK${latencyText}.`,
      scoreDelta: 8,
    });
  } else if (params.httpStatus === 401 || params.httpStatus === 403) {
    checks.push({
      id: 'reachability',
      label: 'Access Restricted',
      status: 'warn',
      detail: `Server returned HTTP ${params.httpStatus} (login, region, or anti-bot gate may restrict direct download).`,
      scoreDelta: -10,
    });
  } else if (params.httpStatus === 404 || params.httpStatus === 410) {
    checks.push({
      id: 'reachability',
      label: 'Broken Link',
      status: 'fail',
      detail: `Server returned HTTP ${params.httpStatus} — this resource appears removed or missing.`,
      scoreDelta: -30,
    });
  } else if (params.httpStatus >= 500) {
    checks.push({
      id: 'reachability',
      label: 'Upstream Server Error',
      status: 'fail',
      detail: `Destination host returned HTTP ${params.httpStatus}; server is currently unhealthy.`,
      scoreDelta: -24,
    });
  } else {
    checks.push({
      id: 'reachability',
      label: 'HTTP Status',
      status: 'info',
      detail: `Server responded with HTTP ${params.httpStatus}.`,
      scoreDelta: 0,
    });
  }

  // 2. Redirect Chain Hygiene
  const redirectCount = Math.max(0, params.redirectChain.length - 1);
  const crossDomainCount = params.redirectChain.filter((h) => h.crossDomain).length;
  if (redirectCount === 0) {
    checks.push({
      id: 'redirect-hygiene',
      label: 'Direct Route',
      status: 'pass',
      detail: 'No redirects detected; URL resolves directly to its final host.',
      scoreDelta: 4,
    });
  } else if (crossDomainCount === 0 && redirectCount <= 2) {
    checks.push({
      id: 'redirect-hygiene',
      label: 'Clean Same-Domain Redirect',
      status: 'pass',
      detail: `Followed ${redirectCount} safe same-domain ${redirectCount === 1 ? 'redirect' : 'redirects'}.`,
      scoreDelta: 2,
    });
  } else if (crossDomainCount > 0) {
    checks.push({
      id: 'redirect-hygiene',
      label: 'Cross-Domain Redirects',
      status: 'warn',
      detail: `Traced ${redirectCount} ${redirectCount === 1 ? 'hop' : 'hops'} crossing ${crossDomainCount} different ${crossDomainCount === 1 ? 'domain' : 'domains'}. Verify the final host.`,
      scoreDelta: -Math.min(24, crossDomainCount * 10),
    });
  } else {
    checks.push({
      id: 'redirect-hygiene',
      label: 'Multi-Hop Redirect Chain',
      status: 'warn',
      detail: `Link bounced through ${redirectCount} redirects before reaching its destination.`,
      scoreDelta: -10,
    });
  }

  // 3. HSTS Header
  if (params.isHttps && params.hasHsts) {
    checks.push({
      id: 'hsts',
      label: 'HSTS Protection',
      status: 'pass',
      detail: 'Server enforces Strict-Transport-Security to prevent HTTPS downgrade attacks.',
      scoreDelta: 4,
    });
  }

  // 4. Resumable Transfers
  if (params.supportsResume) {
    checks.push({
      id: 'resumable-transfer',
      label: 'Resumable Downloads',
      status: 'info',
      detail: 'Host advertises byte-range support (Accept-Ranges) for reliable large downloads.',
      scoreDelta: 2,
    });
  }

  return checks;
}

const CRITICAL_FAIL_CHECK_IDS = new Set([
  'embedded-credentials',
  'executable-extension',
  'mime-integrity',
  'url-syntax',
]);

export function computeTrustScoreAndLevel(checks: LinkSecurityCheck[]): {
  trustScore: number;
  riskLevel: LinkRiskLevel;
  verdictLabel: string;
} {
  let score = 74;
  let hasCriticalFail = false;
  let hasReachabilityFail = false;

  for (const check of checks) {
    score += check.scoreDelta;
    if (check.status === 'fail' && CRITICAL_FAIL_CHECK_IDS.has(check.id)) {
      hasCriticalFail = true;
    }
    if (check.status === 'fail' && check.id === 'reachability') {
      hasReachabilityFail = true;
    }
  }

  if (hasCriticalFail) {
    score = Math.min(score, 40);
  } else if (hasReachabilityFail) {
    score = Math.min(score, 54);
  }

  const trustScore = Math.max(0, Math.min(100, Math.round(score)));

  if (trustScore >= 78) {
    return { trustScore, riskLevel: 'trusted', verdictLabel: 'Verified Safe' };
  }
  if (trustScore >= 45) {
    return { trustScore, riskLevel: 'caution', verdictLabel: 'Review Caution' };
  }
  return { trustScore, riskLevel: 'high_risk', verdictLabel: 'High Risk' };
}

function decodeBasicHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

export function extractHtmlPageTitle(htmlSnippet: string): string | null {
  if (!htmlSnippet) return null;
  const ogMatch =
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,300})["']/i.exec(htmlSnippet) ??
    /<meta[^>]+content=["']([^"']{1,300})["'][^>]+property=["']og:title["']/i.exec(htmlSnippet);
  const titleMatch = /<title[^>]*>([\s\S]{1,300}?)<\/title>/i.exec(htmlSnippet);
  const raw = ogMatch?.[1] ?? titleMatch?.[1] ?? '';
  const cleaned = decodeBasicHtmlEntities(raw.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > 160 ? `${cleaned.slice(0, 157)}...` : cleaned;
}

const VALID_RECOMMENDATIONS = new Set<AiLinkRecommendation>([
  'safe_to_download',
  'verify_source',
  'avoid',
]);

export function parseAiLinkVerdictJson(rawText: string | undefined | null): AiLinkVerdict | null {
  if (!rawText || typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  let jsonCandidate = trimmed;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced?.[1]) {
    jsonCandidate = fenced[1].trim();
  }

  try {
    const parsed = JSON.parse(jsonCandidate) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
    const contentAssessment =
      typeof parsed.contentAssessment === 'string' ? parsed.contentAssessment.trim() : '';
    const rawRec = typeof parsed.recommendation === 'string' ? parsed.recommendation.trim() : '';
    const recommendation: AiLinkRecommendation = VALID_RECOMMENDATIONS.has(
      rawRec as AiLinkRecommendation
    )
      ? (rawRec as AiLinkRecommendation)
      : 'verify_source';

    const rawSignals = Array.isArray(parsed.safetySignals) ? parsed.safetySignals : [];
    const safetySignals = rawSignals
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .map((s) => s.trim().slice(0, 180))
      .slice(0, 5);

    if (!summary || !contentAssessment) {
      return null;
    }

    return {
      summary: summary.slice(0, 320),
      contentAssessment: contentAssessment.slice(0, 260),
      safetySignals,
      recommendation,
    };
  } catch {
    return null;
  }
}
