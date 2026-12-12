import type { CacheStats } from './cache.ts';
import type { CircuitBreakerSnapshot } from './resilience.ts';
import { checkFfmpegAvailability, getFfmpegStats } from './ffmpegService.ts';
import { getAiServiceStatus } from './geminiService.ts';

/**
 * Operational health & readiness builders for /api/health and /api/health/ready.
 * Strictly returns sanitized runtime metrics — never exposes API keys, env vars, or host secrets.
 */

export interface BackendHealthDependencies {
  startedAtMs: number;
  getCacheStats: () => CacheStats[];
  getRateLimiterStats: () => Array<{
    tier: string;
    activeClients: number;
    maxRequestsPerWindow: number;
    windowMs: number;
    totalBlocked: number;
  }>;
  getUpstreamCircuits: () => CircuitBreakerSnapshot[];
}

export function buildLivenessPayload(startedAtMs: number) {
  return {
    status: 'ok' as const,
    service: 'clipvault-backend',
    uptimeSec: Math.floor((Date.now() - startedAtMs) / 1_000),
    timestamp: new Date().toISOString(),
  };
}

export async function buildReadinessPayload(deps: BackendHealthDependencies) {
  const ffmpegCheck = await checkFfmpegAvailability();
  const ffmpegStats = getFfmpegStats();
  const aiStatus = getAiServiceStatus();
  const circuits = [
    aiStatus.circuits.gemini,
    aiStatus.circuits.decisions,
    ...deps.getUpstreamCircuits(),
  ];

  const anyCircuitOpen = circuits.some((c) => c.state === 'OPEN');
  const status = !ffmpegCheck.available
    ? ('degraded' as const)
    : anyCircuitOpen
      ? ('degraded' as const)
      : ('ready' as const);

  return {
    status,
    service: 'clipvault-backend',
    uptimeSec: Math.floor((Date.now() - deps.startedAtMs) / 1_000),
    timestamp: new Date().toISOString(),
    capabilities: {
      ffmpegAvailable: ffmpegCheck.available,
      aiConfigured: aiStatus.configured,
    },
    mediaQueue: {
      active: ffmpegStats.active,
      queued: ffmpegStats.queued,
      maxConcurrent: ffmpegStats.maxConcurrent,
      maxQueue: ffmpegStats.maxQueue,
      completed: ffmpegStats.completed,
      rejected: ffmpegStats.rejected,
      timedOut: ffmpegStats.timedOut,
    },
    caches: deps.getCacheStats(),
    rateLimiters: deps.getRateLimiterStats(),
    circuits: circuits.map((c) => ({
      name: c.name,
      state: c.state,
      consecutiveFailures: c.consecutiveFailures,
      totalTrips: c.totalTrips,
    })),
  };
}
