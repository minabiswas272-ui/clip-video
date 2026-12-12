import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import { AsyncQueue, type AsyncQueueStats } from './resilience.ts';

/**
 * Hardened FFmpeg process manager with bounded concurrency queue,
 * active child-process tracking, readiness probing, and graceful shutdown cleanup.
 */

export const ffmpegQueue = new AsyncQueue({
  name: 'ffmpeg',
  maxConcurrent: 3,
  maxQueue: 8,
  queueTimeoutMs: 20_000,
});

const activeProcesses = new Set<ChildProcess>();
const activeTempFiles = new Set<string>();

let cachedAvailability: { available: boolean; version: string | null; checkedAt: number } | null = null;
const AVAILABILITY_CACHE_TTL_MS = 60_000;

export function trackTempFile(filePath: string): () => void {
  activeTempFiles.add(filePath);
  return () => {
    activeTempFiles.delete(filePath);
    fs.unlink(filePath, () => {});
  };
}

export function runFfmpegProcessToTempFile(
  args: string[],
  outputPath: string,
  abortSignal?: AbortSignal,
  timeoutMs = 120_000
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (abortSignal?.aborted) {
      reject(new Error('Download canceled by client.'));
      return;
    }

    const child = spawn('ffmpeg', args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      shell: false,
    });

    activeProcesses.add(child);
    activeTempFiles.add(outputPath);

    let stderr = '';
    let settled = false;

    const cleanupListeners = () => {
      if (abortSignal) {
        abortSignal.removeEventListener('abort', onAbort);
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      child.kill('SIGKILL');
      fs.unlink(outputPath, () => {});
      activeTempFiles.delete(outputPath);
      reject(new Error('Media processing timed out. Try a shorter clip or direct stream.'));
    }, timeoutMs);

    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill('SIGKILL');
      fs.unlink(outputPath, () => {});
      activeTempFiles.delete(outputPath);
      reject(new Error('Download canceled by client.'));
    };

    if (abortSignal) {
      abortSignal.addEventListener('abort', onAbort, { once: true });
    }

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 4000) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('error', (err) => {
      activeProcesses.delete(child);
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupListeners();
      reject(new Error(`FFmpeg failed to start: ${err.message}`));
    });

    child.on('close', (code) => {
      activeProcesses.delete(child);
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupListeners();
      if (code === 0 && fs.existsSync(outputPath)) {
        resolve();
      } else {
        fs.unlink(outputPath, () => {});
        activeTempFiles.delete(outputPath);
        const detail = stderr.trim().split('\n').slice(-3).join(' ');
        reject(new Error(detail || `FFmpeg exited with status ${code}`));
      }
    });
  });
}

/**
 * Runs an FFmpeg job inside the bounded concurrency queue.
 * Smoothly queues bursts instead of failing immediately when 3 jobs are active.
 */
export async function runQueuedFfmpegToTempFile(
  args: string[],
  outputPath: string,
  abortSignal?: AbortSignal,
  timeoutMs = 120_000
): Promise<void> {
  return ffmpegQueue.run(() => runFfmpegProcessToTempFile(args, outputPath, abortSignal, timeoutMs));
}

export async function checkFfmpegAvailability(): Promise<{ available: boolean; version: string | null }> {
  const now = Date.now();
  if (cachedAvailability && now - cachedAvailability.checkedAt < AVAILABILITY_CACHE_TTL_MS) {
    return {
      available: cachedAvailability.available,
      version: cachedAvailability.version,
    };
  }

  return new Promise((resolve) => {
    let settled = false;
    let output = '';

    const child = spawn('ffmpeg', ['-version'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      shell: false,
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      cachedAvailability = { available: false, version: null, checkedAt: Date.now() };
      resolve({ available: false, version: null });
    }, 3_000);

    child.stdout.on('data', (chunk: Buffer) => {
      if (output.length < 256) {
        output += chunk.toString('utf8');
      }
    });

    child.on('error', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cachedAvailability = { available: false, version: null, checkedAt: Date.now() };
      resolve({ available: false, version: null });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const firstLine = output.split(/\r?\n/)[0]?.trim() || null;
      const available = code === 0;
      cachedAvailability = { available, version: available ? firstLine : null, checkedAt: Date.now() };
      resolve({ available, version: available ? firstLine : null });
    });
  });
}

export function getFfmpegStats(): AsyncQueueStats & { trackedProcesses: number } {
  return {
    ...ffmpegQueue.getStats(),
    trackedProcesses: activeProcesses.size,
  };
}

/**
 * Gracefully terminates all in-flight FFmpeg child processes and deletes orphaned temp files.
 */
export function shutdownFfmpegService(): void {
  for (const child of activeProcesses) {
    try {
      child.kill('SIGTERM');
    } catch {
      // Ignore already-exited process
    }
  }

  if (activeProcesses.size > 0) {
    const forceTimer = setTimeout(() => {
      for (const child of activeProcesses) {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore
        }
      }
      activeProcesses.clear();
    }, 2_000);
    forceTimer.unref?.();
  }

  for (const filePath of activeTempFiles) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // Ignore already-deleted file
    }
  }
  activeTempFiles.clear();
}
