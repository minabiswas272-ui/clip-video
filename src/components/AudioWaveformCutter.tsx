import { Play, Pause, RotateCcw, Scissors, Volume2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDuration } from '../lib/youtube';

interface AudioWaveformCutterProps {
  videoId: string;
  durationSeconds: number | null;
  clipStartInput: string;
  clipEndInput: string;
  onClipChange: (startStr: string, endStr: string) => void;
  audioPreviewUrl?: string;
}

export function AudioWaveformCutter({
  videoId,
  durationSeconds,
  clipStartInput,
  clipEndInput,
  onClipChange,
  audioPreviewUrl,
}: AudioWaveformCutterProps) {
  const totalDuration = durationSeconds && durationSeconds > 0 ? durationSeconds : 180;

  // Parse current inputs into seconds
  const parsedStart = useMemo(() => {
    const trimmed = clipStartInput.trim();
    if (!trimmed) return 0;
    const parts = trimmed.split(':').map(Number);
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      return Math.max(0, parts[0] * 60 + parts[1]);
    }
    const num = Number(trimmed);
    return isNaN(num) ? 0 : Math.max(0, num);
  }, [clipStartInput]);

  const parsedEnd = useMemo(() => {
    const trimmed = clipEndInput.trim();
    if (!trimmed) return totalDuration;
    const parts = trimmed.split(':').map(Number);
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      return Math.min(totalDuration, Math.max(parsedStart + 1, parts[0] * 60 + parts[1]));
    }
    const num = Number(trimmed);
    return isNaN(num) ? totalDuration : Math.min(totalDuration, Math.max(parsedStart + 1, num));
  }, [clipEndInput, totalDuration, parsedStart]);

  const [startSec, setStartSec] = useState(parsedStart);
  const [endSec, setEndSec] = useState(parsedEnd);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackCurrent, setPlaybackCurrent] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDraggingRef = useRef<'start' | 'end' | null>(null);

  // Sync internal state when props change
  useEffect(() => {
    setStartSec(parsedStart);
    setEndSec(parsedEnd);
  }, [parsedStart, parsedEnd]);

  // Generate deterministic pseudo-waveform amplitudes based on videoId and index
  const waveformBars = useMemo(() => {
    const count = 75;
    const bars: number[] = [];
    let seed = 0;
    for (let i = 0; i < videoId.length; i++) {
      seed = (seed << 5) - seed + videoId.charCodeAt(i);
      seed |= 0;
    }
    for (let i = 0; i < count; i++) {
      const x = Math.sin(seed + i * 12.9898) * 43758.5453;
      const rand = x - Math.floor(x);
      // Bell-like or organic distribution with minimum amplitude
      const amp = 0.2 + rand * 0.75;
      bars.push(amp);
    }
    return bars;
  }, [videoId]);

  // Render canvas waveform
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    const barWidth = width / waveformBars.length;
    const startTimeRatio = startSec / totalDuration;
    const endTimeRatio = endSec / totalDuration;

    waveformBars.forEach((amp, idx) => {
      const x = idx * barWidth;
      const barHeight = Math.max(4, amp * (height - 8));
      const y = (height - barHeight) / 2;

      const barRatio = idx / waveformBars.length;
      const isInRange = barRatio >= startTimeRatio && barRatio <= endTimeRatio;

      ctx.fillStyle = isInRange ? '#EF4444' : '#2A364F';
      ctx.beginPath();
      ctx.roundRect(x + 1, y, Math.max(1, barWidth - 2), barHeight, 2);
      ctx.fill();
    });
  }, [waveformBars, startSec, endSec, totalDuration]);

  // Handle drag / scrub on canvas
  function handleCanvasPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const ratio = clickX / rect.width;
    const targetSec = ratio * totalDuration;

    // Determine whether click is closer to start or end
    const distToStart = Math.abs(targetSec - startSec);
    const distToEnd = Math.abs(targetSec - endSec);

    if (distToStart < distToEnd) {
      isDraggingRef.current = 'start';
      const newStart = Math.min(targetSec, endSec - 2);
      setStartSec(newStart);
      onClipChange(formatDuration(newStart), formatDuration(endSec));
    } else {
      isDraggingRef.current = 'end';
      const newEnd = Math.max(targetSec, startSec + 2);
      setEndSec(newEnd);
      onClipChange(formatDuration(startSec), formatDuration(newEnd));
    }
  }

  function handleCanvasPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDraggingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const moveX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const ratio = moveX / rect.width;
    const targetSec = ratio * totalDuration;

    if (isDraggingRef.current === 'start') {
      const newStart = Math.max(0, Math.min(targetSec, endSec - 2));
      setStartSec(newStart);
      onClipChange(formatDuration(newStart), formatDuration(endSec));
    } else if (isDraggingRef.current === 'end') {
      const newEnd = Math.min(totalDuration, Math.max(targetSec, startSec + 2));
      setEndSec(newEnd);
      onClipChange(formatDuration(startSec), formatDuration(newEnd));
    }
  }

  function handlePointerUp() {
    isDraggingRef.current = null;
  }

  // Audio preview playback
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => {
      setPlaybackCurrent(audio.currentTime);
      if (audio.currentTime >= endSec) {
        audio.pause();
        setIsPlaying(false);
        audio.currentTime = startSec;
      }
    };

    const handleEnded = () => {
      setIsPlaying(false);
      audio.currentTime = startSec;
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
    };
  }, [endSec, startSec]);

  function togglePlayPreview() {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      if (audio.currentTime < startSec || audio.currentTime >= endSec) {
        audio.currentTime = startSec;
      }
      audio.play().then(() => {
        setIsPlaying(true);
      }).catch(() => {
        setIsPlaying(false);
      });
    }
  }

  return (
    <div className="p-4 sm:p-5 bg-[#0B0F17] border border-[#232D3F] rounded-xl space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#161E2E] border border-[#263147] flex items-center justify-center text-[#EF4444]">
            <Scissors className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="font-display text-sm font-semibold text-white">
              Interactive Audio Waveform Cutter &amp; Trimmer
            </h3>
            <p className="text-xs text-[#94A3B8]">
              Drag handles or adjust start/end times to trim MP3/M4A audio before downloading.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {audioPreviewUrl && (
            <audio ref={audioRef} src={audioPreviewUrl} preload="none" />
          )}
          {audioPreviewUrl && (
            <button
              type="button"
              onClick={togglePlayPreview}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'Pause Clip' : 'Play Selection'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setStartSec(0);
              setEndSec(totalDuration);
              onClipChange('', '');
            }}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-medium text-[#CBD5E1] hover:text-white rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Waveform Visualization Canvas */}
      <div className="space-y-2">
        <div className="relative bg-[#0E1420] border border-[#1E2636] rounded-lg p-3 overflow-hidden select-none">
          <canvas
            ref={canvasRef}
            width={600}
            height={80}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="w-full h-20 cursor-ew-resize touch-none"
          />

          {/* Playback Progress Indicator */}
          {isPlaying && (
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white pointer-events-none transition-all duration-75"
              style={{ left: `${(playbackCurrent / totalDuration) * 100}%` }}
            />
          )}
        </div>

        <div className="flex items-center justify-between text-xs font-mono text-[#94A3B8] px-1">
          <span>0:00</span>
          <span className="text-[#E2E8F0]">
            Selected: <strong className="text-[#EF4444]">{formatDuration(startSec)}</strong> to{' '}
            <strong className="text-[#EF4444]">{formatDuration(endSec)}</strong> (
            {Math.round(endSec - startSec)}s)
          </span>
          <span>{formatDuration(totalDuration)}</span>
        </div>
      </div>

      {/* Quick Trim Preset Buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#1E2636]">
        <span className="text-xs text-[#94A3B8] font-medium mr-1">Quick Trims:</span>
        <button
          type="button"
          onClick={() => {
            const newEnd = Math.min(totalDuration, 30);
            setStartSec(0);
            setEndSec(newEnd);
            onClipChange('0:00', formatDuration(newEnd));
          }}
          className="px-2.5 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded text-[11px] font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          First 30s
        </button>
        <button
          type="button"
          onClick={() => {
            const newEnd = Math.min(totalDuration, 60);
            setStartSec(0);
            setEndSec(newEnd);
            onClipChange('0:00', formatDuration(newEnd));
          }}
          className="px-2.5 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded text-[11px] font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          First 60s
        </button>
        <button
          type="button"
          onClick={() => {
            const newStart = Math.max(0, totalDuration - 30);
            setStartSec(newStart);
            setEndSec(totalDuration);
            onClipChange(formatDuration(newStart), formatDuration(totalDuration));
          }}
          className="px-2.5 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded text-[11px] font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          Last 30s
        </button>
        <button
          type="button"
          onClick={() => {
            const newStart = Math.max(0, totalDuration - 60);
            setStartSec(newStart);
            setEndSec(totalDuration);
            onClipChange(formatDuration(newStart), formatDuration(totalDuration));
          }}
          className="px-2.5 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded text-[11px] font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
        >
          Last 60s
        </button>
      </div>
    </div>
  );
}
