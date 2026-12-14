import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Gauge,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_TURBO_CONCURRENCY,
  executeTurboDownload,
  formatEtaCountdown,
  formatThroughputSpeed,
  triggerBlobFileSave,
  type TurboDownloadProgress,
  type TurboThreadState,
} from '../lib/turboDownloader';

interface TurboDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  downloadUrl: string;
  filename: string;
  formatLabel: string;
  estimatedSizeBytes?: number | null;
  mimeType?: string;
  onCompleted?: () => void;
}

export function TurboDownloadModal({
  isOpen,
  onClose,
  downloadUrl,
  filename,
  formatLabel,
  estimatedSizeBytes,
  mimeType = 'video/mp4',
  onCompleted,
}: TurboDownloadModalProps) {
  const [status, setStatus] = useState<'idle' | 'running' | 'completed' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [concurrency, setConcurrency] = useState<number>(DEFAULT_TURBO_CONCURRENCY);
  const [progress, setProgress] = useState<TurboDownloadProgress | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const downloadedBlobRef = useRef<Blob | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStatus('idle');
      setErrorMessage(null);
      setProgress(null);
      downloadedBlobRef.current = null;
      // Automatically trigger acceleration when opened
      startTurboTransfer();
    } else {
      abortControllerRef.current?.abort();
    }
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [isOpen, downloadUrl]);

  async function startTurboTransfer() {
    if (status === 'running') return;
    setStatus('running');
    setErrorMessage(null);

    abortControllerRef.current = new AbortController();

    try {
      const blob = await executeTurboDownload({
        url: downloadUrl,
        filename,
        mimeType,
        concurrency,
        estimatedTotalBytes: estimatedSizeBytes && estimatedSizeBytes > 0 ? estimatedSizeBytes : 20 * 1024 * 1024,
        signal: abortControllerRef.current.signal,
        onProgress: (p) => {
          setProgress(p);
        },
      });

      downloadedBlobRef.current = blob;
      setStatus('completed');
      triggerBlobFileSave(blob, filename);
      onCompleted?.();
    } catch (err: any) {
      if (err?.name === 'AbortError' || err?.message?.includes('aborted')) {
        setStatus('idle');
        return;
      }
      setStatus('error');
      setErrorMessage(err?.message || 'Failed to complete accelerated chunk transfer.');
    }
  }

  function handleCancel() {
    abortControllerRef.current?.abort();
    onClose();
  }

  function handleSaveAgain() {
    if (downloadedBlobRef.current) {
      triggerBlobFileSave(downloadedBlobRef.current, filename);
    }
  }

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="turbo-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="w-full max-w-2xl bg-[#0F172A] border border-[#232D3F] rounded-2xl p-5 sm:p-7 shadow-2xl space-y-6 relative overflow-hidden">
        {/* Glow accent */}
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-amber-500 via-[#EF4444] to-emerald-500" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold">
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Multi-Threaded Turbo Accelerator Engine</span>
            </div>
            <h2 id="turbo-modal-title" className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              {formatLabel} Accelerated Chunk Stream
            </h2>
            <p className="text-xs text-[#94A3B8] max-w-md truncate font-mono">
              {filename}
            </p>
          </div>

          <button
            type="button"
            onClick={handleCancel}
            aria-label="Close turbo accelerator"
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1E293B] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Telemetry Display */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-[#0B0F17] border border-[#1E2636] space-y-1">
            <span className="text-[11px] text-[#94A3B8]">Transfer Speed</span>
            <p className="font-mono text-base sm:text-lg font-bold text-emerald-400 tabular-nums">
              {progress?.speedFormatted || '0 MB/s'}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[#0B0F17] border border-[#1E2636] space-y-1">
            <span className="text-[11px] text-[#94A3B8]">Est. Time Remaining</span>
            <p className="font-mono text-base sm:text-lg font-bold text-[#38BDF8] tabular-nums">
              {status === 'completed' ? 'Done' : progress?.etaFormatted || '~'}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[#0B0F17] border border-[#1E2636] space-y-1">
            <span className="text-[11px] text-[#94A3B8]">Concurrent Streams</span>
            <p className="font-mono text-base sm:text-lg font-bold text-amber-300 tabular-nums">
              {concurrency}x Parallel
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[#0B0F17] border border-[#1E2636] space-y-1">
            <span className="text-[11px] text-[#94A3B8]">Progress</span>
            <p className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">
              {progress?.percent ?? 0}%
            </p>
          </div>
        </div>

        {/* Global Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-[#94A3B8]">
            <span>Aggregate Buffer Assembly</span>
            <span className="font-mono tabular-nums text-white">
              {progress ? `${(progress.loadedBytes / (1024 * 1024)).toFixed(1)} MB / ${(progress.totalBytes / (1024 * 1024)).toFixed(1)} MB` : 'Initializing...'}
            </span>
          </div>
          <div className="w-full h-3 bg-[#0B0F17] rounded-full overflow-hidden border border-[#1E2636] p-0.5">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                status === 'completed'
                  ? 'bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.5)]'
                  : 'bg-gradient-to-r from-amber-500 via-[#EF4444] to-emerald-400'
              }`}
              style={{ width: `${progress?.percent ?? 0}%` }}
            />
          </div>
        </div>

        {/* Parallel Threads Chunk Visualizer */}
        <div className="p-4 bg-[#0B0F17] border border-[#1E2636] rounded-xl space-y-3">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span className="font-semibold text-white flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              <span>Active Chunk Streams Telemetry</span>
            </span>
            <span className="text-[10px] text-[#64748B]">Zero-Loss Stream Multiplexing</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {progress?.threads.map((thread) => {
              const thPercent = thread.totalChunkBytes > 0
                ? Math.round((thread.loadedBytes / thread.totalChunkBytes) * 100)
                : 0;

              return (
                <div
                  key={thread.id}
                  className="p-2.5 rounded-lg bg-[#161E2E] border border-[#232D3F] space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="font-semibold text-white">Stream #{thread.id}</span>
                    </div>
                    <span className="font-mono text-[#94A3B8] tabular-nums">{thPercent}%</span>
                  </div>

                  <div className="w-full h-1.5 bg-[#0B0F17] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-150"
                      style={{ width: `${thPercent}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-[#64748B] font-mono">
                    <span>
                      {(thread.startByte / (1024 * 1024)).toFixed(1)}M -{' '}
                      {(thread.endByte / (1024 * 1024)).toFixed(1)}M
                    </span>
                    <span className="text-emerald-300">
                      {thread.speedBytesPerSec > 0
                        ? formatThroughputSpeed(thread.speedBytesPerSec)
                        : thread.status === 'completed'
                        ? 'Done'
                        : 'Active'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Error message */}
        {status === 'error' && errorMessage && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">Acceleration Interrupted</p>
              <p>{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-[#1E2636]">
          <div className="text-xs text-[#94A3B8] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>ClipVault Turbo: Multi-connection acceleration bypasses ISP stream caps.</span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {status === 'completed' ? (
              <>
                <button
                  type="button"
                  onClick={handleSaveAgain}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download File Again</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-[#1E293D] hover:bg-[#334155] rounded-lg transition-colors cursor-pointer"
                >
                  Close
                </button>
              </>
            ) : status === 'running' ? (
              <button
                type="button"
                onClick={handleCancel}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cancel Transfer</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startTurboTransfer}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry Turbo Transfer</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
