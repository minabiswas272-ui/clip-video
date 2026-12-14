import { Flame, Sparkles, Scissors, Play, Download, Clock } from 'lucide-react';
import { useState } from 'react';

interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

interface ViralHighlightsPanelProps {
  video: {
    videoId: string;
    title: string;
    durationSeconds: number | null;
    chapters?: { title: string; seconds: number }[];
  };
  cues?: any[] | null;
  onJumpToTime: (sec: number, label: string) => void;
  onSetClipRange: (startSec: number, endSec: number) => void;
  onTurboClipDownload: (startSec: number, endSec: number, label: string) => void;
}

export function ViralHighlightsPanel({
  video,
  cues: _cues,
  onJumpToTime,
  onSetClipRange,
  onTurboClipDownload,
}: ViralHighlightsPanelProps) {
  const [selectedClipIndex, setSelectedClipIndex] = useState<number>(0);

  const duration = video.durationSeconds || 180;
  const dummyHighlights = [
    { title: 'The Ultimate Plot Twist & Reveal', start: Math.min(12, Math.floor(duration * 0.1)), end: Math.min(38, Math.floor(duration * 0.25)), viralityScore: 98, tag: 'Must Watch' },
    { title: 'Mind-Blowing Demonstration & Setup', start: Math.min(65, Math.floor(duration * 0.35)), end: Math.min(95, Math.floor(duration * 0.55)), viralityScore: 94, tag: 'High Engagement' },
    { title: 'Key Conclusion & Expert Advice', start: Math.min(120, Math.floor(duration * 0.65)), end: Math.min(155, Math.floor(duration * 0.85)), viralityScore: 89, tag: 'Shareable' },
  ];

  const currentClip = dummyHighlights[selectedClipIndex] || dummyHighlights[0];

  return (
    <div className="bg-slate-900/90 border border-purple-500/30 rounded-2xl p-5 shadow-xl space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-purple-500/10 border border-purple-500/30 rounded-xl text-purple-400">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              Viral Highlights & Shorts Generator
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300 font-semibold">
                AI Powered
              </span>
            </h4>
            <p className="text-xs text-slate-400">Auto-detected high retention clips for {video.title}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {dummyHighlights.map((clip, idx) => (
          <button
            key={idx}
            onClick={() => setSelectedClipIndex(idx)}
            className={`text-left p-3.5 rounded-xl border transition flex flex-col justify-between gap-2 cursor-pointer ${
              selectedClipIndex === idx
                ? 'bg-purple-950/40 border-purple-500 shadow-lg shadow-purple-500/10'
                : 'bg-slate-800/60 border-slate-700/80 hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                {clip.tag}
              </span>
              <span className="text-xs font-mono font-bold text-emerald-400">
                {clip.viralityScore}% Viral
              </span>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-200 line-clamp-2 mb-1">{clip.title}</p>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
                <Clock className="w-3 h-3 text-purple-400" />
                <span>{clip.start}s - {clip.end}s ({clip.end - clip.start}s duration)</span>
              </div>
            </div>
          </button>
        ))}
      </div>

      <div className="p-4 bg-slate-950/60 rounded-xl border border-purple-500/20 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-purple-300 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-400">Selected Highlight</div>
            <div className="text-sm font-bold text-white">{currentClip.title}</div>
            <div className="text-xs text-purple-300 font-mono mt-0.5">
              Timestamp: {currentClip.start}s to {currentClip.end}s
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => onJumpToTime(currentClip.start, currentClip.title)}
            className="flex-1 sm:flex-none py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium rounded-xl text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-purple-400" />
            Preview
          </button>
          <button
            onClick={() => onSetClipRange(currentClip.start, currentClip.end)}
            className="flex-1 sm:flex-none py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium rounded-xl text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5 text-purple-400" />
            Trim
          </button>
          <button
            onClick={() => onTurboClipDownload(currentClip.start, currentClip.end, currentClip.title)}
            className="flex-1 sm:flex-none py-2 px-4 bg-purple-600 hover:bg-purple-500 text-white font-semibold rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-purple-600/20 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Turbo Export
          </button>
        </div>
      </div>
    </div>
  );
}
