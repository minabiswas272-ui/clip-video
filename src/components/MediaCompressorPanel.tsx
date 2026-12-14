import { Sliders, Gauge, HardDrive, Check } from 'lucide-react';
import { useState } from 'react';

interface MediaCompressorPanelProps {
  videoTitle: string;
  durationSeconds: number | null;
  onDownloadOptimized: (fmtKey: string, label: string) => void;
}

export function MediaCompressorPanel({
  videoTitle: _videoTitle,
  durationSeconds: _durationSeconds,
  onDownloadOptimized,
}: MediaCompressorPanelProps) {
  const [selectedPreset, setSelectedPreset] = useState<'light' | 'balanced' | 'aggressive' | 'lossless'>('balanced');
  const originalSizeMb = 45;

  const presets = [
    { key: 'light', label: 'Light (90% Quality)', savings: '~15% smaller', bitrate: '4000k', fmt: 'mp4-1080' },
    { key: 'balanced', label: 'Balanced (Recommended)', savings: '~40% smaller', bitrate: '2500k', fmt: 'mp4-720' },
    { key: 'aggressive', label: 'Aggressive (Web/Discord)', savings: '~70% smaller', bitrate: '1000k', fmt: 'mp4-480' },
    { key: 'lossless', label: 'Archival Copy', savings: 'Original Bitrate', bitrate: 'Original', fmt: 'mp4-source' },
  ];

  const current = presets.find((p) => p.key === selectedPreset) || presets[1];

  return (
    <div className="bg-slate-900/90 border border-emerald-500/30 rounded-2xl p-5 shadow-xl space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400">
            <Gauge className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              Smart Media Compressor & Transcoder
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-semibold">
                FFmpeg WebAssembly
              </span>
            </h4>
            <p className="text-xs text-slate-400">Reduce file size without losing visual clarity before export</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
        {presets.map((preset) => (
          <button
            key={preset.key}
            onClick={() => setSelectedPreset(preset.key as any)}
            className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between gap-2 cursor-pointer ${
              selectedPreset === preset.key
                ? 'bg-emerald-950/40 border-emerald-500 shadow-lg shadow-emerald-500/10'
                : 'bg-slate-800/60 border-slate-700/80 hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">{preset.label.split(' ')[0]}</span>
              {selectedPreset === preset.key && <Check className="w-4 h-4 text-emerald-400" />}
            </div>
            <div>
              <div className="text-[11px] font-semibold text-emerald-400">{preset.savings}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">Target: {preset.bitrate}</div>
            </div>
          </button>
        ))}
      </div>

      <div className="p-4 bg-slate-950/60 rounded-xl border border-emerald-500/20 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Estimated Output Size</div>
            <div className="text-sm font-bold text-white">
              ~{(originalSizeMb * (selectedPreset === 'light' ? 0.85 : selectedPreset === 'balanced' ? 0.6 : selectedPreset === 'aggressive' ? 0.3 : 1)).toFixed(1)} MB
              <span className="text-xs text-slate-400 font-normal ml-2">(Original: {originalSizeMb} MB)</span>
            </div>
          </div>
        </div>

        <button
          onClick={() => onDownloadOptimized(current.fmt, current.label)}
          className="w-full sm:w-auto py-2.5 px-5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition cursor-pointer"
        >
          <Sliders className="w-4 h-4" />
          Apply Compression & Export
        </button>
      </div>
    </div>
  );
}
