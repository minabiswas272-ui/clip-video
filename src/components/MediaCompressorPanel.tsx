import {
  AlertCircle,
  CheckCircle2,
  Download,
  Gauge,
  Sliders,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  calculateMediaCompressionBudget,
  PLATFORM_PRESETS,
  type CompressionPlatformPreset,
} from '../lib/mediaCompressor';

interface MediaCompressorPanelProps {
  durationSeconds: number | null;
  videoTitle: string;
  onDownloadOptimized: (formatKey: string, label: string) => void;
}

export function MediaCompressorPanel({
  durationSeconds,
  videoTitle,
  onDownloadOptimized,
}: MediaCompressorPanelProps) {
  const safeDuration = durationSeconds && durationSeconds > 0 ? durationSeconds : 180;
  const [selectedPreset, setSelectedPreset] = useState<CompressionPlatformPreset>('discord-free');
  const [customMb, setCustomMb] = useState<number>(25);

  const activeTargetMb = useMemo(() => {
    if (selectedPreset === 'custom') return customMb;
    const preset = PLATFORM_PRESETS.find((p) => p.key === selectedPreset);
    return preset ? preset.limitMb : 25;
  }, [selectedPreset, customMb]);

  const budget = useMemo(() => {
    return calculateMediaCompressionBudget({
      durationSeconds: safeDuration,
      targetMb: activeTargetMb,
    });
  }, [safeDuration, activeTargetMb]);

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-[#0B0F17] border border-[#232D3F] rounded-xl">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
            <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Target Size Media Compressor</span>
          </div>
          <h3 className="text-sm sm:text-base font-bold text-white">
            Fit Any Video Under Discord, WhatsApp, or Email Upload Limits
          </h3>
          <p className="text-xs text-[#94A3B8]">
            Calculates exact audio/video bitrate thresholds to guarantee files stay under strict transfer limits without quality loss.
          </p>
        </div>

        <div className="text-right text-xs font-mono text-[#94A3B8] shrink-0">
          <span className="text-[#64748B]">Duration: </span>
          <span className="text-white font-bold">{Math.floor(safeDuration / 60)}m {safeDuration % 60}s</span>
        </div>
      </div>

      {/* Presets */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {PLATFORM_PRESETS.map((p) => {
          const isSelected = selectedPreset === p.key;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => setSelectedPreset(p.key)}
              className={`p-3 rounded-xl border text-left transition-all duration-150 cursor-pointer space-y-1.5 ${
                isSelected
                  ? 'bg-[#1E293D] border-emerald-500 text-white shadow-[0_0_15px_-4px_rgba(16,185,129,0.3)]'
                  : 'bg-[#111827] border-[#1E2636] text-[#94A3B8] hover:text-white hover:border-[#2D3A4F]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">{p.name}</span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#0B0F17] text-emerald-400">
                  {p.badge}
                </span>
              </div>
              <p className="text-[11px] text-[#64748B] line-clamp-1">{p.description}</p>
            </button>
          );
        })}
      </div>

      {/* Target calculation card */}
      <div className="p-4 sm:p-5 rounded-xl bg-[#0F172A] border border-[#232D3F] space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-1">
            <span className="text-[#94A3B8]">Target Maximum</span>
            <p className="font-mono text-base sm:text-lg font-bold text-white tabular-nums">
              {budget.targetMb} MB
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-1">
            <span className="text-[#94A3B8]">Calculated Bitrate</span>
            <p className="font-mono text-base sm:text-lg font-bold text-emerald-400 tabular-nums">
              {budget.videoBitrateKbps} kbps
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-1">
            <span className="text-[#94A3B8]">Recommended Res</span>
            <p className="font-mono text-base sm:text-lg font-bold text-[#38BDF8] tabular-nums">
              {budget.recommendedResolution}
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-1">
            <span className="text-[#94A3B8]">Quality Rating</span>
            <p
              className={`font-mono text-base sm:text-lg font-bold tabular-nums ${
                budget.qualityVerdict === 'Studio HD'
                  ? 'text-emerald-400'
                  : budget.qualityVerdict === 'High Quality'
                  ? 'text-amber-300'
                  : 'text-purple-300'
              }`}
            >
              {budget.qualityVerdict}
            </p>
          </div>
        </div>

        {/* Advice bar */}
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-start gap-2.5 ${
            budget.isFeasible
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
          }`}
        >
          {budget.isFeasible ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" aria-hidden="true" />
          )}
          <p className="leading-relaxed">{budget.advice}</p>
        </div>

        {/* One-click Action */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <span className="text-xs text-[#94A3B8]">
            Estimated final size: <strong className="text-white font-mono">{budget.estimatedOutputMb} MB</strong> (Under {budget.targetMb} MB target)
          </span>

          <button
            type="button"
            onClick={() =>
              onDownloadOptimized(
                budget.recommendedFormatKey,
                `${videoTitle} [Fit for ${selectedPreset.toUpperCase()} - ${budget.recommendedResolution}]`
              )
            }
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer shadow-lg shadow-emerald-500/20"
          >
            <Zap className="w-4 h-4" aria-hidden="true" />
            <span>Download Optimized {budget.recommendedResolution} Video</span>
          </button>
        </div>
      </div>
    </div>
  );
}
