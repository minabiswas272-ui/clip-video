import {
  Clock,
  Copy,
  Flame,
  Layers,
  Play,
  Scissors,
  Share2,
  Sparkles,
  Smartphone,
  Zap,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  extractViralHighlights,
  type ViralHighlightMoment,
} from '../lib/viralHighlights';
import { type SubtitleCue } from '../lib/subtitles';

interface ViralHighlightsPanelProps {
  video: {
    videoId: string;
    title: string;
    durationSeconds: number | null;
    chapters?: Array<{ title: string; seconds: number }>;
  };
  cues?: SubtitleCue[] | null;
  onJumpToTime: (seconds: number, label: string) => void;
  onSetClipRange: (startSec: number, endSec: number) => void;
  onTurboClipDownload: (startSec: number, endSec: number, label: string) => void;
}

export function ViralHighlightsPanel({
  video,
  cues,
  onJumpToTime,
  onSetClipRange,
  onTurboClipDownload,
}: ViralHighlightsPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const moments = useMemo(() => {
    return extractViralHighlights(video, cues);
  }, [video, cues]);

  function handleCopyShare(moment: ViralHighlightMoment) {
    const url = `https://www.youtube.com/watch?v=${video.videoId}&t=${moment.startSec}s`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(moment.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-[#0B0F17] border border-[#232D3F] rounded-xl">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>AI Viral Moments &amp; Shorts Studio</span>
          </div>
          <h3 className="text-sm sm:text-base font-bold text-white">
            High-Retention Moments for TikTok, IG Reels &amp; YouTube Shorts
          </h3>
          <p className="text-xs text-[#94A3B8]">
            Analyzes narrative pacing, speech hooks, and chapter peaks to generate ready-to-export vertical clips.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-[#94A3B8] shrink-0">
          <Smartphone className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <span>9:16 Shorts Ready</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {moments.map((moment, idx) => {
          const isTopViral = idx === 0 || moment.viralityScore >= 92;

          return (
            <div
              key={moment.id}
              className={`p-4 rounded-xl border transition-all duration-150 space-y-3 relative overflow-hidden ${
                isTopViral
                  ? 'bg-[#131B2E] border-amber-500/40 shadow-[0_0_20px_-8px_rgba(245,158,11,0.25)]'
                  : 'bg-[#111827] border-[#1E2636] hover:border-[#2D3A4F]'
              }`}
            >
              {/* Header tags */}
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                    moment.tag === 'Viral Hook'
                      ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                      : moment.tag === 'Core Secret'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  }`}
                >
                  <Flame className="w-3 h-3" aria-hidden="true" />
                  <span>{moment.tag}</span>
                </span>

                <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-amber-400">
                  <span>{moment.viralityScore}/100</span>
                  <span className="text-[10px] text-[#94A3B8]">Score</span>
                </div>
              </div>

              {/* Title & Timing */}
              <div>
                <h4 className="font-semibold text-sm text-white line-clamp-1">{moment.title}</h4>
                <div className="flex items-center gap-3 text-xs text-[#94A3B8] mt-1">
                  <span className="flex items-center gap-1 text-[#CBD5E1]">
                    <Clock className="w-3 h-3 text-[#38BDF8]" aria-hidden="true" />
                    <span>{moment.timeRangeFormatted}</span>
                  </span>
                  <span className="text-[#64748B]">·</span>
                  <span className="font-mono text-emerald-400">{moment.durationSec}s duration</span>
                  <span className="text-[#64748B]">·</span>
                  <span className="font-medium text-purple-300">9:16 Portrait</span>
                </div>
              </div>

              {/* Reason / Transcript */}
              <p className="text-xs text-[#94A3B8] line-clamp-2 italic bg-[#0B0F17]/60 p-2 rounded-lg border border-[#1E2636]">
                {moment.transcriptSnippet || moment.reason}
              </p>

              {/* Actions */}
              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onJumpToTime(moment.startSec, moment.title)}
                  className="py-1.5 px-2 rounded-lg bg-[#1E293D] hover:bg-[#334155] text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  title="Jump directly to moment in player"
                >
                  <Play className="w-3 h-3 text-[#38BDF8]" aria-hidden="true" />
                  <span>Preview</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSetClipRange(moment.startSec, moment.endSec)}
                  className="py-1.5 px-2 rounded-lg bg-[#1E293D] hover:bg-[#334155] text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  title="Set as custom clip in trimmer"
                >
                  <Scissors className="w-3 h-3 text-amber-400" aria-hidden="true" />
                  <span>Set Clip</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onTurboClipDownload(
                      moment.startSec,
                      moment.endSec,
                      `${video.title} [${moment.tag} ${moment.durationSec}s]`
                    )
                  }
                  className="py-1.5 px-2 rounded-lg bg-[#EF4444] hover:bg-[#DC2626] text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer shadow-md shadow-red-500/20"
                  title="Export 9:16 Short Clip"
                >
                  <Zap className="w-3 h-3" aria-hidden="true" />
                  <span>Export</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
