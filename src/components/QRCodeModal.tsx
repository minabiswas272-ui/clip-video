import { Check, Copy, Download, ExternalLink, QrCode, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface QRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  canonicalUrl: string;
  directMp4Url: string;
  directMp3Url: string;
  subtitleUrl: string;
}

type QrTarget = 'canonical' | 'mp4' | 'mp3' | 'subtitle';

export function QRCodeModal({
  isOpen,
  onClose,
  title,
  canonicalUrl,
  directMp4Url,
  directMp3Url,
  subtitleUrl,
}: QRCodeModalProps) {
  const [selectedTarget, setSelectedTarget] = useState<QrTarget>('canonical');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedTarget('canonical');
    setCopied(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const targetUrlMap: Record<QrTarget, { label: string; url: string }> = {
    canonical: { label: 'YouTube Watch Link', url: canonicalUrl },
    mp4: { label: 'Direct MP4 (720p) Download', url: directMp4Url },
    mp3: { label: 'Direct MP3 (320k) Download', url: directMp3Url },
    subtitle: { label: 'SRT Subtitle Download', url: subtitleUrl },
  };

  const currentUrl = targetUrlMap[selectedTarget].url;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(
    currentUrl
  )}&color=0b0f17&bgcolor=ffffff`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard error
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#111827] border border-[#232D3F] p-5 sm:p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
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
                Scan with your phone camera to open instantly
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR code modal"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#94A3B8] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Video title snippet */}
        <div className="p-3 rounded-lg bg-[#0B0F17] border border-[#1E2636]">
          <p className="text-xs font-semibold text-white truncate">{title}</p>
          <p className="text-[11px] text-[#94A3B8] truncate mt-0.5 font-mono">{currentUrl}</p>
        </div>

        {/* Target Selector Tabs */}
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(targetUrlMap) as QrTarget[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setSelectedTarget(key)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer text-left truncate ${
                selectedTarget === key
                  ? 'bg-[#DC2626] border-[#DC2626] text-white shadow-md'
                  : 'bg-[#161E2E] border-[#263147] text-[#CBD5E1] hover:text-white'
              }`}
            >
              {targetUrlMap[key].label.split(' ')[0]} {targetUrlMap[key].label.split(' ')[1]}
            </button>
          ))}
        </div>

        {/* QR Code Display Box */}
        <div className="flex flex-col items-center justify-center p-6 bg-white rounded-xl shadow-inner space-y-3">
          <div className="w-48 h-48 rounded-lg overflow-hidden bg-white flex items-center justify-center shadow">
            <img
              src={qrImageUrl}
              alt="QR Code for mobile sharing"
              width={192}
              height={192}
              className="w-full h-full object-contain"
            />
          </div>
          <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
            {targetUrlMap[selectedTarget].label}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-4 h-4 text-[#22C55E]" aria-hidden="true" />
            ) : (
              <Copy className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied URL' : 'Copy URL'}</span>
          </button>

          <a
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer"
          >
            <span>Open</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
          </a>

          <a
            href={qrImageUrl}
            download={`${selectedTarget}-qr-code.png`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer shadow-lg shadow-[#DC2626]/20"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save PNG</span>
          </a>
        </div>
      </div>
    </div>
  );
}
