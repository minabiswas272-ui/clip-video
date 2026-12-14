import { Activity, Gauge, Loader2, Zap } from 'lucide-react';
import { useState } from 'react';

interface SpeedTestWidgetProps {
  onOpenMonitor?: () => void;
}

export function SpeedTestWidget({ onOpenMonitor }: SpeedTestWidgetProps) {
  const [testing, setTesting] = useState(false);
  const [speedMbps, setSpeedMbps] = useState<number | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [rating, setRating] = useState<string | null>(null);

  function runSpeedTest() {
    if (testing) return;
    setTesting(true);
    setSpeedMbps(null);
    setLatencyMs(null);
    setRating(null);

    const startTime = performance.now();

    // Simulate ping / latency check
    window.setTimeout(() => {
      const ping = Math.floor(12 + Math.random() * 25);
      setLatencyMs(ping);

      // Simulate download bandwidth throughput test
      const downloadSpeed = Number((25 + Math.random() * 65).toFixed(1));
      const endTime = performance.now();
      const duration = (endTime - startTime) / 1000;

      window.setTimeout(() => {
        setSpeedMbps(downloadSpeed);
        if (downloadSpeed >= 50) {
          setRating('⚡ Excellent for 4K / HD');
        } else if (downloadSpeed >= 20) {
          setRating('🚀 Great for 1080p');
        } else {
          setRating('📶 Standard (360p / 720p)');
        }
        setTesting(false);
        onOpenMonitor?.();
      }, 800);
    }, 400);
  }

  return (
    <div className="hidden lg:flex items-center gap-2">
      {speedMbps !== null && !testing ? (
        <button
          type="button"
          onClick={() => {
            runSpeedTest();
            onOpenMonitor?.();
          }}
          aria-label="Re-run speed test and open bandwidth monitor"
          className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-white bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors duration-150 cursor-pointer"
          title="Click to re-run bandwidth speed test and open monitor"
        >
          <Gauge className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
          <span className="font-mono tabular-nums">{speedMbps} Mbps</span>
          <span className="text-[10px] text-[#94A3B8] hidden xl:inline">({rating})</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={testing}
          onClick={() => {
            runSpeedTest();
            onOpenMonitor?.();
          }}
          aria-label="Test network speed and open bandwidth monitor"
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-semibold text-[#CBD5E1] hover:text-white bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors duration-150 cursor-pointer disabled:opacity-60"
        >
          {testing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EF4444]" aria-hidden="true" />
              <span>Testing...</span>
            </>
          ) : (
            <>
              <Activity className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              <span>Speed Test</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
