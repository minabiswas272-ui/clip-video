import { AlertCircle, Delete, Fingerprint, Lock, ScanFace, Unlock } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  authenticatePlatformBiometric,
  type BiometricCredentialType,
  type BiometricLockConfig,
  getLockoutRemainingMs,
  hasEnrolledBiometric,
  recordPinAttemptResult,
  verifyPinHash,
} from '../lib/biometricLock';
import { extractErrorMessage } from '../lib/errorUtils';

interface AppLockScreenProps {
  isLocked: boolean;
  config: BiometricLockConfig;
  onUnlockSuccess: (nextConfig: BiometricLockConfig) => void;
  onConfigChange: (nextConfig: BiometricLockConfig) => void;
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function AppLockScreen({
  isLocked,
  config,
  onUnlockSuccess,
  onConfigChange,
}: AppLockScreenProps) {
  const [pin, setPin] = useState('');
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState<BiometricCredentialType | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const authAbortRef = useRef<AbortController | null>(null);

  const lockoutRemainingMs = getLockoutRemainingMs(config, nowMs);
  const isLockedOut = lockoutRemainingMs > 0;

  useEffect(() => {
    if (!isLocked) {
      authAbortRef.current?.abort();
      authAbortRef.current = null;
      setPin('');
      setErrorMessage(null);
      setBiometricBusy(null);
      setVerifyingPin(false);
      return;
    }

    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      authAbortRef.current?.abort();
      authAbortRef.current = null;
      window.clearInterval(interval);
      document.body.style.overflow = prevOverflow;
    };
  }, [isLocked]);

  if (!isLocked) return null;

  const hasFingerprint = hasEnrolledBiometric(config, 'fingerprint');
  const hasFace = hasEnrolledBiometric(config, 'face');
  const hasAnyBiometric = config.credentials.length > 0;
  const hasPin = Boolean(config.pinHash && config.pinSalt);

  const handleBiometricUnlock = async (type: BiometricCredentialType) => {
    authAbortRef.current?.abort();
    const controller = new AbortController();
    authAbortRef.current = controller;

    setBiometricBusy(type);
    setErrorMessage(null);
    try {
      const result: unknown = await authenticatePlatformBiometric(
        config.credentials,
        type,
        controller.signal
      );
      if (controller.signal.aborted) return;

      const credentialId =
        result &&
        typeof result === 'object' &&
        typeof (result as { credentialId?: unknown }).credentialId === 'string'
          ? (result as { credentialId: string }).credentialId.trim()
          : '';
      if (!credentialId) {
        setErrorMessage('Biometric verification returned an incomplete assertion response.');
        return;
      }

      const nowIso = new Date().toISOString();
      const nextConfig: BiometricLockConfig = {
        ...config,
        failedAttempts: 0,
        lockedUntilMs: null,
        credentials: config.credentials.map((cred) =>
          cred.id === credentialId ? { ...cred, lastUsedAt: nowIso } : cred
        ),
        updatedAt: nowIso,
      };
      onUnlockSuccess(nextConfig);
    } catch (error) {
      setErrorMessage(
        extractErrorMessage(
          error,
          'Biometric unlock failed. Try again or use your Recovery PIN.'
        )
      );
    } finally {
      if (authAbortRef.current === controller) {
        authAbortRef.current = null;
      }
      setBiometricBusy(null);
    }
  };

  const handlePinSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (isLockedOut || verifyingPin || !hasPin) return;

    const cleaned = pin.trim();
    if (cleaned.length < 4) {
      setErrorMessage('Enter your 4 to 6 digit Recovery PIN.');
      return;
    }

    setVerifyingPin(true);
    setErrorMessage(null);
    try {
      const valid = await verifyPinHash(cleaned, config.pinHash, config.pinSalt);
      const outcome = recordPinAttemptResult(config, valid, Date.now());
      onConfigChange(outcome.nextConfig);

      if (valid) {
        setPin('');
        onUnlockSuccess(outcome.nextConfig);
      } else {
        setPin('');
        if (outcome.lockoutMs > 0) {
          setErrorMessage(
            `Too many incorrect PIN attempts. Locked for ${Math.ceil(outcome.lockoutMs / 1000)} seconds.`
          );
        } else {
          setErrorMessage(
            `Incorrect PIN. ${outcome.remainingAttempts} attempt${outcome.remainingAttempts === 1 ? '' : 's'} remaining before temporary lockout.`
          );
        }
      }
    } finally {
      setVerifyingPin(false);
    }
  };

  const appendDigit = (digit: string) => {
    if (isLockedOut || verifyingPin) return;
    setErrorMessage(null);
    setPin((prev) => (prev.length < 6 ? prev + digit : prev));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B0F17]/98 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-lock-screen-title"
    >
      <div className="w-full max-w-sm bg-[#111827] border border-[#232D3F] rounded-2xl p-6 shadow-2xl space-y-5 my-auto">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#DC2626]/15 border border-[#DC2626]/30 flex items-center justify-center mx-auto text-[#EF4444]">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 id="app-lock-screen-title" className="font-display text-xl font-bold text-white">
            ClipVault is Locked
          </h1>
          <p className="text-xs text-[#94A3B8]">
            Verify with {hasAnyBiometric ? 'Fingerprint, Face Lock, or your Recovery PIN' : 'your Recovery PIN'} to resume.
          </p>
        </div>

        {/* Biometric Unlock Buttons */}
        {hasAnyBiometric && (
          <div className={`grid gap-2.5 ${hasFingerprint && hasFace ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {hasFingerprint && (
              <button
                type="button"
                onClick={() => void handleBiometricUnlock('fingerprint')}
                disabled={biometricBusy !== null}
                className="flex flex-col items-center justify-center gap-1.5 px-3 py-3.5 rounded-xl bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Fingerprint className="w-6 h-6 text-[#EF4444]" aria-hidden="true" />
                <span>
                  {biometricBusy === 'fingerprint' ? 'Scanning...' : 'Fingerprint'}
                </span>
              </button>
            )}

            {hasFace && (
              <button
                type="button"
                onClick={() => void handleBiometricUnlock('face')}
                disabled={biometricBusy !== null}
                className="flex flex-col items-center justify-center gap-1.5 px-3 py-3.5 rounded-xl bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                <ScanFace className="w-6 h-6 text-[#EF4444]" aria-hidden="true" />
                <span>{biometricBusy === 'face' ? 'Scanning...' : 'Face Lock'}</span>
              </button>
            )}
          </div>
        )}

        {/* Recovery PIN Form + Keypad */}
        {hasPin && (
          <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-3.5">
            {hasAnyBiometric && (
              <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-[#64748B]">
                <span className="h-px flex-1 bg-[#1E2636]" />
                <span>or enter Recovery PIN</span>
                <span className="h-px flex-1 bg-[#1E2636]" />
              </div>
            )}

            <div>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={6}
                disabled={isLockedOut || verifyingPin}
                value={pin}
                onChange={(e) => {
                  setErrorMessage(null);
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                }}
                placeholder="Enter 4–6 digit PIN"
                aria-label="Recovery PIN"
                className="w-full text-center tracking-[0.45em] text-lg font-semibold px-4 py-3 rounded-xl bg-[#0B0F17] border border-[#232D3F] text-white placeholder:tracking-normal placeholder:text-sm placeholder:font-normal placeholder-[#64748B] focus:outline-none focus:border-[#EF4444] disabled:opacity-50"
              />
            </div>

            {/* Compact Touch Keypad */}
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="PIN keypad">
              {KEYPAD_DIGITS.map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={isLockedOut || verifyingPin}
                  onClick={() => appendDigit(digit)}
                  className="h-11 rounded-xl bg-[#0B0F17] hover:bg-[#161E2E] border border-[#1E2636] text-base font-semibold text-white transition-colors disabled:opacity-40 cursor-pointer"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                disabled={isLockedOut || verifyingPin || pin.length === 0}
                onClick={() => setPin('')}
                className="h-11 rounded-xl bg-[#0B0F17] hover:bg-[#161E2E] border border-[#1E2636] text-xs font-semibold text-[#94A3B8] hover:text-white transition-colors disabled:opacity-40 cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={isLockedOut || verifyingPin}
                onClick={() => appendDigit('0')}
                className="h-11 rounded-xl bg-[#0B0F17] hover:bg-[#161E2E] border border-[#1E2636] text-base font-semibold text-white transition-colors disabled:opacity-40 cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                disabled={isLockedOut || verifyingPin || pin.length === 0}
                onClick={() => setPin((prev) => prev.slice(0, -1))}
                aria-label="Delete last digit"
                className="h-11 rounded-xl bg-[#0B0F17] hover:bg-[#161E2E] border border-[#1E2636] inline-flex items-center justify-center text-[#94A3B8] hover:text-white transition-colors disabled:opacity-40 cursor-pointer"
              >
                <Delete className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="submit"
              disabled={isLockedOut || verifyingPin || pin.length < 4}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-45 disabled:cursor-not-allowed text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              <Unlock className="w-4 h-4" aria-hidden="true" />
              <span>
                {isLockedOut
                  ? `Try again in ${Math.ceil(lockoutRemainingMs / 1000)}s`
                  : verifyingPin
                    ? 'Verifying PIN...'
                    : 'Unlock ClipVault'}
              </span>
            </button>
          </form>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}
