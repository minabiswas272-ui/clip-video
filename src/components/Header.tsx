import { type User } from 'firebase/auth';
import { Fingerprint, Lock, LogIn, LogOut, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { PWAInstallButton } from './PWAInstallButton';
import { SpeedTestWidget } from './SpeedTestWidget';

interface HeaderProps {
  authReady: boolean;
  user: User | null;
  scheduledCount?: number;
  isLockEnabled?: boolean;
  guestQuotaLabel?: string;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenAR: () => void;
  onOpenLockSettings: () => void;
  onLockNow: () => void;
  onOpenMonitor?: () => void;
}

export function Header({
  authReady,
  user,
  scheduledCount = 0,
  isLockEnabled = false,
  guestQuotaLabel,
  onSignIn,
  onSignOut,
  onOpenAR,
  onOpenLockSettings,
  onLockNow,
  onOpenMonitor,
}: HeaderProps) {
  const shortName =
    user?.displayName?.split(' ')[0] || user?.email?.split('@')[0] || 'Account';

  return (
    <header className="border-b border-[#1E2636] bg-[#0B0F17]/95 backdrop-blur-sm sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
        <a
          href="#downloader"
          aria-label="ClipVault Home"
          className="group inline-flex items-center gap-2 sm:gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] rounded-md"
        >
          <span className="w-8 h-8 rounded-lg overflow-hidden shrink-0 inline-flex items-center justify-center bg-[#0B0F17] border border-[#232D3F] transition-transform duration-150 group-hover:scale-105">
            <img
              src="/src/assets/images/clipvault_logo_1796888156207.jpg"
              alt="ClipVault logo"
              width={32}
              height={32}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-[1.85]"
            />
          </span>
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white">
            Clip<span className="text-[#EF4444]">Vault</span>
          </span>
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-3 lg:gap-4 xl:gap-5 text-[13px] xl:text-sm font-medium text-[#94A3B8]"
        >
          <a
            href="#downloader"
            className="hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4"
          >
            Downloader
          </a>
          <a
            href="#playlist-analytics"
            className="hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4"
          >
            Analytics
          </a>
          <a
            href="#doc-analyzer"
            className="hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4"
          >
            Doc Analyzer
          </a>
          <a
            href="#decision-scorer"
            className="hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4"
          >
            Sort &amp; Decide
          </a>
          <a
            href="#download-schedule"
            className="hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4 tabular-nums"
          >
            {scheduledCount > 0 ? `Schedule (${scheduledCount})` : 'Schedule'}
          </a>
          <a
            href="#saved-history"
            className="hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 py-1 hover:underline underline-offset-4"
          >
            History
          </a>
        </nav>

        <div className="flex items-center gap-1 sm:gap-1.5 xl:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenLockSettings}
            data-lock-active={isLockEnabled ? 'true' : 'false'}
            aria-label={
              isLockEnabled
                ? 'Fingerprint and Face Lock settings — Protection active'
                : 'Fingerprint and Face Lock settings'
            }
            title={
              isLockEnabled
                ? 'Fingerprint & Face Lock (Protection Active)'
                : 'Fingerprint & Face Lock'
            }
            className={`relative inline-flex items-center justify-center gap-1.5 min-h-[36px] sm:min-h-[40px] px-2 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold rounded-lg border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
              isLockEnabled
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 shadow-[0_0_16px_-4px_rgba(16,185,129,0.45)]'
                : 'text-white bg-[#161E2E] hover:bg-[#1E293D] border-[#263147]'
            }`}
          >
            <span className="relative inline-flex items-center justify-center">
              {isLockEnabled && (
                <motion.span
                  aria-hidden="true"
                  className="absolute inset-0 -m-1 rounded-full bg-emerald-400/25 pointer-events-none"
                  animate={{ scale: [0.95, 1.45, 0.95], opacity: [0.3, 0.65, 0.3] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}
              <Fingerprint
                className={`relative w-3.5 h-3.5 ${isLockEnabled ? 'text-emerald-300' : 'text-[#EF4444]'}`}
                aria-hidden="true"
              />
              {isLockEnabled && (
                <span
                  data-testid="header-lock-pulse-badge"
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 flex h-2 w-2 items-center justify-center"
                >
                  <motion.span
                    className="absolute inline-flex h-full w-full rounded-full bg-emerald-400"
                    animate={{ scale: [1, 2.3], opacity: [0.85, 0] }}
                    transition={{
                      duration: 2,
                      repeat: Infinity,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400 ring-2 ring-[#0B0F17]" />
                </span>
              )}
            </span>
            <span className="hidden xl:inline">{isLockEnabled ? 'Lock On' : 'App Lock'}</span>
          </button>

          {isLockEnabled && (
            <button
              type="button"
              onClick={onLockNow}
              aria-label="Lock ClipVault now"
              title="Lock ClipVault now"
              className="inline-flex items-center justify-center min-h-[36px] sm:min-h-[40px] px-2 sm:px-2.5 py-1.5 sm:py-2 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg transition-colors duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAR}
            aria-label="Open AR 3D Gallery"
            title="AR 3D Gallery"
            className="inline-flex items-center justify-center gap-1.5 min-h-[36px] sm:min-h-[40px] px-2 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-white bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
            <span className="hidden sm:inline">AR</span>
          </button>

          <SpeedTestWidget onOpenMonitor={onOpenMonitor} />
          <span className="hidden sm:inline-flex">
            <PWAInstallButton />
          </span>
          {!authReady ? (
            <div className="h-9 sm:h-10 w-16 sm:w-24 rounded-lg bg-[#161E2E] animate-pulse" />
          ) : user ? (
            <button
              type="button"
              onClick={onSignOut}
              aria-label={`Sign out (${shortName})`}
              className="inline-flex items-center gap-1.5 sm:gap-2 min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-4 py-2 text-xs font-semibold text-[#E2E8F0] bg-[#161E2E] border border-[#263147] rounded-lg hover:bg-[#1E293D] hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <LogOut className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              <span className="hidden sm:inline max-w-[120px] truncate">{shortName} · Sign out</span>
              <span className="sm:hidden">Out</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              {guestQuotaLabel && (
                <span className="hidden lg:inline-flex text-[11px] font-medium text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2 py-1 rounded-md">
                  {guestQuotaLabel}
                </span>
              )}
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 sm:gap-2 min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-4 py-2 text-xs font-semibold text-[#E2E8F0] bg-[#161E2E] border border-[#263147] rounded-lg hover:bg-[#1E293D] hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <LogIn className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                <span>Sign in</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

