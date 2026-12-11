import {
  Archive,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Info,
  Music,
  QrCode,
  Video,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { type ScheduleDraftItem } from '../lib/downloadScheduler';
import { type QrShareCategory, type QrShareOption } from '../lib/qrShare';
import {
  type UniversalLinkInfo,
  type UniversalMediaCategory,
} from '../lib/universalLink';
import { formatFileSize } from '../lib/youtube';
import { QRCodeModal } from './QRCodeModal';

interface UniversalResultCardProps {
  link: UniversalLinkInfo;
  onDownloadStart: (label: string) => void;
  onCobaltDownload: (targetUrl: string) => void;
  onScheduleDownload?: (draft: ScheduleDraftItem) => void;
}

function getCategoryIcon(category: UniversalMediaCategory) {
  switch (category) {
    case 'video':
      return Video;
    case 'audio':
      return Music;
    case 'image':
      return ImageIcon;
    case 'document':
      return FileText;
    case 'archive':
      return Archive;
    case 'webpage':
      return Globe;
    default:
      return FileText;
  }
}

function mapToQrCategory(category: UniversalMediaCategory): QrShareCategory {
  if (category === 'video') return 'video';
  if (category === 'audio') return 'audio';
  if (category === 'image') return 'thumbnail';
  return 'watch';
}

export function UniversalResultCard({
  link,
  onDownloadStart,
  onCobaltDownload,
  onScheduleDownload,
}: UniversalResultCardProps) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isQROpen, setIsQROpen] = useState(false);
  const [qrInitialId, setQrInitialId] = useState<string | null>(null);

  const CategoryIcon = getCategoryIcon(link.mediaCategory);

  const qrOptions = useMemo<QrShareOption[]>(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const mapped: QrShareOption[] = link.downloads.map((opt) => ({
      id: opt.id,
      category: mapToQrCategory(opt.category),
      label: opt.label,
      shortLabel: opt.extension.toUpperCase(),
      detail: opt.detail,
      url: opt.downloadUrl.startsWith('/') && origin ? `${origin}${opt.downloadUrl}` : opt.downloadUrl,
      filenameSlug: `${opt.extension}-${opt.convertMode}`,
    }));

    mapped.push({
      id: 'source-url',
      category: 'watch',
      label: `Open Original ${link.platformName} Link`,
      shortLabel: 'Source URL',
      detail: link.hostname,
      url: link.resolvedUrl,
      filenameSlug: 'source-link',
    });

    return mapped;
  }, [link]);

  function openQrFor(optionId?: string) {
    setQrInitialId(optionId ?? qrOptions[0]?.id ?? null);
    setIsQROpen(true);
  }

  async function handleCopySource() {
    try {
      await navigator.clipboard.writeText(link.inputUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  const primaryDirectVideo = link.downloads.find(
    (d) => d.category === 'video' && d.convertMode === 'original'
  );
  const primaryDirectAudio = link.downloads.find(
    (d) => d.category === 'audio' && d.convertMode === 'original'
  );

  return (
    <motion.section
      aria-label="Universal link download options"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="bg-[#111827] border border-[#232D3F] rounded-xl overflow-hidden"
    >
      {/* Top Preview & Summary Header */}
      <div className="p-5 sm:p-6 border-b border-[#1E2636] flex flex-col md:flex-row gap-5">
        <div className="w-full md:w-72 shrink-0">
          <div className="aspect-video w-full rounded-lg overflow-hidden bg-[#0B0F17] border border-[#232D3F] flex items-center justify-center relative">
            {link.mediaCategory === 'video' && primaryDirectVideo ? (
              <video
                src={primaryDirectVideo.sourceUrl}
                poster={link.thumbnailUrl ?? undefined}
                controls
                preload="metadata"
                className="w-full h-full object-contain bg-black"
              />
            ) : link.thumbnailUrl && !thumbFailed ? (
              <img
                src={link.thumbnailUrl}
                alt={`Preview for ${link.title}`}
                referrerPolicy="no-referrer"
                onError={() => setThumbFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 text-[#94A3B8] p-4 text-center">
                <CategoryIcon className="w-9 h-9 text-[#EF4444]" aria-hidden="true" />
                <span className="font-mono text-xs uppercase tracking-wider text-[#CBD5E1]">
                  {link.platformName}
                </span>
              </div>
            )}
          </div>

          {link.mediaCategory === 'audio' && primaryDirectAudio && (
            <audio
              src={primaryDirectAudio.sourceUrl}
              controls
              preload="metadata"
              className="w-full mt-2.5 h-9"
            />
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#94A3B8]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#F87171]">
                <CategoryIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{link.platformName}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#CBD5E1] truncate max-w-[220px]">
                {link.hostname}
              </span>
              {link.contentLengthBytes && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#CBD5E1] tabular-nums">
                    {formatFileSize(link.contentLengthBytes)}
                  </span>
                </>
              )}
              {link.contentType && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#94A3B8]">
                    {link.contentType.split(';')[0]}
                  </span>
                </>
              )}
            </div>

            <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-snug break-words">
              {link.title}
            </h2>

            {link.description && (
              <p className="text-xs sm:text-sm text-[#94A3B8] line-clamp-2 leading-relaxed">
                {link.description}
              </p>
            )}

            <p className="text-xs font-mono text-[#64748B] truncate" title={link.resolvedUrl}>
              {link.resolvedUrl}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openQrFor()}
              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <QrCode className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
              <span>Share QR</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopySource()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              {copiedUrl ? (
                <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              )}
              <span>{copiedUrl ? 'Copied URL' : 'Copy URL'}</span>
            </button>

            <a
              href={link.resolvedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors"
            >
              <span>Open Source</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      {/* Direct Downloads & Social Mirror Options */}
      <div className="p-5 sm:p-6 space-y-4">
        {link.notice && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-[#0E1420] border border-[#263147]">
            <div className="flex items-start gap-2.5 text-xs text-[#CBD5E1] leading-relaxed">
              <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{link.notice}</span>
            </div>
            <a
              href={link.cobaltFallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onCobaltDownload(link.inputUrl)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-2 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <Film className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open in Cobalt (Auto-Copy)</span>
              <ExternalLink className="w-3 h-3 opacity-85" aria-hidden="true" />
            </a>
          </div>
        )}

        <div className="border border-[#1E2636] rounded-lg overflow-hidden divide-y divide-[#1E2636]">
          {link.downloads.map((opt, idx) => {
            const OptIcon = getCategoryIcon(opt.category);
            const isPrimary = idx === 0;
            return (
              <div
                key={opt.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 bg-[#0E1420] hover:bg-[#141C2B] transition-colors duration-150"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#161E2E] border border-[#263147] flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                    <OptIcon className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-display text-sm font-semibold text-white truncate">
                      {opt.label}
                    </p>
                    <p className="text-xs text-[#94A3B8] truncate">{opt.detail}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                  {onScheduleDownload && (
                    <button
                      type="button"
                      onClick={() =>
                        onScheduleDownload({
                          title: link.title,
                          sourceUrl: link.resolvedUrl,
                          downloadUrl: opt.downloadUrl,
                          formatLabel: opt.label,
                          platformName: link.platformName,
                          estimatedSizeBytes: link.contentLengthBytes ?? undefined,
                          estimatedSizeLabel: link.contentLengthBytes
                            ? formatFileSize(link.contentLengthBytes)
                            : 'Size auto',
                        })
                      }
                      aria-label={`Schedule ${opt.label} for off-peak download`}
                      title="Schedule for off-peak download"
                      className="inline-flex items-center justify-center gap-1 min-h-[40px] sm:min-h-[38px] px-2.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                    >
                      <Clock className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                      <span className="hidden md:inline">Schedule</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openQrFor(opt.id)}
                    aria-label={`Generate QR code for ${opt.label}`}
                    title="Send download link to phone via QR"
                    className="inline-flex items-center justify-center gap-1 min-h-[40px] sm:min-h-[38px] px-2.5 py-1.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#CBD5E1] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                    <span className="hidden md:inline">QR</span>
                  </button>

                  <a
                    href={opt.downloadUrl}
                    download
                    onClick={() => onDownloadStart(opt.label)}
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-[38px] px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                      isPrimary
                        ? 'bg-[#DC2626] hover:bg-[#EF4444] text-white'
                        : 'bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-white'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download .{opt.extension.toUpperCase()}</span>
                  </a>
                </div>
              </div>
            );
          })}
        </div>

        {/* Always provide a quick Cobalt mirror row for social links when not already shown in the notice */}
        {!link.notice &&
          ['tiktok', 'instagram', 'twitter', 'reddit', 'vimeo', 'facebook', 'soundcloud', 'twitch', 'dailymotion', 'pinterest', 'bilibili'].includes(
            link.platformId
          ) && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 rounded-lg bg-[#0B0F17] border border-[#1E2636] text-xs text-[#94A3B8]">
              <span>Need alternate quality or watermark-free social extraction?</span>
              <a
                href={link.cobaltFallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onCobaltDownload(link.inputUrl)}
                className="inline-flex items-center gap-1.5 font-semibold text-[#E2E8F0] hover:text-white whitespace-nowrap shrink-0"
              >
                <span>Open in Cobalt (Auto-Copy Link)</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
              </a>
            </div>
          )}
      </div>

      <QRCodeModal
        isOpen={isQROpen}
        onClose={() => setIsQROpen(false)}
        title={link.title}
        options={qrOptions}
        initialOptionId={qrInitialId}
      />
    </motion.section>
  );
}
