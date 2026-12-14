import {
  AlertCircle,
  AudioLines,
  Download,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AUDIO_DSP_PRESETS,
  EQ_FREQUENCIES,
  type AudioDspPresetKey,
  getAudioDspPreset,
} from '../lib/audioDsp';
import {
  buildApiAudioPreviewUrl,
  clampSeekTime,
  computePreviewWindow,
  computeWaveformPeaks,
  DEFAULT_WAVEFORM_BARS,
  formatAudioTimestamp,
  getAudioPreviewFormatMeta,
  mergeStereoToMono,
  PREVIEWABLE_AUDIO_FORMATS,
  type PreviewableAudioFormatKey,
  ratioToSeekTime,
} from '../lib/audioWaveform';
import { buildApiDownloadUrl } from '../lib/mediaExtractor';

interface AudioWaveformPreviewPlayerProps {
  videoId: string;
  videoTitle: string;
  durationSeconds: number | null;
  directStreamsAvailable: boolean;
  selectedFormatKey: PreviewableAudioFormatKey;
  clipStartSec: number | null;
  clipEndSec: number | null;
  autoLoadNonce: number;
  onFormatChange: (formatKey: PreviewableAudioFormatKey) => void;
  onDownloadStart: (label: string) => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

export function AudioWaveformPreviewPlayer({
  videoId,
  videoTitle,
  durationSeconds,
  directStreamsAvailable,
  selectedFormatKey,
  clipStartSec,
  clipEndSec,
  autoLoadNonce,
  onFormatChange,
  onDownloadStart,
}: AudioWaveformPreviewPlayerProps) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [audioObjectUrl, setAudioObjectUrl] = useState<string | null>(null);
  const [peaks, setPeaks] = useState<number[]>(() =>
    Array.from({ length: DEFAULT_WAVEFORM_BARS }, (_, i) => {
      const wave = Math.abs(Math.sin((i / DEFAULT_WAVEFORM_BARS) * Math.PI * 5));
      return 0.14 + wave * 0.22;
    })
  );
  const [hasRealWaveform, setHasRealWaveform] = useState(false);
  const [previewSizeBytes, setPreviewSizeBytes] = useState<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [loadedDuration, setLoadedDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [showEqPanel, setShowEqPanel] = useState(false);
  const [activeDspPreset, setActiveDspPreset] = useState<AudioDspPresetKey>('balanced');
  const [eqGains, setEqGains] = useState<[number, number, number, number, number]>([0, 0, 0, 0, 0]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const isScrubbingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const loadedKeyRef = useRef<string | null>(null);
  const lastAutoNonceRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);

  const applyDspPreset = useCallback((presetKey: AudioDspPresetKey) => {
    const meta = getAudioDspPreset(presetKey);
    setActiveDspPreset(presetKey);
    setEqGains([...meta.gainsDb]);
    if (meta.recommendedPlaybackRate) {
      setPlaybackRate(meta.recommendedPlaybackRate as any);
      if (audioRef.current) {
        audioRef.current.playbackRate = meta.recommendedPlaybackRate;
      }
    }
    filtersRef.current.forEach((filter, idx) => {
      filter.gain.value = meta.gainsDb[idx];
    });
  }, []);

  const handleBandGainChange = useCallback((index: number, newGainDb: number) => {
    setActiveDspPreset('balanced');
    setEqGains((prev) => {
      const next = [...prev] as [number, number, number, number, number];
      next[index] = newGainDb;
      if (filtersRef.current[index]) {
        filtersRef.current[index].gain.value = newGainDb;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || sourceNodeRef.current) return;

    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;

      const ctx = new AudioContextClass();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaElementSource(audio);
      sourceNodeRef.current = source;

      const createdFilters: BiquadFilterNode[] = EQ_FREQUENCIES.map((spec, i) => {
        const filter = ctx.createBiquadFilter();
        filter.type = spec.type;
        filter.frequency.value = spec.freq;
        filter.gain.value = eqGains[i];
        return filter;
      });
      filtersRef.current = createdFilters;

      let lastNode: AudioNode = source;
      for (const filter of createdFilters) {
        lastNode.connect(filter);
        lastNode = filter;
      }
      lastNode.connect(ctx.destination);
    } catch {
      // AudioContext already connected or blocked
    }
  }, [audioObjectUrl]);

  const formatMeta = useMemo(
    () => getAudioPreviewFormatMeta(selectedFormatKey),
    [selectedFormatKey]
  );

  const previewWindow = useMemo(
    () => computePreviewWindow(durationSeconds, clipStartSec, clipEndSec),
    [durationSeconds, clipStartSec, clipEndSec]
  );

  const requestKey = `${videoId}:${selectedFormatKey}:${clipStartSec ?? '0'}:${clipEndSec ?? 'auto'}`;

  const revokeActiveBlob = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  // Reset player cleanly when video or clip range changes
  useEffect(() => {
    abortRef.current?.abort();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    revokeActiveBlob();
    setAudioObjectUrl(null);
    setStatus('idle');
    setErrorMessage(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setLoadedDuration(0);
    setHasRealWaveform(false);
    setPreviewSizeBytes(null);
    loadedKeyRef.current = null;
  }, [requestKey, revokeActiveBlob]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      revokeActiveBlob();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [revokeActiveBlob]);

  const loadAudioPreview = useCallback(
    async (autoPlay = true) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setStatus('loading');
      setErrorMessage(null);
      setIsPlaying(false);

      try {
        const previewUrl = buildApiAudioPreviewUrl(
          videoId,
          selectedFormatKey,
          clipStartSec,
          clipEndSec
        );
        const response = await fetch(previewUrl, {
          method: 'GET',
          signal: controller.signal,
        });

        if (!response.ok) {
          const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(
            errPayload?.error || `Could not extract ${formatMeta.shortLabel} preview (HTTP ${response.status}).`
          );
        }

        const arrayBuffer = await response.arrayBuffer();
        if (controller.signal.aborted) return;

        setPreviewSizeBytes(arrayBuffer.byteLength);

        // Create Blob URL for crisp HTML5 audio playback
        revokeActiveBlob();
        const blob = new Blob([arrayBuffer], { type: formatMeta.mimeType });
        const nextUrl = URL.createObjectURL(blob);
        objectUrlRef.current = nextUrl;
        setAudioObjectUrl(nextUrl);

        // Decode actual PCM audio via Web Audio API to render true waveform peaks
        let decodedPeaks: number[] | null = null;
        let decodedDuration: number | null = null;
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            try {
              const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
              const left = decoded.getChannelData(0);
              const right = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;
              const mono = mergeStereoToMono(left, right);
              decodedPeaks = computeWaveformPeaks(mono, DEFAULT_WAVEFORM_BARS);
              decodedDuration = decoded.duration;
            } finally {
              void ctx.close().catch(() => {});
            }
          }
        } catch {
          // Graceful fallback if browser AudioContext cannot decode a codec in headless mode
          decodedPeaks = null;
        }

        if (controller.signal.aborted) return;

        if (decodedPeaks) {
          setPeaks(decodedPeaks);
          setHasRealWaveform(true);
        } else {
          setHasRealWaveform(false);
        }

        const headerDuration = Number(response.headers.get('X-Preview-Duration') ?? '0');
        setLoadedDuration(
          decodedDuration && decodedDuration > 0
            ? decodedDuration
            : headerDuration > 0
              ? headerDuration
              : previewWindow.durationSec
        );
        setCurrentTime(0);
        loadedKeyRef.current = requestKey;
        setStatus('ready');

        if (autoPlay) {
          window.setTimeout(() => {
            const audioEl = audioRef.current;
            if (!audioEl) return;
            audioEl.playbackRate = playbackRate;
            audioEl.volume = isMuted ? 0 : volume;
            audioEl
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
          }, 40);
        }
      } catch (error) {
        if ((error as { name?: string })?.name === 'AbortError') return;
        setStatus('error');
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to extract audio preview right now.'
        );
      }
    },
    [
      clipEndSec,
      clipStartSec,
      formatMeta.mimeType,
      formatMeta.shortLabel,
      isMuted,
      playbackRate,
      previewWindow.durationSec,
      requestKey,
      revokeActiveBlob,
      selectedFormatKey,
      videoId,
      volume,
    ]
  );

  // Trigger automatic preview load when user clicks "Preview" on an MP3/M4A format row
  useEffect(() => {
    if (autoLoadNonce > 0 && autoLoadNonce !== lastAutoNonceRef.current) {
      lastAutoNonceRef.current = autoLoadNonce;
      void loadAudioPreview(true);
    }
  }, [autoLoadNonce, loadAudioPreview]);

  // Keep HTMLAudioElement volume, mute, and playback speed synced
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : volume;
    audio.playbackRate = playbackRate;
  }, [volume, isMuted, playbackRate, audioObjectUrl]);

  // Smooth RAF playhead updates while playing
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setLoadedDuration(audio.duration);
      }
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
      audio.currentTime = 0;
    };
    const handlePause = () => setIsPlaying(false);
    const handlePlay = () => setIsPlaying(true);

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('play', handlePlay);

    return () => {
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('play', handlePlay);
    };
  }, [audioObjectUrl]);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const audio = audioRef.current;
      if (audio) {
        setCurrentTime(audio.currentTime);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying]);

  const effectiveDuration = loadedDuration > 0 ? loadedDuration : previewWindow.durationSec;
  const progressRatio = effectiveDuration > 0 ? Math.min(1, currentTime / effectiveDuration) : 0;

  // High-DPI Canvas Waveform Renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const cssWidth = canvas.clientWidth || 640;
    const cssHeight = canvas.clientHeight || 88;

    if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const barCount = peaks.length;
    const gap = 2;
    const barWidth = Math.max(2, (cssWidth - gap * (barCount - 1)) / barCount);
    const midY = cssHeight / 2;

    // Subtle centerline
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.fillRect(0, midY - 0.5, cssWidth, 1);

    for (let i = 0; i < barCount; i += 1) {
      const amp = peaks[i];
      const barRatio = (i + 0.5) / barCount;
      const barHeight = Math.max(4, amp * (cssHeight - 12));
      const x = i * (barWidth + gap);
      const y = (cssHeight - barHeight) / 2;

      if (status !== 'ready') {
        ctx.fillStyle = '#1E293D';
      } else if (barRatio <= progressRatio) {
        ctx.fillStyle = '#EF4444';
      } else if (hoverRatio !== null && barRatio <= hoverRatio) {
        ctx.fillStyle = 'rgba(248, 113, 113, 0.55)';
      } else {
        ctx.fillStyle = '#334155';
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, 2);
      ctx.fill();
    }

    // Active playhead beam
    if (status === 'ready') {
      const playX = Math.max(1, Math.min(cssWidth - 1, progressRatio * cssWidth));
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(playX - 1, 4, 2, cssHeight - 8);
    }

    ctx.restore();
  }, [peaks, progressRatio, hoverRatio, status]);

  const seekToSeconds = (targetSec: number) => {
    const audio = audioRef.current;
    const clamped = clampSeekTime(targetSec, effectiveDuration);
    setCurrentTime(clamped);
    if (audio) {
      audio.currentTime = clamped;
    }
  };

  const getPointerRatio = (event: PointerEvent<HTMLCanvasElement>): number => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  };

  const handleCanvasPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (status !== 'ready') {
      if (status === 'idle') void loadAudioPreview(true);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    isScrubbingRef.current = true;
    const ratio = getPointerRatio(event);
    seekToSeconds(ratioToSeekTime(ratio, effectiveDuration));
  };

  const handleCanvasPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const ratio = getPointerRatio(event);
    setHoverRatio(ratio);
    if (isScrubbingRef.current && status === 'ready') {
      seekToSeconds(ratioToSeekTime(ratio, effectiveDuration));
    }
  };

  const handleCanvasPointerUp = () => {
    isScrubbingRef.current = false;
  };

  const handleWaveformKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (status !== 'ready') return;
    if (event.key === ' ') {
      event.preventDefault();
      void handleTogglePlay();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      seekToSeconds(currentTime - 5);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      seekToSeconds(currentTime + 5);
    }
  };

  const handleTogglePlay = async () => {
    if (status === 'loading') return;
    if (status !== 'ready' || loadedKeyRef.current !== requestKey) {
      await loadAudioPreview(true);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.playbackRate = playbackRate;
      audio.volume = isMuted ? 0 : volume;
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(next);
  };

  const fullDownloadHref = buildApiDownloadUrl(
    videoId,
    selectedFormatKey,
    clipStartSec,
    clipEndSec
  );

  return (
    <div
      aria-label="Audio waveform preview player"
      className="p-4 sm:p-5 bg-[#0B0F17] border border-[#232D3F] rounded-xl space-y-4"
    >
      {/* Hidden native audio engine */}
      {audioObjectUrl && <audio ref={audioRef} src={audioObjectUrl} preload="auto" />}

      {/* Header + MP3/M4A Format Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/30 flex items-center justify-center text-[#EF4444] shrink-0">
            <AudioLines className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-sm font-semibold text-white">
              Audio Waveform Preview Player
            </h3>
            <p className="text-xs text-[#94A3B8] tabular-nums">
              <span>{formatMeta.label}</span>
              <span aria-hidden="true"> · </span>
              <span>
                Window {formatAudioTimestamp(previewWindow.startSec)}–
                {formatAudioTimestamp(previewWindow.endSec)}
              </span>
              {hasRealWaveform && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-emerald-400">Real PCM waveform</span>
                </>
              )}
              {previewSizeBytes && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{(previewSizeBytes / (1024 * 1024)).toFixed(2)} MB preview</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label="Preview audio format selector"
          className="flex flex-wrap items-center gap-1.5 shrink-0"
        >
          {PREVIEWABLE_AUDIO_FORMATS.map((fmtKey) => {
            const meta = getAudioPreviewFormatMeta(fmtKey);
            const active = selectedFormatKey === fmtKey;
            return (
              <button
                key={fmtKey}
                type="button"
                onClick={() => onFormatChange(fmtKey)}
                aria-pressed={active}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#DC2626]/15 border-[#EF4444]/60 text-white'
                    : 'bg-[#111827] border-[#232D3F] text-[#94A3B8] hover:text-white hover:border-[#334155]'
                }`}
              >
                {meta.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Waveform Canvas Surface */}
      <div
        tabIndex={0}
        role="slider"
        aria-label={`Audio waveform timeline for ${videoTitle}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(effectiveDuration)}
        aria-valuenow={Math.round(currentTime)}
        onKeyDown={handleWaveformKeyDown}
        className="relative rounded-xl bg-[#0E1420] border border-[#1E2636] p-3 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerLeave={() => {
            isScrubbingRef.current = false;
            setHoverRatio(null);
          }}
          className={`w-full h-[88px] block touch-none ${
            status === 'ready' ? 'cursor-pointer' : 'cursor-pointer'
          }`}
        />

        {/* Hover Seek Timestamp Pill */}
        {status === 'ready' && hoverRatio !== null && (
          <div
            className="pointer-events-none absolute top-1.5 px-1.5 py-0.5 rounded bg-[#0B0F17]/95 border border-[#334155] font-mono text-[10px] font-semibold text-white tabular-nums -translate-x-1/2"
            style={{ left: `${Math.max(8, Math.min(92, hoverRatio * 100))}%` }}
          >
            {formatAudioTimestamp(
              previewWindow.startSec + ratioToSeekTime(hoverRatio, effectiveDuration)
            )}
          </div>
        )}

        {/* Idle Overlay Prompt */}
        {status === 'idle' && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0B0F17]/55 backdrop-blur-[1px] rounded-xl">
            <button
              type="button"
              onClick={() => void loadAudioPreview(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-semibold text-white shadow-lg transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Load &amp; Preview {formatMeta.shortLabel} Waveform</span>
            </button>
          </div>
        )}

        {/* Loading Overlay */}
        {status === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-[#0B0F17]/75 backdrop-blur-[1px] rounded-xl text-xs font-medium text-[#E2E8F0]">
            <Loader2 className="w-4 h-4 animate-spin text-[#EF4444]" aria-hidden="true" />
            <span>Extracting {formatMeta.shortLabel} &amp; decoding waveform...</span>
          </div>
        )}
      </div>

      {/* Error Notice */}
      {status === 'error' && errorMessage && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-lg bg-[#1A1216] border border-[#7F1D1D] text-xs text-[#FCA5A5]"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#EF4444]" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadAudioPreview(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#2A171B] hover:bg-[#3A1E24] border border-[#7F1D1D] text-white font-semibold shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Transport & Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            disabled={status === 'loading'}
            aria-label={isPlaying ? 'Pause audio preview' : 'Play audio preview'}
            className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-45 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            {status === 'loading' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            )}
            <span>{isPlaying ? 'Pause' : status === 'ready' ? 'Play' : 'Preview'}</span>
          </button>

          <button
            type="button"
            disabled={status !== 'ready'}
            onClick={() => seekToSeconds(currentTime - 5)}
            aria-label="Rewind 5 seconds"
            title="Rewind 5s"
            className="inline-flex items-center justify-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] disabled:opacity-40 text-xs font-semibold text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>5s</span>
          </button>

          <button
            type="button"
            disabled={status !== 'ready'}
            onClick={() => seekToSeconds(currentTime + 5)}
            aria-label="Forward 5 seconds"
            title="Forward 5s"
            className="inline-flex items-center justify-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] disabled:opacity-40 text-xs font-semibold text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>5s</span>
          </button>

          <span className="font-mono text-xs text-[#E2E8F0] tabular-nums px-1.5">
            {formatAudioTimestamp(previewWindow.startSec + currentTime)}{' '}
            <span className="text-[#64748B]">/</span>{' '}
            <span className="text-[#94A3B8]">
              {formatAudioTimestamp(previewWindow.startSec + effectiveDuration)}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={cycleSpeed}
            aria-label={`Playback speed ${playbackRate}x`}
            title="Change playback speed"
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] font-mono text-xs font-semibold text-[#CBD5E1] hover:text-white tabular-nums cursor-pointer"
          >
            {playbackRate}x
          </button>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[36px] rounded-lg bg-[#111827] border border-[#232D3F]">
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute audio preview' : 'Mute audio preview'}
              className="text-[#94A3B8] hover:text-white cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                const next = Number(e.target.value);
                setVolume(next);
                if (next > 0 && isMuted) setIsMuted(false);
              }}
              aria-label="Audio preview volume"
              className="w-16 sm:w-20 accent-[#DC2626] cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowEqPanel((p) => !p)}
            aria-expanded={showEqPanel}
            aria-label="Toggle 5-Band Equalizer & Bass Boost DSP"
            title="Studio Equalizer & DSP Presets"
            className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              showEqPanel
                ? 'bg-[#EF4444] border-[#EF4444] text-white shadow-md shadow-red-500/25'
                : activeDspPreset !== 'balanced'
                ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                : 'bg-[#161E2E] hover:bg-[#1E293D] border-[#263147] text-[#CBD5E1] hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Equalizer &amp; FX</span>
          </button>

          {(directStreamsAvailable || (status === 'ready' && audioObjectUrl)) && (
            <a
              href={directStreamsAvailable ? fullDownloadHref : audioObjectUrl ?? fullDownloadHref}
              download={
                directStreamsAvailable
                  ? true
                  : `${videoId}-${selectedFormatKey}-preview.${formatMeta.container}`
              }
              onClick={() => onDownloadStart(formatMeta.label)}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
              <span>Save {formatMeta.shortLabel}</span>
            </a>
          )}
        </div>
      </div>

      {/* Studio DSP Mastering Presets & 5-Band Equalizer Rack */}
      {showEqPanel && (
        <div className="p-4 bg-[#0E1420] border border-[#232D3F] rounded-xl space-y-3.5 animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#1E2636] pb-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" aria-hidden="true" />
              <span className="font-display text-xs font-bold text-white uppercase tracking-wider">
                Studio DSP Equalizer &amp; Mastering Rack
              </span>
            </div>
            <button
              type="button"
              onClick={() => applyDspPreset('balanced')}
              className="text-[11px] text-[#94A3B8] hover:text-white underline cursor-pointer self-start sm:self-auto"
            >
              Reset Flat (0 dB)
            </button>
          </div>

          {/* Presets Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {Object.values(AUDIO_DSP_PRESETS).map((preset) => {
              const isActive = activeDspPreset === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => applyDspPreset(preset.key)}
                  className={`p-2 rounded-lg border text-left transition-all cursor-pointer space-y-0.5 ${
                    isActive
                      ? 'bg-[#1E293D] border-amber-500 text-white shadow'
                      : 'bg-[#111827] border-[#1E2636] text-[#94A3B8] hover:text-white hover:border-[#2D3A4F]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <span>{preset.icon}</span>
                    <span className="truncate">{preset.name}</span>
                  </div>
                  <p className="text-[10px] text-[#64748B] line-clamp-1">{preset.description}</p>
                </button>
              );
            })}
          </div>

          {/* 5-Band Sliders */}
          <div className="grid grid-cols-5 gap-2 sm:gap-3 pt-1">
            {EQ_FREQUENCIES.map((freq, idx) => {
              const currentGain = eqGains[idx];
              return (
                <div
                  key={freq.freq}
                  className="flex flex-col items-center p-2 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-1.5 text-center"
                >
                  <span className="text-[10px] font-mono text-[#94A3B8] truncate w-full">
                    {freq.label}
                  </span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={currentGain}
                    onChange={(e) => handleBandGainChange(idx, Number(e.target.value))}
                    aria-label={`${freq.label} gain`}
                    className="w-full accent-[#EF4444] cursor-pointer"
                  />
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      currentGain > 0
                        ? 'text-emerald-400'
                        : currentGain < 0
                        ? 'text-[#38BDF8]'
                        : 'text-[#64748B]'
                    }`}
                  >
                    {currentGain > 0 ? `+${currentGain}` : currentGain} dB
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
