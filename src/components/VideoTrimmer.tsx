import { Scissors, Sparkles, X } from 'lucide-react';
import { formatDuration } from '../lib/youtube';
import { validateClipRange } from '../lib/mediaExtractor';

interface VideoTrimmerProps {
  videoId: string;
  durationSeconds: number | null;
  clipStartInput: string;
  clipEndInput: string;
  onClipChange: (start: string, end: string) => void;
}

export function VideoTrimmer({
  durationSeconds,
  clipStartInput,
  clipEndInput,
  onClipChange,
}: VideoTrimmerProps) {
  const clipValidation = validateClipRange(clipStartInput, clipEndInput, durationSeconds);
  const hasInputs = clipStartInput.trim().length > 0 || clipEndInput.trim().length > 0;
  const isInvalid = hasInputs && !clipValidation.valid;

  const totalDur = durationSeconds ?? 180;

  function applyPreset(startSec: number, endSec: number) {
    const formatSec = (s: number) => {
      const mins = Math.floor(s / 60);
      const secs = s % 60;
      return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    };
    onClipChange(formatSec(startSec), formatSec(Math.min(endSec, totalDur)));
  }

  return (
    <div className="p-4 bg-[#0B0F17] border border-[#1E2636] rounded-lg space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-[#161E2E] border border-[#263147] flex items-center justify-center text-[#EF4444]">
            <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
          </div>
          <div>
            <h4 className="font-display text-xs font-semibold text-white uppercase tracking-wider">
              Interactive Video Trimmer &amp; Segment Selector
            </h4>
            <p className="text-[11px] text-[#94A3B8]">
              Select exact start and end timestamps to trim the MP4 video before downloading.
            </p>
          </div>
        </div>

        {hasInputs && (
          <button
            type="button"
            onClick={() => onClipChange('', '')}
            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-medium text-[#CBD5E1] hover:text-white rounded-md cursor-pointer self-start sm:self-auto"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Trim</span>
          </button>
        )}
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-[#64748B] font-medium">Quick Presets:</span>
        <button
          type="button"
          onClick={() => applyPreset(0, 30)}
          className="px-2.5 py-1 rounded bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[11px] font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          First 30s
        </button>
        <button
          type="button"
          onClick={() => applyPreset(0, 60)}
          className="px-2.5 py-1 rounded bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[11px] font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          First 1m
        </button>
        <button
          type="button"
          onClick={() => {
            const mid = Math.floor(totalDur / 2);
            applyPreset(Math.max(0, mid - 30), Math.min(totalDur, mid + 30));
          }}
          className="px-2.5 py-1 rounded bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[11px] font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          Middle 1m
        </button>
        <button
          type="button"
          onClick={() => applyPreset(Math.max(0, totalDur - 30), totalDur)}
          className="px-2.5 py-1 rounded bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[11px] font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          Last 30s
        </button>
      </div>

      {/* Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[#94A3B8]" htmlFor="trim-start-input">
            Trim Start Timestamp (e.g. 0:15 or 15)
          </label>
          <input
            id="trim-start-input"
            type="text"
            value={clipStartInput}
            onChange={(e) => onClipChange(e.target.value, clipEndInput)}
            placeholder="0:00"
            className="w-full min-h-[38px] px-3 py-1.5 bg-[#111827] border border-[#263147] rounded-md font-mono text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444]"
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[#94A3B8]" htmlFor="trim-end-input">
            Trim End Timestamp (e.g. 1:45 or 105)
          </label>
          <input
            id="trim-end-input"
            type="text"
            value={clipEndInput}
            onChange={(e) => onClipChange(clipStartInput, e.target.value)}
            placeholder={durationSeconds !== null ? formatDuration(durationSeconds) : '3:00'}
            className="w-full min-h-[38px] px-3 py-1.5 bg-[#111827] border border-[#263147] rounded-md font-mono text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444]"
          />
        </div>
      </div>

      {isInvalid && clipValidation.error && (
        <p role="alert" className="text-xs text-[#FCA5A5] pt-1">
          {clipValidation.error}
        </p>
      )}

      {clipValidation.valid && clipValidation.startSec !== null && clipValidation.endSec !== null && (
        <div className="flex items-center justify-between text-xs px-3 py-2 bg-[#161E2E] border border-[#263147] rounded-md text-[#CBD5E1]">
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
            <span>Trim segment active:</span>
            <strong className="font-mono text-white">
              {formatDuration(clipValidation.startSec)} – {formatDuration(clipValidation.endSec)}
            </strong>
          </span>
          <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
            Duration: {formatDuration(clipValidation.endSec - clipValidation.startSec)}
          </span>
        </div>
      )}
    </div>
  );
}
