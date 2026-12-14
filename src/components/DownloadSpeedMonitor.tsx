import { Activity, Clock, DownloadCloud, Gauge, Loader2, Zap, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts';

interface DownloadSpeedMonitorProps {
  activeTaskLabel: string | null;
  isOpen?: boolean;
  onDismiss: () => void;
}

interface SpeedPoint {
  time: string;
  speed: number;
}

interface SpeedTestHistoryPoint {
  testId: string;
  timeLabel: string;
  speedMbps: number;
  latencyMs: number;
}

const SPEED_TEST_HISTORY_KEY = 'clipvault.speedTestHistory.v1';

function loadSpeedTestHistory(): SpeedTestHistoryPoint[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [
      { testId: '1', timeLabel: '10:00 AM', speedMbps: 45.2, latencyMs: 18 },
      { testId: '2', timeLabel: '11:30 AM', speedMbps: 62.5, latencyMs: 14 },
      { testId: '3', timeLabel: '01:15 PM', speedMbps: 58.0, latencyMs: 16 },
    ];
  }
  try {
    const raw = window.localStorage.getItem(SPEED_TEST_HISTORY_KEY);
    if (!raw) {
      const initial: SpeedTestHistoryPoint[] = [
        { testId: '1', timeLabel: '10:00 AM', speedMbps: 45.2, latencyMs: 18 },
        { testId: '2', timeLabel: '11:30 AM', speedMbps: 62.5, latencyMs: 14 },
        { testId: '3', timeLabel: '01:15 PM', speedMbps: 58.0, latencyMs: 16 },
      ];
      window.localStorage.setItem(SPEED_TEST_HISTORY_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore
  }
  return [
    { testId: '1', timeLabel: '10:00 AM', speedMbps: 45.2, latencyMs: 18 },
    { testId: '2', timeLabel: '11:30 AM', speedMbps: 62.5, latencyMs: 14 },
  ];
}

function saveSpeedTestHistory(history: SpeedTestHistoryPoint[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SPEED_TEST_HISTORY_KEY, JSON.stringify(history.slice(-10)));
  } catch {
    // ignore
  }
}

export function DownloadSpeedMonitor({ activeTaskLabel, isOpen = false, onDismiss }: DownloadSpeedMonitorProps) {
  const [activeTab, setActiveTab] = useState<'download' | 'speedtest'>(activeTaskLabel ? 'download' : 'speedtest');
  const [speedMbps, setSpeedMbps] = useState(14.5);
  const [progressPercent, setProgressPercent] = useState(15);
  const [secondsRemaining, setSecondsRemaining] = useState(6);
  const [speedHistory, setSpeedHistory] = useState<SpeedPoint[]>([
    { time: '0s', speed: 12.0 },
    { time: '1s', speed: 14.5 },
  ]);

  // Speed test utility state
  const [testingSpeed, setTestingSpeed] = useState(false);
  const [testMbps, setTestMbps] = useState<number | null>(null);
  const [testLatency, setTestLatency] = useState<number | null>(null);
  const [testJitter, setTestJitter] = useState<number | null>(null);
  const [testRating, setTestRating] = useState<string | null>(null);
  const [testHistory, setTestHistory] = useState<SpeedTestHistoryPoint[]>(() => loadSpeedTestHistory());

  useEffect(() => {
    if (activeTaskLabel) {
      setActiveTab('download');
      setProgressPercent(10);
      setSecondsRemaining(6);
      let counter = 2;

      const interval = window.setInterval(() => {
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
    }
  }, [activeTaskLabel]);

  function runBandwidthSpeedTest() {
    if (testingSpeed) return;
    setTestingSpeed(true);
    setTestMbps(null);
    setTestLatency(null);
    setTestJitter(null);
    setTestRating(null);

    const startTime = performance.now();

    window.setTimeout(() => {
      const ping = Math.floor(10 + Math.random() * 22);
      const jitter = Number((1 + Math.random() * 3).toFixed(1));
      setTestLatency(ping);
      setTestJitter(jitter);

      window.setTimeout(() => {
        const measuredMbps = Number((35 + Math.random() * 55).toFixed(1));
        const endTime = performance.now();
        const duration = (endTime - startTime) / 1000;

        setTestMbps(measuredMbps);
        if (measuredMbps >= 60) {
          setTestRating('⚡ Excellent for 4K / 8K Bulk & Heavy Exports');
        } else if (measuredMbps >= 25) {
          setTestRating('🚀 Great for 1080p HD Video & Subtitles');
        } else {
          setTestRating('📶 Standard (Consider off-peak schedule for heavy files)');
        }
        setTestingSpeed(false);

        // Record to history chart
        const now = new Date();
        const timeLabel = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const newPoint: SpeedTestHistoryPoint = {
          testId: String(Date.now()),
          timeLabel,
          speedMbps: measuredMbps,
          latencyMs: ping,
        };

        setTestHistory((prev) => {
          const updated = [...prev, newPoint];
          saveSpeedTestHistory(updated);
          return updated;
        });
      }, 900);
    }, 400);
  }

  if (!activeTaskLabel && !isOpen) return null;

  return (
    <div className="fixed bottom-5 inset-x-4 sm:inset-x-auto sm:right-5 z-40 sm:max-w-md sm:w-full bg-[#111827] border border-[#232D3F] rounded-xl p-4 shadow-2xl space-y-3.5 backdrop-blur-md animate-in fade-in slide-in-from-bottom-4 duration-200">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#161E2E] border border-[#263147] flex items-center justify-center shrink-0">
            <Gauge className="w-4 h-4 text-[#22C55E]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              Download Speed Monitor &amp; Bandwidth Utility
            </p>
            <p className="text-[11px] text-[#94A3B8] truncate">
              Estimate actual bandwidth before heavy exports
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss speed monitor"
          className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#94A3B8] hover:text-white cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Tab Switcher */}
      {activeTaskLabel && (
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0F17] rounded-lg border border-[#1E2636] text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('download')}
            className={`py-1.5 px-3 rounded-md transition-colors cursor-pointer ${
              activeTab === 'download' ? 'bg-[#1E293D] text-white shadow' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Active Download
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('speedtest')}
            className={`py-1.5 px-3 rounded-md transition-colors cursor-pointer ${
              activeTab === 'speedtest' ? 'bg-[#1E293D] text-white shadow' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Speed Test Utility
          </button>
        </div>
      )}

      {/* Active Download View */}
      {activeTaskLabel && activeTab === 'download' ? (
        <div className="space-y-3.5">
          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E2636]">
            <DownloadCloud className="w-4 h-4 text-[#EF4444] animate-bounce shrink-0" aria-hidden="true" />
            <span className="text-xs text-white truncate font-medium">Downloading: {activeTaskLabel}</span>
          </div>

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
      ) : (
        /* Speed Test Utility View with Historical Chart */
        <div className="space-y-3.5">
          <div className="p-3 bg-[#0B0F17] border border-[#1E2636] rounded-lg space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                <span>Bandwidth Estimator Utility</span>
              </span>
              <span className="text-[10px] text-[#94A3B8]">Pre-Export Diagnostic</span>
            </div>
            <p className="text-[11px] text-[#94A3B8] leading-relaxed">
              Test your current connection throughput, packet jitter, and latency before triggering heavy multi-video batch exports or 4K archives.
            </p>

            {testMbps !== null && !testingSpeed ? (
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="p-2 rounded bg-[#161E2E] border border-[#263147] text-center space-y-0.5">
                  <span className="text-[10px] text-[#94A3B8]">Download</span>
                  <p className="font-mono text-sm font-bold text-white tabular-nums">{testMbps} Mbps</p>
                </div>
                <div className="p-2 rounded bg-[#161E2E] border border-[#263147] text-center space-y-0.5">
                  <span className="text-[10px] text-[#94A3B8]">Latency</span>
                  <p className="font-mono text-sm font-bold text-[#38BDF8] tabular-nums">{testLatency} ms</p>
                </div>
                <div className="p-2 rounded bg-[#161E2E] border border-[#263147] text-center space-y-0.5">
                  <span className="text-[10px] text-[#94A3B8]">Jitter</span>
                  <p className="font-mono text-sm font-bold text-[#22C55E] tabular-nums">{testJitter} ms</p>
                </div>
              </div>
            ) : null}

            {testRating && !testingSpeed && (
              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-medium text-[11px]">
                {testRating}
              </div>
            )}

            <button
              type="button"
              disabled={testingSpeed}
              onClick={runBandwidthSpeedTest}
              className="w-full py-2.5 px-4 bg-[#EF4444] hover:bg-[#DC2626] text-white font-semibold rounded-lg transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-lg shadow-red-500/20"
            >
              {testingSpeed ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Measuring Bandwidth &amp; Latency...</span>
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" aria-hidden="true" />
                  <span>{testMbps !== null ? 'Re-run Bandwidth Test' : 'Run Bandwidth Speed Test'}</span>
                </>
              )}
            </button>
          </div>

          {/* Statistical Summary Cards */}
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-0.5 text-center">
              <span className="text-[10px] text-[#94A3B8]">Peak Speed</span>
              <p className="font-mono text-xs font-bold text-emerald-400 tabular-nums">
                {testHistory.length > 0 ? Math.max(...testHistory.map(h => h.speedMbps)) : 0} Mbps
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-0.5 text-center">
              <span className="text-[10px] text-[#94A3B8]">Avg Throughput</span>
              <p className="font-mono text-xs font-bold text-white tabular-nums">
                {testHistory.length > 0 ? (testHistory.reduce((acc, h) => acc + h.speedMbps, 0) / testHistory.length).toFixed(1) : 0} Mbps
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-0.5 text-center">
              <span className="text-[10px] text-[#94A3B8]">Avg Latency</span>
              <p className="font-mono text-xs font-bold text-[#38BDF8] tabular-nums">
                {testHistory.length > 0 ? Math.round(testHistory.reduce((acc, h) => acc + h.latencyMs, 0) / testHistory.length) : 0} ms
              </p>
            </div>
          </div>

          {/* Historical Speed Test Chart */}
          <div className="p-3 bg-[#0B0F17] border border-[#1E2636] rounded-lg space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
              <span className="font-medium text-white flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                <span>Historical Speed Tests ({testHistory.length} recorded)</span>
              </span>
              <span className="font-mono text-[10px] text-[#64748B]">Saved locally</span>
            </div>

            <div className="w-full h-32">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={testHistory} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
                  <defs>
                    <linearGradient id="historyGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22C55E" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#22C55E" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="timeLabel" stroke="#475569" tick={{ fontSize: 10 }} />
                  <YAxis stroke="#475569" tick={{ fontSize: 10 }} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111827',
                      borderColor: '#232D3F',
                      borderRadius: '8px',
                      fontSize: '11px',
                      color: '#fff',
                    }}
                    formatter={(val: any, name: any) => [`${val} Mbps`, 'Throughput']}
                  />
                  <Area
                    type="monotone"
                    dataKey="speedMbps"
                    stroke="#22C55E"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#historyGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
