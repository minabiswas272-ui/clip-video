import { Download, MonitorSmartphone, Share, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePWAInstall } from '../lib/pwa';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  useEffect(() => {
    if (!showGuideModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowGuideModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showGuideModal]);

  if (isInstalled) {
    return null;
  }

  async function handleInstallClick() {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    } else {
      setShowGuideModal(true);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstallClick()}
        aria-label={isIOS ? 'Install ClipVault on iOS' : 'Install ClipVault App'}
        className="inline-flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-white bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
      >
        <Download className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
        <span className="hidden sm:inline">{isIOS ? 'Install on iOS' : 'Install App'}</span>
        <span className="sm:hidden">Install</span>
      </button>

      {showGuideModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
            onClick={() => setShowGuideModal(false)}
          >
            <div
              className="w-full max-w-md rounded-xl bg-[#111827] border border-[#232D3F] p-5 sm:p-6 space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#161E2E] border border-[#263147] flex items-center justify-center shrink-0">
                    <MonitorSmartphone className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
                  </div>
                  <div>
                    <h2
                      id="pwa-install-title"
                      className="font-display text-base font-semibold text-white"
                    >
                      Install ClipVault App
                    </h2>
                    <p className="text-xs text-[#94A3B8]">
                      Launch directly from your home screen or desktop dock
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label="Close installation guide"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-3 text-xs sm:text-sm text-[#CBD5E1] border-t border-[#1E2636] pt-4">
                <div className="space-y-1">
                  <p className="font-semibold text-white">Chrome, Edge &amp; Android</p>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    Open ClipVault in a full browser tab and click the{' '}
                    <strong className="text-[#E2E8F0]">Install ClipVault</strong> icon inside the
                    right side of the address bar (or open the browser menu and select{' '}
                    <strong className="text-[#E2E8F0]">Install App</strong>).
                  </p>
                </div>

                <div className="space-y-1 border-t border-[#1E2636] pt-3">
                  <p className="font-semibold text-white inline-flex items-center gap-1.5">
                    <Share className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                    <span>iPhone &amp; iPad (Safari)</span>
                  </p>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    1. Tap the <strong className="text-[#E2E8F0]">Share</strong> button in the Safari
                    toolbar.
                    <br />
                    2. Scroll down and tap{' '}
                    <strong className="text-[#E2E8F0]">Add to Home Screen</strong>.
                  </p>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="inline-flex items-center justify-center min-h-[40px] px-4 py-2 bg-[#DC2626] hover:bg-[#EF4444] text-xs font-semibold text-white rounded-lg transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
