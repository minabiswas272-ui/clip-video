import dns from 'node:dns';
import net from 'node:net';
import path from 'node:path';

const ALLOWED_THUMBNAIL_HOSTS = new Set([
  'img.youtube.com',
  'i.ytimg.com',
  'i9.ytimg.com',
]);

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

export function isValidYouTubeMediaHost(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'googlevideo.com' || host.endsWith('.googlevideo.com');
  } catch {
    return false;
  }
}

export function isValidYouTubeThumbnailHost(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return ALLOWED_THUMBNAIL_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const version = net.isIP(ip);
  if (version === 4) {
    return isPrivateIPv4(ip);
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) {
        return isPrivateIPv4(mapped);
      }
      // Hex form e.g. ::ffff:7f00:1
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (Number.isFinite(hi) && Number.isFinite(lo)) {
          const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateIPv4(v4);
        }
      }
      return true;
    }
    const firstHextet = parseInt(ip.split(':')[0] || '0', 16);
    if (!Number.isFinite(firstHextet)) return true;
    // fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast)
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

export function isValidPublicHttpUrl(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (!host) return false;
    if (
      BLOCKED_HOSTNAMES.has(host) ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    const unwrapped = host.replace(/^\[|\]$/g, '');
    if (net.isIP(unwrapped) !== 0) {
      return !isPrivateOrReservedIp(unwrapped);
    }
    if (!host.includes('.')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function assertPublicHostnameResolvesSafely(rawUrl: string): Promise<URL> {
  if (!isValidPublicHttpUrl(rawUrl)) {
    throw new Error('Only public http:// and https:// URLs are allowed.');
  }
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Blocked request to private or loopback IP address.');
    }
    return parsed;
  }

  const records = await dns.promises.lookup(host, { all: true });
  if (!records.length) {
    throw new Error('Could not resolve destination hostname.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Blocked request resolving to a private or internal network address.');
    }
  }
  return parsed;
}

export function resolveValidatedRedirectUrl(
  currentUrl: string,
  locationHeader: string,
  isAllowedUrl: (url: string) => boolean
): string | null {
  const trimmedLocation = locationHeader.trim();
  if (!trimmedLocation) return null;
  try {
    const resolved = new URL(trimmedLocation, currentUrl).toString();
    return isAllowedUrl(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

export async function fetchWithAllowlistedRedirects(
  initialUrl: string,
  isAllowedUrl: (url: string) => boolean,
  init: RequestInit = {},
  maxRedirects = 3,
  fetchImpl: typeof fetch = fetch
): Promise<globalThis.Response> {
  if (!isAllowedUrl(initialUrl)) {
    throw new Error('Blocked outbound request to untrusted host.');
  }

  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetchImpl(currentUrl, {
      ...init,
      redirect: 'manual',
    });

    if (!REDIRECT_STATUSES.has(response.status)) {
      return response;
    }

    const location = response.headers.get('location');
    if (!location) {
      return response;
    }

    if (hop === maxRedirects) {
      throw new Error('Upstream media host exceeded maximum redirect limit.');
    }

    const nextUrl = resolveValidatedRedirectUrl(currentUrl, location, isAllowedUrl);
    if (!nextUrl) {
      throw new Error('Blocked unsafe redirect target from upstream host.');
    }

    currentUrl = nextUrl;
  }

  throw new Error('Upstream media host exceeded maximum redirect limit.');
}

export async function fetchPublicUrlSafely(
  initialUrl: string,
  init: RequestInit = {},
  maxRedirects = 5,
  fetchImpl: typeof fetch = fetch,
  validateUrl: (url: string) => Promise<unknown> = assertPublicHostnameResolvesSafely
): Promise<{ response: globalThis.Response; finalUrl: string }> {
  await validateUrl(initialUrl);
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const response = await fetchImpl(currentUrl, {
      ...init,
      redirect: 'manual',
    });

    if (!REDIRECT_STATUSES.has(response.status)) {
      return { response, finalUrl: currentUrl };
    }

    const location = response.headers.get('location');
    if (!location) {
      return { response, finalUrl: currentUrl };
    }

    if (hop === maxRedirects) {
      throw new Error('URL exceeded maximum redirect limit.');
    }

    const nextUrl = resolveValidatedRedirectUrl(currentUrl, location, isValidPublicHttpUrl);
    if (!nextUrl) {
      throw new Error('Blocked unsafe redirect target.');
    }
    await validateUrl(nextUrl);
    currentUrl = nextUrl;
  }

  throw new Error('URL exceeded maximum redirect limit.');
}

export function resolveConfinedTempFilePath(baseDir: string, filename: string): string {
  if (
    !filename ||
    filename.includes('/') ||
    filename.includes('\\') ||
    filename.includes('..') ||
    filename.includes('\0')
  ) {
    throw new Error('Invalid temporary filename.');
  }

  const resolvedBase = path.resolve(baseDir);
  const candidatePath = path.resolve(resolvedBase, filename);
  if (!candidatePath.startsWith(resolvedBase + path.sep)) {
    throw new Error('Temporary path escapes base directory.');
  }
  return candidatePath;
}
