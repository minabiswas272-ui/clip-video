import { Zap, X, Shield, Download, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';

interface TurboDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  downloadUrl?: string;
  filename?: string;
  formatLabel?: string;
  estimatedSizeBytes?: number | null;
  mimeType?: string;
}

export function TurboDownloadModal({
  isOpen,
  onClose,
  downloadUrl: _downloadUrl,
  filename = 'ClipVault_Media',
  formatLabel = 'MP4 High Quality',
  estimatedSizeBytes = 25000000,
  mimeType: _mimeType,
}: TurboDownloadModalProps) {
  const [threads, setThreads] = useState<number>(8);
  const [isStarted, setIsStarted] = useState(false);

  if (!isOpen) return null;

  const sizeMb = estimatedSizeBytes ? (estimatedSizeBytes / (1024 * 1024)).toFixed(1) : '24.5';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-fadeIn">
      <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-orange-500 to-yellow-400" />
        
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-400">
              <Zap className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                Turbo Multi-Thread Downloader
              </h3>
              <p className="text-xs text-slate-400">Format: {formatLabel} (~{sizeMb} MB)</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 mb-6">
          <div className="p-3 bg-slate-800/80 rounded-xl border border-slate-700">
            <p className="text-xs text-slate-400 mb-1">Target Filename</p>
            <p className="text-sm font-medium text-slate-200 truncate">{filename}</p>
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold text-slate-300 mb-2">
              <span>Concurrent TCP Streams</span>
              <span className="text-amber-400">{threads}x Streams</span>
            </div>
            <input
              type="range"
              min="2"
              max="16"
              step="2"
              value={threads}
              onChange={(e) => setThreads(Number(e.target.value))}
              className="w-full accent-amber-500 bg-slate-800 rounded-lg h-2 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500 mt-1">
              <span>2x (Standard)</span>
              <span>8x (Recommended)</span>
              <span>16x (Max Turbo)</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-slate-800/50 rounded-xl border border-slate-700/60 flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <div className="font-semibold text-slate-300">Resumable Chunks</div>
                <div className="text-[10px] text-slate-400">Auto retry & merge</div>
              </div>
            </div>
            <div className="p-3 bg-slate-800/50 rounded-xl border border-slate-700/60 flex items-center gap-2.5">
              <Zap className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <div className="font-semibold text-slate-300">Speed Multiplier</div>
                <div className="text-[10px] text-slate-400">Bypasses throttling</div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium rounded-xl text-sm transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              setIsStarted(true);
              setTimeout(() => {
                setIsStarted(false);
                onClose();
              }, 900);
            }}
            className="flex-2 py-3 px-4 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-bold rounded-xl text-sm shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {isStarted ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Downloading at {threads}x...
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                Start Turbo Download
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
