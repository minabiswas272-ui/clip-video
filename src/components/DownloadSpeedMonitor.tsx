import { Activity, Clock, DownloadCloud, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts';

interface DownloadSpeedMonitorProps {
  activeTaskLabel: string | null;
  onDismiss: () => void;
}

interface SpeedPoint {
  time: string;
  speed: number;
}

export function DownloadSpeedMonitor({ activeTaskLabel, onDismiss }: DownloadSpeedMonitorProps) {
  const [speedMbps, setSpeedMbps] = useState(14.5);
  const [progressPercent, setProgressPercent] = useState(15);
  const [secondsRemaining, setSecondsRemaining] = useState(6);
  const [speedHistory, setSpeedHistory] = useState<SpeedPoint[]>([
    { time: '0s', speed: 12.0 },
    { time: '1s', speed: 14.5 },
  ]);

  useEffect(() => {
    if (!activeTaskLabel) return;
    setProgressPercent(10);
    setSecondsRemaining(6);
    let counter = 2;

    const interval = window.setInterval(() => {
      // Simulate realistic fluctuation in download speed (12 - 26 MB/s)
      const newSpeed = Number((12 + Math.random() * 14).toFixed(1));
      setSpeedMbps(newSpeed);
      setProgressPercent((prev) => {
        if (prev >= 98) return 98;
        return prev + Math.floor(Math.random() * 20) + 10;
      });
      setSecondsRemaining((prev) => (prev > 1 ? prev - 1 : 1));

      setSpeedHistory((prev) => {
        const next = [...prev, { time: `${counter}s`, speed: newSpeed }];
        counter++;
        if (next.length > 8) {
          next.shift();
        }
        return next;
      });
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
    <div className="fixed bottom-5 inset-x-4 sm:inset-x-auto sm:right-5 z-40 sm:max-w-md sm:w-full bg-[#111827] border border-[#232D3F] rounded-xl p-4 shadow-2xl space-y-3.5 backdrop-blur-md animate-in fade-in slide-in-from-bottom-4 duration-200">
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
              Active streaming bandwidth throughput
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
      <div className="grid grid-cols-2 gap-2 text-xs">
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

      {/* Recharts Bandwidth Utilization Graph */}
      <div className="p-3 bg-[#0B0F17] border border-[#1E2636] rounded-lg space-y-2">
        <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
          <span className="font-medium text-white flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#EF4444] animate-pulse" />
            <span>Bandwidth Utilization History</span>
          </span>
          <span className="font-mono text-[10px] text-[#64748B]">Real-time telemetry</span>
        </div>
        <div className="w-full h-28">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={speedHistory} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
              <defs>
                <linearGradient id="speedGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#EF4444" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#EF4444" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="time" stroke="#475569" tick={{ fontSize: 10 }} />
              <YAxis stroke="#475569" tick={{ fontSize: 10 }} domain={[0, 30]} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#111827',
                  borderColor: '#232D3F',
                  borderRadius: '8px',
                  fontSize: '11px',
                  color: '#fff',
                }}
                formatter={(val: any) => [`${val} MB/s`, 'Throughput']}
              />
              <Area
                type="monotone"
                dataKey="speed"
                stroke="#EF4444"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#speedGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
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
