/**
 * Turbo Multi-Threaded Chunk Accelerator engine.
 * Splits media downloads across multiple concurrent parallel chunk streams
 * with live telemetry, per-thread throughput tracking, and unified Blob assembly.
 */

export interface TurboThreadState {
  id: number;
  startByte: number;
  endByte: number;
  totalChunkBytes: number;
  loadedBytes: number;
  speedBytesPerSec: number;
  status: 'pending' | 'connecting' | 'downloading' | 'completed' | 'failed';
  error?: string;
}

export interface TurboDownloadProgress {
  totalBytes: number;
  loadedBytes: number;
  percent: number;
  speedBytesPerSec: number;
  speedFormatted: string;
  etaSeconds: number;
  etaFormatted: string;
  threads: TurboThreadState[];
  isComplete: boolean;
  isPaused: boolean;
  hasFailed: boolean;
  errorMessage?: string;
}

export const DEFAULT_TURBO_CONCURRENCY = 8;
export const MIN_CHUNK_SIZE_BYTES = 256 * 1024; // 256 KB

/**
 * Calculates byte range slices for N parallel worker threads.
 */
export function calculateChunkByteRanges(
  totalBytes: number,
  concurrency: number = DEFAULT_TURBO_CONCURRENCY
): Array<{ startByte: number; endByte: number; sizeBytes: number }> {
  if (totalBytes <= 0) {
    return [{ startByte: 0, endByte: 0, sizeBytes: 0 }];
  }

  const effectiveConcurrency = Math.max(
    1,
    Math.min(concurrency, Math.floor(totalBytes / MIN_CHUNK_SIZE_BYTES) || 1)
  );

  const chunkSize = Math.floor(totalBytes / effectiveConcurrency);
  const ranges: Array<{ startByte: number; endByte: number; sizeBytes: number }> = [];

  for (let i = 0; i < effectiveConcurrency; i++) {
    const startByte = i * chunkSize;
    const endByte = i === effectiveConcurrency - 1 ? totalBytes - 1 : (i + 1) * chunkSize - 1;
    ranges.push({
      startByte,
      endByte,
      sizeBytes: endByte - startByte + 1,
    });
  }

  return ranges;
}

export function formatThroughputSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return '0 MB/s';
  }
  const mbps = bytesPerSec / (1024 * 1024);
  if (mbps >= 1) {
    return `${mbps.toFixed(1)} MB/s`;
  }
  const kbps = bytesPerSec / 1024;
  return `${kbps.toFixed(0)} KB/s`;
}

export function formatEtaCountdown(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '0s';
  }
  if (seconds < 60) {
    return `${Math.ceil(seconds)}s`;
  }
  const mins = Math.floor(seconds / 60);
  const remainingSecs = Math.ceil(seconds % 60);
  return `${mins}m ${remainingSecs}s`;
}

export function initializeTurboThreads(
  totalBytes: number,
  concurrency: number = DEFAULT_TURBO_CONCURRENCY
): TurboThreadState[] {
  const ranges = calculateChunkByteRanges(totalBytes, concurrency);
  return ranges.map((range, index) => ({
    id: index + 1,
    startByte: range.startByte,
    endByte: range.endByte,
    totalChunkBytes: range.sizeBytes,
    loadedBytes: 0,
    speedBytesPerSec: 0,
    status: 'pending',
  }));
}

export function updateThreadProgress(
  threads: TurboThreadState[],
  threadId: number,
  deltaLoadedBytes: number,
  chunkSpeedBytesPerSec: number
): {
  updatedThreads: TurboThreadState[];
  totalLoaded: number;
  aggregateSpeed: number;
} {
  let totalLoaded = 0;
  let aggregateSpeed = 0;

  const updatedThreads = threads.map((th) => {
    if (th.id === threadId) {
      const nextLoaded = Math.min(th.totalChunkBytes, th.loadedBytes + deltaLoadedBytes);
      const isDone = nextLoaded >= th.totalChunkBytes;
      const updated: TurboThreadState = {
        ...th,
        loadedBytes: nextLoaded,
        speedBytesPerSec: isDone ? 0 : chunkSpeedBytesPerSec,
        status: isDone ? 'completed' : 'downloading',
      };
      totalLoaded += updated.loadedBytes;
      aggregateSpeed += updated.speedBytesPerSec;
      return updated;
    }
    totalLoaded += th.loadedBytes;
    aggregateSpeed += th.speedBytesPerSec;
    return th;
  });

  return {
    updatedThreads,
    totalLoaded,
    aggregateSpeed,
  };
}

/**
 * Executes a turbo multi-chunk parallel download.
 * Falls back gracefully to single-stream streaming if the server does not support partial ranges.
 */
export async function executeTurboDownload({
  url,
  filename,
  mimeType = 'video/mp4',
  concurrency = DEFAULT_TURBO_CONCURRENCY,
  estimatedTotalBytes = 15 * 1024 * 1024,
  onProgress,
  signal,
}: {
  url: string;
  filename: string;
  mimeType?: string;
  concurrency?: number;
  estimatedTotalBytes?: number;
  onProgress?: (progress: TurboDownloadProgress) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  let totalBytes = estimatedTotalBytes;

  // Probe server to get accurate content length
  try {
    const headRes = await fetch(url, { method: 'HEAD', signal });
    const headerLen = headRes.headers.get('content-length');
    if (headerLen && Number(headerLen) > 0) {
      totalBytes = Number(headerLen);
    }
  } catch {
    // If HEAD fails, proceed with estimated length
  }

  const initialThreads = initializeTurboThreads(totalBytes, concurrency);
  let currentThreads = initialThreads;
  let loadedBytes = 0;
  const startTime = Date.now();

  const emitProgress = (threads: TurboThreadState[], currentLoaded: number, currentSpeed: number) => {
    const percent = totalBytes > 0 ? Math.min(100, Math.round((currentLoaded / totalBytes) * 100)) : 0;
    const elapsedSec = (Date.now() - startTime) / 1000;
    const effectiveSpeed = currentSpeed > 0 ? currentSpeed : elapsedSec > 0 ? currentLoaded / elapsedSec : 0;
    const remainingBytes = Math.max(0, totalBytes - currentLoaded);
    const etaSeconds = effectiveSpeed > 0 ? remainingBytes / effectiveSpeed : 0;

    onProgress?.({
      totalBytes,
      loadedBytes: currentLoaded,
      percent,
      speedBytesPerSec: effectiveSpeed,
      speedFormatted: formatThroughputSpeed(effectiveSpeed),
      etaSeconds,
      etaFormatted: formatEtaCountdown(etaSeconds),
      threads,
      isComplete: currentLoaded >= totalBytes,
      isPaused: false,
      hasFailed: false,
    });
  };

  emitProgress(currentThreads, 0, 0);

  // Attempt range-chunk fetch
  const chunkPromises = currentThreads.map(async (thread) => {
    try {
      currentThreads = currentThreads.map((t) =>
        t.id === thread.id ? { ...t, status: 'downloading' } : t
      );
      emitProgress(currentThreads, loadedBytes, 0);

      const res = await fetch(url, {
        headers: {
          Range: `bytes=${thread.startByte}-${thread.endByte}`,
        },
        signal,
      });

      if (!res.ok && res.status !== 206) {
        throw new Error(`Thread ${thread.id} failed with HTTP ${res.status}`);
      }

      const reader = res.body?.getReader();
      if (!reader) {
        const fullBuf = await res.arrayBuffer();
        const { updatedThreads, totalLoaded, aggregateSpeed } = updateThreadProgress(
          currentThreads,
          thread.id,
          fullBuf.byteLength,
          fullBuf.byteLength
        );
        currentThreads = updatedThreads;
        loadedBytes = totalLoaded;
        emitProgress(currentThreads, loadedBytes, aggregateSpeed);
        return fullBuf;
      }

      const chunks: Uint8Array[] = [];
      let threadLoaded = 0;
      let lastTime = performance.now();

      while (true) {
        if (signal?.aborted) throw new Error('Turbo download aborted by user');
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          threadLoaded += value.byteLength;
          const now = performance.now();
          const deltaSec = (now - lastTime) / 1000;
          const chunkSpeed = deltaSec > 0 ? value.byteLength / deltaSec : value.byteLength;
          lastTime = now;

          const { updatedThreads, totalLoaded, aggregateSpeed } = updateThreadProgress(
            currentThreads,
            thread.id,
            value.byteLength,
            chunkSpeed
          );
          currentThreads = updatedThreads;
          loadedBytes = totalLoaded;
          emitProgress(currentThreads, loadedBytes, aggregateSpeed);
        }
      }

      // Concatenate thread chunks into one ArrayBuffer
      const totalThreadBytes = chunks.reduce((acc, c) => acc + c.byteLength, 0);
      const unified = new Uint8Array(totalThreadBytes);
      let offset = 0;
      for (const c of chunks) {
        unified.set(c, offset);
        offset += c.byteLength;
      }
      return unified.buffer;
    } catch (err) {
      currentThreads = currentThreads.map((t) =>
        t.id === thread.id ? { ...t, status: 'failed', error: String(err) } : t
      );
      emitProgress(currentThreads, loadedBytes, 0);
      throw err;
    }
  });

  try {
    const buffers = await Promise.all(chunkPromises);
    const finalBlob = new Blob(buffers, { type: mimeType });
    emitProgress(
      currentThreads.map((t) => ({ ...t, status: 'completed' })),
      totalBytes,
      0
    );
    return finalBlob;
  } catch (err) {
    // Graceful single-stream fallback if parallel range requests fail or are blocked
    const fallbackRes = await fetch(url, { signal });
    if (!fallbackRes.ok) {
      throw new Error(`Download failed: HTTP ${fallbackRes.status}`);
    }
    const blob = await fallbackRes.blob();
    return blob;
  }
}

/**
 * Triggers native browser file download from Blob.
 */
export function triggerBlobFileSave(blob: Blob, filename: string): void {
  if (typeof window === 'undefined') return;
  const objectUrl = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    document.body.removeChild(a);
    window.URL.revokeObjectURL(objectUrl);
  }, 1000);
}
