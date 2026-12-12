import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Fingerprint,
  Info,
  KeyRound,
  Lock,
  ScanFace,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  type AutoLockTimeoutMinutes,
  type BiometricCredentialType,
  type BiometricLockConfig,
  type BiometricSupportInfo,
  buildStandaloneBiometricUrl,
  detectBiometricSupport,
  enrollPlatformBiometric,
  formatEnrolledCredentialDate,
  hashPinWithSalt,
  isBiometricCancellationError,
  isValidEnrolledCredential,
  isValidPinFormat,
} from '../lib/biometricLock';
import { extractErrorMessage, toSafeString } from '../lib/errorUtils';

interface BiometricLockModalProps {
  isOpen: boolean;
  config: BiometricLockConfig;
  userEmail?: string | null;
  onClose: () => void;
  onUpdateConfig: (next: BiometricLockConfig) => void;
  onLockNow: () => void;
  onToast?: (message: string) => void;
}

const AUTO_LOCK_OPTIONS: Array<{ value: AutoLockTimeoutMinutes; label: string }> = [
  { value: 0, label: 'On every page reload' },
  { value: 1, label: 'After 1 minute idle' },
  { value: 5, label: 'After 5 minutes idle' },
  { value: 15, label: 'After 15 minutes idle' },
  { value: -1, label: 'Manual lock only' },
];

export function BiometricLockModal({
  isOpen,
  config,
  userEmail,
  onClose,
  onUpdateConfig,
  onLockNow,
  onToast,
}: BiometricLockModalProps) {
  const [support, setSupport] = useState<BiometricSupportInfo | null>(null);
  const [enrollingType, setEnrollingType] = useState<BiometricCredentialType | null>(null);
  const [biometricMessage, setBiometricMessage] = useState<{
    kind: 'success' | 'error' | 'info';
    title: string;
    text: string;
  } | null>(null);

  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [pinMessage, setPinMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const enrollAbortRef = useRef<AbortController | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const standaloneUrl = useMemo(
    () => (typeof window !== 'undefined' ? buildStandaloneBiometricUrl(window.location.href) : ''),
    []
  );

  useEffect(() => {
    if (!isOpen) {
      enrollAbortRef.current?.abort();
      enrollAbortRef.current = null;
      return;
    }
    let active = true;
    setBiometricMessage(null);
    setPinMessage(null);
    void detectBiometricSupport().then((info) => {
      if (active) setSupport(info);
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      active = false;
      enrollAbortRef.current?.abort();
      enrollAbortRef.current = null;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const hasPin = Boolean(config.pinHash && config.pinSalt);
  const hasAnyMethod = hasPin || config.credentials.length > 0;

  const handleToggleEnabled = () => {
    if (!hasAnyMethod) {
      setPinMessage({
        kind: 'error',
        text: 'Enroll Fingerprint, Face Lock, or set a Recovery PIN before enabling App Lock.',
      });
      return;
    }
    const nextEnabled = !config.enabled;
    onUpdateConfig({
      ...config,
      enabled: nextEnabled,
      updatedAt: new Date().toISOString(),
    });
    onToast?.(nextEnabled ? 'App Lock enabled.' : 'App Lock disabled.');
  };

  const handleEnroll = async (type: BiometricCredentialType) => {
    if (isBlockedByEmbeddedFrame) {
      setBiometricMessage({
        kind: 'error',
        title: 'Embedded frame blocked biometrics',
        text: 'This embedded preview frame blocks OS Fingerprint and Face Lock prompts. Open ClipVault in a standalone browser tab below or set a Recovery PIN.',
      });
      return;
    }

    enrollAbortRef.current?.abort();
    const controller = new AbortController();
    enrollAbortRef.current = controller;

    setEnrollingType(type);
    setBiometricMessage(null);
    try {
      const credential: unknown = await enrollPlatformBiometric(
        type,
        undefined,
        userEmail || 'ClipVault Owner',
        controller.signal
      );
      if (controller.signal.aborted) return;

      if (!isValidEnrolledCredential(credential)) {
        setBiometricMessage({
          kind: 'error',
          title: type === 'face' ? 'Face Lock failed' : 'Fingerprint enrollment failed',
          text: 'The browser returned an incomplete or invalid biometric credential payload. Please try again or use a Recovery PIN.',
        });
        return;
      }

      const nextCredentials = [
        credential,
        ...config.credentials.filter((item) => item.id !== credential.id),
      ].slice(0, 10);

      onUpdateConfig({
        ...config,
        enabled: true,
        credentials: nextCredentials,
        updatedAt: new Date().toISOString(),
      });
      setBiometricMessage({
        kind: 'success',
        title: type === 'face' ? 'Face Lock ready' : 'Fingerprint ready',
        text:
          type === 'face'
            ? 'Face Lock enrolled and App Lock activated.'
            : 'Fingerprint enrolled and App Lock activated.',
      });
      onToast?.(type === 'face' ? 'Face Lock enabled.' : 'Fingerprint Lock enabled.');
    } catch (error) {
      const canceled = isBiometricCancellationError(error) || controller.signal.aborted;
      const safeText = extractErrorMessage(
        error,
        'Unable to register device biometrics in this browser. Try opening ClipVault in your main browser tab or set a Recovery PIN.'
      );
      setBiometricMessage({
        kind: canceled ? 'info' : 'error',
        title: canceled
          ? 'Enrollment canceled'
          : type === 'face'
            ? 'Face Lock failed'
            : 'Fingerprint enrollment failed',
        text: safeText,
      });
    } finally {
      if (enrollAbortRef.current === controller) {
        enrollAbortRef.current = null;
      }
      setEnrollingType(null);
    }
  };

  const handleCancelEnroll = () => {
    enrollAbortRef.current?.abort(new DOMException('Enrollment canceled by user.', 'AbortError'));
    enrollAbortRef.current = null;
    setEnrollingType(null);
    setBiometricMessage({
      kind: 'info',
      title: 'Enrollment canceled',
      text: 'Biometric setup prompt was canceled. Tap Enroll again or set a Recovery PIN below.',
    });
  };

  const handleRemoveCredential = (credentialId: string) => {
    const remaining = config.credentials.filter((item) => item.id !== credentialId);
    const stillHasMethod = hasPin || remaining.length > 0;
    onUpdateConfig({
      ...config,
      credentials: remaining,
      enabled: stillHasMethod ? config.enabled : false,
      updatedAt: new Date().toISOString(),
    });
    setBiometricMessage({
      kind: 'success',
      title: 'Sensor removed',
      text: stillHasMethod
        ? 'Biometric credential removed.'
        : 'Biometric credential removed and App Lock disabled.',
    });
  };

  const handleSavePin = async (event: FormEvent) => {
    event.preventDefault();
    setPinMessage(null);

    const cleanedPin = pinInput.trim();
    const cleanedConfirm = pinConfirm.trim();

    if (!isValidPinFormat(cleanedPin)) {
      setPinMessage({ kind: 'error', text: 'Enter a 4 to 6 digit numeric PIN.' });
      return;
    }
    if (cleanedPin !== cleanedConfirm) {
      setPinMessage({ kind: 'error', text: 'PIN entries do not match. Re-enter both fields.' });
      return;
    }

    setPinBusy(true);
    try {
      const { hash, salt } = await hashPinWithSalt(cleanedPin);
      onUpdateConfig({
        ...config,
        enabled: true,
        pinHash: hash,
        pinSalt: salt,
        failedAttempts: 0,
        lockedUntilMs: null,
        updatedAt: new Date().toISOString(),
      });
      setPinInput('');
      setPinConfirm('');
      setPinMessage({
        kind: 'success',
        text: hasPin
          ? 'Recovery PIN updated securely.'
          : 'Recovery PIN saved and App Lock enabled.',
      });
      onToast?.('Recovery PIN saved securely.');
    } catch (error) {
      setPinMessage({
        kind: 'error',
        text: extractErrorMessage(error, 'Could not save Recovery PIN.'),
      });
    } finally {
      setPinBusy(false);
    }
  };

  const handleRemovePin = () => {
    const stillHasBiometric = config.credentials.length > 0;
    onUpdateConfig({
      ...config,
      pinHash: null,
      pinSalt: null,
      failedAttempts: 0,
      lockedUntilMs: null,
      enabled: stillHasBiometric ? config.enabled : false,
      updatedAt: new Date().toISOString(),
    });
    setPinMessage({
      kind: 'success',
      text: stillHasBiometric
        ? 'Recovery PIN removed.'
        : 'Recovery PIN removed and App Lock disabled.',
    });
  };

  const handleLockNowClick = () => {
    if (!hasAnyMethod) {
      setPinMessage({
        kind: 'error',
        text: 'Set a Recovery PIN or enroll Fingerprint / Face Lock first.',
      });
      return;
    }
    if (!config.enabled) {
      onUpdateConfig({
        ...config,
        enabled: true,
        updatedAt: new Date().toISOString(),
      });
    }
    onClose();
    onLockNow();
  };

  const handleCopyStandaloneUrl = async () => {
    if (!standaloneUrl) return;
    try {
      await navigator.clipboard.writeText(standaloneUrl);
      setCopiedLink(true);
      onToast?.('App link copied — paste in Chrome or Safari for Fingerprint & Face Lock.');
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onToast?.('Copy the address bar link and open it in Chrome or Safari.');
    }
  };

  const canUseHardwareInCurrentFrame = Boolean(
    support && support.platformAuthenticatorAvailable && support.webAuthnCreateAllowedInFrame
  );
  const isBlockedByEmbeddedFrame = Boolean(
    support && support.inCrossOriginIframe && !support.webAuthnCreateAllowedInFrame
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="biometric-lock-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-[#111827] border border-[#232D3F] rounded-2xl shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#1E2636] bg-[#0F1522]">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/30 flex items-center justify-center text-[#EF4444]">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="biometric-lock-title" className="text-base font-bold text-white">
                Fingerprint &amp; Face Lock
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Protect ClipVault with device biometrics and an encrypted Recovery PIN
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close App Lock settings"
            className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1E293D] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Master Lock Control */}
          <div className="p-4 rounded-xl bg-[#0B0F17] border border-[#1E2636] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-white">
                App Lock Protection: {config.enabled ? 'Active' : 'Off'}
              </p>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                {hasAnyMethod
                  ? `${config.credentials.length} biometric sensor${config.credentials.length === 1 ? '' : 's'} · ${hasPin ? 'Recovery PIN set' : 'No PIN set'}`
                  : 'Enroll a biometric sensor or set a 4–6 digit PIN to activate.'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleEnabled}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  config.enabled
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                    : 'bg-[#161E2E] border-[#263147] text-[#E2E8F0] hover:bg-[#1E293D]'
                }`}
              >
                {config.enabled ? 'Turn Off' : 'Enable Lock'}
              </button>

              <button
                type="button"
                onClick={handleLockNowClick}
                disabled={!hasAnyMethod}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-45 disabled:cursor-not-allowed text-white transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lock Now</span>
              </button>
            </div>
          </div>

          {/* Device Biometric Sensors */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <h3 className="text-sm font-semibold text-white">
                Device Fingerprint &amp; Face Lock
              </h3>
              {support && (
                <span className="text-xs text-[#94A3B8]">
                  {toSafeString(support.platformLabel, 'Device Biometrics')}
                </span>
              )}
            </div>

            {support && canUseHardwareInCurrentFrame && (
              <div className="p-3 rounded-xl border bg-emerald-500/10 border-emerald-500/25 text-emerald-200 text-xs leading-relaxed flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
                <p>
                  {toSafeString(support.platformLabel, 'Device Biometrics')} is ready. Tap <strong className="text-white">Enroll Fingerprint</strong> or{' '}
                  <strong className="text-white">Enroll Face Lock</strong> below to register with your device sensor.
                </p>
              </div>
            )}

            {support && isBlockedByEmbeddedFrame && (
              <div className="p-3.5 rounded-xl border bg-[#0B0F17] border-[#263147] text-xs leading-relaxed space-y-3">
                <div className="flex items-start gap-2.5 text-[#CBD5E1]">
                  <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-[#EF4444]" aria-hidden="true" />
                  <p>
                    Android/iOS security blocks Fingerprint &amp; Face Lock prompts inside preview frames. Open ClipVault directly in your browser tab to enroll your sensor in 1 tap:
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-semibold text-white transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open in Browser Tab</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyStandaloneUrl()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] transition-colors cursor-pointer"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>Copied Link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                        <span>Copy App Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {support && !canUseHardwareInCurrentFrame && !isBlockedByEmbeddedFrame && (
              <div className="p-3 rounded-xl border bg-[#0B0F17] border-[#1E2636] text-[#94A3B8] text-xs leading-relaxed">
                No hardware biometric sensor was reported by this browser session. Use your Recovery PIN below on this device, or open ClipVault on a phone/laptop with Fingerprint or Face Unlock.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handleEnroll('fingerprint')}
                disabled={enrollingType !== null}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-sm font-semibold text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Fingerprint className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
                <span>
                  {enrollingType === 'fingerprint' ? 'Waiting for sensor...' : 'Enroll Fingerprint'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleEnroll('face')}
                disabled={enrollingType !== null}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-sm font-semibold text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                <ScanFace className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
                <span>
                  {enrollingType === 'face' ? 'Waiting for Face ID...' : 'Enroll Face Lock'}
                </span>
              </button>
            </div>

            {enrollingType !== null && (
              <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0B0F17] border border-[#232D3F] text-xs text-[#CBD5E1]">
                <span>Complete the Fingerprint or Face prompt on your device...</span>
                <button
                  type="button"
                  onClick={handleCancelEnroll}
                  className="px-2.5 py-1 rounded-md bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-white font-semibold shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}

            {biometricMessage && (
              <div
                role={biometricMessage.kind === 'error' ? 'alert' : 'status'}
                data-biometric-status={biometricMessage.kind}
                className={`text-xs px-3.5 py-2.5 rounded-xl border space-y-1.5 ${
                  biometricMessage.kind === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : biometricMessage.kind === 'info'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                      : 'bg-red-500/10 border-red-500/30 text-red-200'
                }`}
              >
                <div className="flex items-start gap-2">
                  {biometricMessage.kind === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
                  ) : biometricMessage.kind === 'info' ? (
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
                  )}
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-white">
                      {toSafeString(biometricMessage.title, 'Biometric Status')}
                    </p>
                    <p className="leading-relaxed">
                      {extractErrorMessage(
                        biometricMessage.text,
                        'Biometric operation updated.'
                      )}
                    </p>
                  </div>
                </div>
                {biometricMessage.kind === 'error' && support?.inCrossOriginIframe && standaloneUrl && (
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-white underline underline-offset-2 font-semibold pl-6"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open ClipVault in standalone browser tab</span>
                  </a>
                )}
              </div>
            )}

            {config.credentials.filter(isValidEnrolledCredential).length > 0 && (
              <ul className="space-y-2">
                {config.credentials.filter(isValidEnrolledCredential).map((cred) => (
                  <li
                    key={cred.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#0B0F17] border border-[#1E2636]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {cred.type === 'face' ? (
                        <ScanFace className="w-4 h-4 text-[#EF4444] shrink-0" aria-hidden="true" />
                      ) : (
                        <Fingerprint className="w-4 h-4 text-[#EF4444] shrink-0" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {toSafeString(cred.label, cred.type === 'face' ? 'Face Lock' : 'Fingerprint')}
                        </p>
                        <p className="text-[11px] text-[#94A3B8]">
                          Enrolled {formatEnrolledCredentialDate(cred.createdAt)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveCredential(cred.id)}
                      aria-label={`Remove ${toSafeString(cred.label, cred.type === 'face' ? 'Face Lock' : 'Fingerprint')}`}
                      className="p-2 rounded-lg text-[#94A3B8] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recovery PIN Section */}
          <section className="pt-4 border-t border-[#1E2636] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-white">
                  Recovery PIN (4–6 Digits)
                </h3>
              </div>
              {hasPin && (
                <button
                  type="button"
                  onClick={handleRemovePin}
                  className="text-xs text-[#94A3B8] hover:text-red-400 transition-colors cursor-pointer"
                >
                  Remove PIN
                </button>
              )}
            </div>

            <p className="text-xs text-[#94A3B8]">
              Hashed locally with salted PBKDF2-SHA256 (100,000 iterations). Works as a backup when
              biometrics are unavailable and locks out after 5 failed attempts.
            </p>

            <form onSubmit={(e) => void handleSavePin(e)} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={hasPin ? 'New PIN (4–6)' : 'Set PIN (4–6)'}
                aria-label="New Recovery PIN"
                className="px-3.5 py-2.5 rounded-xl bg-[#0B0F17] border border-[#232D3F] text-sm text-white placeholder-[#64748B] focus:outline-none focus:border-[#EF4444]"
              />
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="Confirm PIN"
                aria-label="Confirm Recovery PIN"
                className="px-3.5 py-2.5 rounded-xl bg-[#0B0F17] border border-[#232D3F] text-sm text-white placeholder-[#64748B] focus:outline-none focus:border-[#EF4444]"
              />
              <button
                type="submit"
                disabled={pinBusy || pinInput.length < 4}
                className="px-4 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                {pinBusy ? 'Securing...' : hasPin ? 'Update PIN' : 'Save PIN'}
              </button>
            </form>

            {pinMessage && (
              <div
                role={pinMessage.kind === 'error' ? 'alert' : 'status'}
                className={`flex items-start gap-2 text-xs px-3 py-2 rounded-lg border ${
                  pinMessage.kind === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                    : 'bg-red-500/10 border-red-500/30 text-red-300'
                }`}
              >
                {pinMessage.kind === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
                )}
                <span>{extractErrorMessage(pinMessage.text, 'Recovery PIN status updated.')}</span>
              </div>
            )}
          </section>

          {/* Auto-Lock Policy */}
          <section className="pt-4 border-t border-[#1E2636] space-y-3">
            <h3 className="text-sm font-semibold text-white">Auto-Lock Timing</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <label className="block space-y-1">
                <span className="text-xs text-[#94A3B8]">Lock automatically</span>
                <select
                  value={config.autoLockMinutes}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      autoLockMinutes: Number(e.target.value) as AutoLockTimeoutMinutes,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-xl bg-[#0B0F17] border border-[#232D3F] text-xs font-medium text-white focus:outline-none focus:border-[#EF4444]"
                >
                  {AUTO_LOCK_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-start gap-2.5 pt-4 sm:pt-5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.lockOnTabHidden}
                  onChange={(e) =>
                    onUpdateConfig({
                      ...config,
                      lockOnTabHidden: e.target.checked,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="mt-0.5 rounded border-[#334155] bg-[#0B0F17] text-[#DC2626] focus:ring-[#EF4444]"
                />
                <span className="text-xs text-[#CBD5E1] leading-snug">
                  Lock immediately when switching tabs or minimizing browser
                </span>
              </label>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
