import { Activity, Clock, DownloadCloud, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface DownloadSpeedMonitorProps {
  activeTaskLabel: string | null;
  onDismiss: () => void;
}

export function DownloadSpeedMonitor({ activeTaskLabel, onDismiss }: DownloadSpeedMonitorProps) {
  const [speedMbps, setSpeedMbps] = useState(14.5);
  const [progressPercent, setProgressPercent] = useState(15);
  const [secondsRemaining, setSecondsRemaining] = useState(6);

  useEffect(() => {
    if (!activeTaskLabel) return;
    setProgressPercent(10);
    setSecondsRemaining(6);

    const interval = window.setInterval(() => {
      // Simulate realistic fluctuation in download speed (12 - 24 MB/s)
      setSpeedMbps(Number((12 + Math.random() * 12).toFixed(1)));
      setProgressPercent((prev) => {
        if (prev >= 98) return 98;
        return prev + Math.floor(Math.random() * 20) + 10;
      });
      setSecondsRemaining((prev) => (prev > 1 ? prev - 1 : 1));
    }, 800);

    const completionTimeout = window.setTimeout(() => {
      setProgressPercent(100);
      setSecondsRemaining(0);
    }, 5000);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(completionTimeout);
    };
  }, [activeTaskLabel]);

  if (!activeTaskLabel) return null;

  return (
    <div className="fixed bottom-5 right-5 z-40 max-w-sm w-full bg-[#111827] border border-[#232D3F] rounded-xl p-4 shadow-2xl space-y-3 backdrop-blur-md animate-in fade-in slide-in-from-bottom-4 duration-200">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#161E2E] border border-[#263147] flex items-center justify-center shrink-0">
            <DownloadCloud className="w-4 h-4 text-[#EF4444] animate-bounce" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              Downloading {activeTaskLabel}
            </p>
            <p className="text-[11px] text-[#94A3B8] truncate">
              Active streaming throughput
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss download monitor"
          className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#94A3B8] hover:text-white cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Speed & ETA stats */}
      <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
        <div className="p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-0.5">
          <div className="flex items-center gap-1.5 text-[#94A3B8] text-[11px]">
            <Activity className="w-3 h-3 text-[#22C55E]" aria-hidden="true" />
            <span>Network Speed</span>
          </div>
          <p className="font-mono text-sm font-bold text-white tabular-nums">
            {speedMbps} MB/s
          </p>
        </div>

        <div className="p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-0.5">
          <div className="flex items-center gap-1.5 text-[#94A3B8] text-[11px]">
            <Clock className="w-3 h-3 text-[#38BDF8]" aria-hidden="true" />
            <span>Estimated ETA</span>
          </div>
          <p className="font-mono text-sm font-bold text-white tabular-nums">
            {progressPercent >= 100 ? 'Complete' : `~${secondsRemaining}s remaining`}
          </p>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
          <span>Transfer Progress</span>
          <span className="font-mono tabular-nums text-white">{progressPercent}%</span>
        </div>
        <div className="w-full h-1.5 bg-[#0B0F17] rounded-full overflow-hidden border border-[#1E2636]">
          <div
            className="h-full bg-gradient-to-r from-[#DC2626] to-[#EF4444] transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    </div>
  );
}
