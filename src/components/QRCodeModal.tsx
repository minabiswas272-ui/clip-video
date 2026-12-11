import {
  Captions,
  Check,
  Copy,
  Download,
  ExternalLink,
  ImageDown,
  Info,
  Loader2,
  Music,
  QrCode,
  Scissors,
  Share2,
  Smartphone,
  Video,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import {
  buildQrDownloadFilename,
  getLocalhostScanNotice,
  sanitizeQrShareUrl,
  type QrShareCategory,
  type QrShareOption,
} from '../lib/qrShare';

interface QRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  options: QrShareOption[];
  initialOptionId?: string | null;
  clipBadgeLabel?: string | null;
}

const CATEGORY_META: Record<QrShareCategory, { label: string; icon: typeof Video }> = {
  video: { label: 'Video', icon: Video },
  audio: { label: 'Audio', icon: Music },
  subtitles: { label: 'Subtitles', icon: Captions },
  thumbnail: { label: 'Thumb', icon: ImageDown },
  watch: { label: 'Watch', icon: ExternalLink },
};

const CATEGORY_ORDER: QrShareCategory[] = ['video', 'audio', 'subtitles', 'thumbnail', 'watch'];

export function QRCodeModal({
  isOpen,
  onClose,
  title,
  options,
  initialOptionId = null,
  clipBadgeLabel = null,
}: QRCodeModalProps) {
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [errorCorrection, setErrorCorrection] = useState<'M' | 'H'>('M');
  const [qrPngDataUrl, setQrPngDataUrl] = useState<string | null>(null);
  const [qrSvgMarkup, setQrSvgMarkup] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharedFeedback, setSharedFeedback] = useState(false);

  const availableCategories = useMemo(() => {
    const present = new Set(options.map((opt) => opt.category));
    return CATEGORY_ORDER.filter((cat) => present.has(cat));
  }, [options]);

  useEffect(() => {
    if (!isOpen) return;
    const match =
      (initialOptionId && options.find((opt) => opt.id === initialOptionId)) ||
      options.find((opt) => opt.category === 'video') ||
      options[0];
    setSelectedOptionId(match?.id ?? '');
    setCopied(false);
    setSharedFeedback(false);
  }, [isOpen, initialOptionId, options]);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const activeOption = useMemo(() => {
    return options.find((opt) => opt.id === selectedOptionId) ?? options[0] ?? null;
  }, [options, selectedOptionId]);

  const activeCategory: QrShareCategory = activeOption?.category ?? 'video';

  const categoryOptions = useMemo(
    () => options.filter((opt) => opt.category === activeCategory),
    [options, activeCategory]
  );

  const safeCurrentUrl = useMemo(
    () => sanitizeQrShareUrl(activeOption?.url) ?? '#',
    [activeOption?.url]
  );

  const localhostNotice = useMemo(
    () => (safeCurrentUrl !== '#' ? getLocalhostScanNotice(safeCurrentUrl) : null),
    [safeCurrentUrl]
  );

  useEffect(() => {
    if (!isOpen || !activeOption || safeCurrentUrl === '#') {
      setQrPngDataUrl(null);
      setQrSvgMarkup(null);
      return;
    }

    let canceled = false;
    setQrError(null);

    const qrOpts = {
      errorCorrectionLevel: errorCorrection,
      margin: 3,
      width: 320,
      color: {
        dark: '#0B0F17',
        light: '#FFFFFF',
      },
    } as const;

    Promise.all([
      QRCode.toDataURL(safeCurrentUrl, qrOpts),
      QRCode.toString(safeCurrentUrl, { ...qrOpts, type: 'svg' }),
    ])
      .then(([dataUrl, svg]) => {
        if (canceled) return;
        setQrPngDataUrl(dataUrl);
        setQrSvgMarkup(svg);
      })
      .catch(() => {
        if (canceled) return;
        setQrPngDataUrl(null);
        setQrSvgMarkup(null);
        setQrError('Unable to generate QR code for this link.');
      });

    return () => {
      canceled = true;
    };
  }, [isOpen, activeOption, safeCurrentUrl, errorCorrection]);

  if (!isOpen || !activeOption) return null;

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  function handleSelectCategory(category: QrShareCategory) {
    const firstInCat = options.find((opt) => opt.category === category);
    if (firstInCat) {
      setSelectedOptionId(firstInCat.id);
      setCopied(false);
    }
  }

  async function handleCopy() {
    if (safeCurrentUrl === '#') return;
    try {
      await navigator.clipboard.writeText(safeCurrentUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission failure
    }
  }

  async function handleNativeShare() {
    if (!canNativeShare || safeCurrentUrl === '#') return;
    try {
      await navigator.share({
        title: `${title} — ${activeOption.label}`,
        text: `Download ${activeOption.label} via ClipVault`,
        url: safeCurrentUrl,
      });
      setSharedFeedback(true);
      window.setTimeout(() => setSharedFeedback(false), 2000);
    } catch {
      // User dismissed share sheet
    }
  }

  function handleDownloadPng() {
    if (!qrPngDataUrl) return;
    const anchor = document.createElement('a');
    anchor.href = qrPngDataUrl;
    anchor.download = buildQrDownloadFilename(title, activeOption.filenameSlug, 'png');
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  function handleDownloadSvg() {
    if (!qrSvgMarkup) return;
    const blob = new Blob([qrSvgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = buildQrDownloadFilename(title, activeOption.filenameSlug, 'svg');
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  }

  const showClipNotice =
    Boolean(clipBadgeLabel) &&
    (activeCategory === 'video' || activeCategory === 'audio' || activeCategory === 'subtitles');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg my-auto rounded-2xl bg-[#111827] border border-[#232D3F] p-5 sm:p-6 space-y-4 shadow-2xl max-h-[94vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#161E2E] border border-[#263147] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5 text-[#EF4444]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="qr-modal-title"
                className="font-display text-base font-bold text-white truncate"
              >
                Mobile QR Code Share
              </h2>
              <p className="text-xs text-[#94A3B8] truncate">
                Scan with your phone camera to download or open
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR code modal"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#94A3B8] hover:text-white cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Category Switcher */}
        <div
          role="tablist"
          aria-label="QR code link category"
          className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 p-1 bg-[#0B0F17] border border-[#1E2636] rounded-xl"
        >
          {availableCategories.map((cat) => {
            const meta = CATEGORY_META[cat];
            const Icon = meta.icon;
            const isSelected = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => handleSelectCategory(cat)}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'bg-[#DC2626] text-white shadow-sm'
                    : 'text-[#94A3B8] hover:text-white hover:bg-[#161E2E]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>

        {/* Exact Format / Quality Picker */}
        {categoryOptions.length > 1 && (
          <div className="space-y-1.5">
            <label
              htmlFor="qr-format-select"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]"
            >
              Download Format &amp; Quality
            </label>
            <select
              id="qr-format-select"
              aria-label="QR download format and quality"
              value={activeOption.id}
              onChange={(e) => {
                setSelectedOptionId(e.target.value);
                setCopied(false);
              }}
              className="w-full min-h-[40px] px-3 py-2 bg-[#0B0F17] border border-[#263147] rounded-lg text-xs font-semibold text-white focus:outline-none focus:border-[#EF4444]"
            >
              {categoryOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} — {opt.detail}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* QR Canvas Card */}
        <div className="flex flex-col items-center justify-center p-5 bg-white rounded-xl shadow-inner space-y-3">
          <div className="w-52 h-52 sm:w-56 sm:h-56 rounded-lg overflow-hidden bg-white flex items-center justify-center border border-slate-200">
            {qrError ? (
              <p className="text-xs text-red-600 text-center px-4">{qrError}</p>
            ) : qrPngDataUrl ? (
              <img
                src={qrPngDataUrl}
                alt={`QR code for ${activeOption.label}`}
                width={224}
                height={224}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
                <span className="text-xs font-medium">Generating QR…</span>
              </div>
            )}
          </div>

          <div className="text-center space-y-0.5 max-w-full px-2">
            <p className="text-xs font-bold text-slate-900 truncate">{activeOption.label}</p>
            <p className="text-[11px] font-medium text-slate-500 truncate">{activeOption.detail}</p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
              <Smartphone className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>Point iOS or Android camera to scan</span>
            </span>
          </div>
        </div>

        {/* Target URL & Scan Resilience */}
        <div className="p-3 rounded-lg bg-[#0B0F17] border border-[#1E2636] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-white truncate">{title}</p>
            {showClipNotice && clipBadgeLabel && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#FCA5A5] shrink-0">
                <Scissors className="w-3 h-3" aria-hidden="true" />
                <span>{clipBadgeLabel}</span>
              </span>
            )}
          </div>
          <p
            data-testid="qr-target-url"
            className="text-[11px] text-[#94A3B8] truncate font-mono select-all"
            title={safeCurrentUrl}
          >
            {safeCurrentUrl}
          </p>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#1A2232]">
            <span className="text-[11px] text-[#94A3B8]">QR Scan Resilience</span>
            <div className="inline-flex items-center gap-1 bg-[#111827] border border-[#232D3F] rounded-md p-0.5">
              <button
                type="button"
                onClick={() => setErrorCorrection('M')}
                className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer transition-colors ${
                  errorCorrection === 'M'
                    ? 'bg-[#1E293D] text-white'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                Standard
              </button>
              <button
                type="button"
                onClick={() => setErrorCorrection('H')}
                className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer transition-colors ${
                  errorCorrection === 'H'
                    ? 'bg-[#1E293D] text-white'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                High (30%)
              </button>
            </div>
          </div>
        </div>

        {localhostNotice && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-[#161E2E] border border-[#263147] text-[11px] text-[#CBD5E1] leading-relaxed">
            <Info className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{localhostNotice}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied Link' : 'Copy Link'}</span>
          </button>

          {canNativeShare && (
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer"
            >
              {sharedFeedback ? (
                <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
              ) : (
                <Share2 className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              )}
              <span>{sharedFeedback ? 'Shared' : 'Share'}</span>
            </button>
          )}

          <a
            href={safeCurrentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer"
          >
            <span>Open</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
          </a>

          <button
            type="button"
            disabled={!qrSvgMarkup}
            onClick={handleDownloadSvg}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
            <span>SVG</span>
          </button>

          <button
            type="button"
            disabled={!qrPngDataUrl}
            onClick={handleDownloadPng}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer shadow-lg shadow-[#DC2626]/20 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
}
