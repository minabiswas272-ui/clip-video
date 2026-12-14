import { AlertCircle, LogIn, ShieldAlert, Sparkles, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { formatRemainingExportsLabel } from '../lib/guestQuota';

interface GuestExportLimitModalProps {
  isOpen: boolean;
  isLoggedIn: boolean;
  onClose: () => void;
  onSignIn: () => void;
}

export function GuestExportLimitModal({
  isOpen,
  isLoggedIn,
  onClose,
  onSignIn,
}: GuestExportLimitModalProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const quotaLabel = formatRemainingExportsLabel(isLoggedIn);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-quota-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#111827] border border-[#232D3F] rounded-2xl shadow-2xl overflow-hidden my-auto p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="guest-quota-modal-title" className="text-base font-bold text-white">
                Daily Guest Export Limit Reached
              </h2>
              <p className="text-xs text-[#94A3B8]">
                {quotaLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close limit warning"
            className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1E293D] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 rounded-xl bg-[#0B0F17] border border-[#1E2636] space-y-3 text-xs leading-relaxed text-[#CBD5E1]">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              Guests enjoy <strong className="text-white">3 free media downloads &amp; subtitle exports</strong> every calendar day without an account.
            </p>
          </div>
          <div className="flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              Sign in with Google to unlock <strong className="text-white">unlimited cloud exports</strong>, saved history sync across devices, and biometric protection features instantly.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignIn();
            }}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-semibold text-white transition-colors cursor-pointer shadow-lg shadow-red-600/20"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>Sign in with Google for Unlimited Exports</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-3 rounded-xl bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
