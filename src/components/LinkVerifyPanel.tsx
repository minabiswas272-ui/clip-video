import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Globe,
  Info,
  Loader2,
  Lock,
  LockOpen,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import {
  type AiLinkRecommendation,
  type LinkCheckStatus,
  type LinkRiskLevel,
  type LinkVerificationReport,
} from '../lib/linkIntelligence';

export type VerifyStatus = 'idle' | 'loading' | 'success' | 'error';

interface LinkVerifyPanelProps {
  status: VerifyStatus;
  report: LinkVerificationReport | null;
  error: string | null;
  onRetry: () => void;
  onDismiss: () => void;
  onProceedToDownload: (finalUrl: string) => void;
  onScheduleVerified: (report: LinkVerificationReport) => void;
}

const RISK_STYLES: Record<
  LinkRiskLevel,
  {
    border: string;
    accentText: string;
    barBg: string;
    icon: typeof ShieldCheck;
  }
> = {
  trusted: {
    border: 'border-[#1E3A2F]',
    accentText: 'text-[#22C55E]',
    barBg: 'bg-[#22C55E]',
    icon: ShieldCheck,
  },
  caution: {
    border: 'border-[#4A3717]',
    accentText: 'text-[#F59E0B]',
    barBg: 'bg-[#F59E0B]',
    icon: ShieldAlert,
  },
  high_risk: {
    border: 'border-[#5C1D24]',
    accentText: 'text-[#EF4444]',
    barBg: 'bg-[#EF4444]',
    icon: ShieldX,
  },
  blocked: {
    border: 'border-[#7F1D1D]',
    accentText: 'text-[#EF4444]',
    barBg: 'bg-[#EF4444]',
    icon: ShieldX,
  },
};

const RECOMMENDATION_META: Record<
  AiLinkRecommendation,
  { label: string; textClass: string }
> = {
  safe_to_download: {
    label: 'Recommended: Safe to Download',
    textClass: 'text-[#22C55E]',
  },
  verify_source: {
    label: 'Recommended: Verify Source First',
    textClass: 'text-[#F59E0B]',
  },
  avoid: {
    label: 'Recommended: Avoid Downloading',
    textClass: 'text-[#EF4444]',
  },
};

function renderCheckIcon(status: LinkCheckStatus) {
  switch (status) {
    case 'pass':
      return <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" aria-hidden="true" />;
    case 'warn':
      return <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" aria-hidden="true" />;
    case 'fail':
      return <XCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />;
    default:
      return <Info className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" aria-hidden="true" />;
  }
}

export function LinkVerifyPanel({
  status,
  report,
  error,
  onRetry,
  onDismiss,
  onProceedToDownload,
  onScheduleVerified,
}: LinkVerifyPanelProps) {
  const [traceExpanded, setTraceExpanded] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (status === 'idle') {
    return null;
  }

  if (status === 'loading') {
    return (
      <section
        role="status"
        aria-live="polite"
        aria-label="Verifying link intelligence"
        className="bg-[#111827] border border-[#232D3F] rounded-xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-[#EF4444] animate-spin shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-white">
                Running Link Verify Intelligence...
              </h2>
              <p className="text-xs sm:text-sm text-[#94A3B8]">
                Tracing redirect hops, checking HTTPS &amp; MIME integrity, and generating AI trust summary.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Cancel link verification"
            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] text-[#94A3B8] hover:text-white bg-[#161E2E] border border-[#263147] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 animate-pulse">
          <div className="h-14 rounded-lg bg-[#0B0F17] border border-[#1E2636]" />
          <div className="h-14 rounded-lg bg-[#0B0F17] border border-[#1E2636]" />
          <div className="h-14 rounded-lg bg-[#0B0F17] border border-[#1E2636]" />
        </div>
      </section>
    );
  }

  if (status === 'error' || !report) {
    return (
      <section
        role="alert"
        aria-label="Link verification failed"
        className="bg-[#111827] border border-[#7F1D1D] rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3">
          <ShieldX className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-semibold text-white">
              Link Verification Blocked or Failed
            </h2>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              {error || 'Unable to verify this link. Check the URL and try again.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#161E2E] border border-[#263147] rounded-lg hover:bg-[#1E293D] transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry Verify</span>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss verification error"
            className="inline-flex items-center justify-center min-w-[44px] sm:min-w-[40px] min-h-[44px] sm:min-h-[40px] text-[#94A3B8] hover:text-white bg-[#161E2E] border border-[#263147] rounded-lg hover:bg-[#1E293D] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  const riskStyle = RISK_STYLES[report.riskLevel];
  const VerdictIcon = riskStyle.icon;
  const redirectCount = Math.max(0, report.redirectChain.length - 1);
  const showTraceByDefault = redirectCount > 0;
  const isTraceVisible = showTraceByDefault || traceExpanded;
  const passCount = report.checks.filter((c) => c.status === 'pass').length;
  const warnCount = report.checks.filter((c) => c.status === 'warn').length;
  const failCount = report.checks.filter((c) => c.status === 'fail').length;

  async function handleCopyFinalUrl() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.finalUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard denial silently
    }
  }

  return (
    <section
      aria-label="Link verify intelligence report"
      data-testid="link-verify-panel"
      className={`bg-[#111827] border ${riskStyle.border} rounded-xl overflow-hidden`}
    >
      {/* Top Verdict & Trust Score Header */}
      <div className="p-5 sm:p-6 border-b border-[#1E2636] flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <VerdictIcon className={`w-5 h-5 ${riskStyle.accentText} shrink-0`} aria-hidden="true" />
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
              Link Verify Intelligence
            </h2>
            <span aria-hidden="true" className="text-[#475569]">·</span>
            <span className={`text-sm font-semibold ${riskStyle.accentText}`}>
              {report.verdictLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5 text-[#E2E8F0] font-medium">
              {report.isHttps ? (
                <Lock className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
              ) : (
                <LockOpen className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
              )}
              <span>{report.platformName}</span>
            </span>
            <span aria-hidden="true">·</span>
            <code className="font-mono text-xs text-[#CBD5E1] break-all">{report.hostname}</code>
            {report.httpStatus !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-xs text-[#CBD5E1]">
                  HTTP {report.httpStatus}
                </span>
              </>
            )}
            {report.responseTimeMs !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-xs text-[#CBD5E1]">
                  {report.responseTimeMs} ms
                </span>
              </>
            )}
            {report.contentSizeLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-xs text-[#CBD5E1]">
                  {report.contentSizeLabel}
                </span>
              </>
            )}
            {report.contentType && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-xs text-[#94A3B8]">{report.contentType}</span>
              </>
            )}
          </div>
        </div>

        {/* Score Readout + Header Controls */}
        <div className="flex items-center justify-between lg:justify-end gap-5 shrink-0">
          <div className="min-w-[140px] space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-[#94A3B8]">Trust Score</span>
              <span className="font-mono tabular-nums text-xl font-bold text-white">
                {report.trustScore}
                <span className="text-xs font-normal text-[#64748B]"> / 100</span>
              </span>
            </div>
            <div
              className="w-full h-1.5 bg-[#0B0F17] rounded-full overflow-hidden"
              role="progressbar"
              aria-label="Link trust score"
              aria-valuenow={report.trustScore}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full ${riskStyle.barBg} transition-all duration-300`}
                style={{ width: `${report.trustScore}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRetry}
              aria-label="Re-verify link"
              title="Re-verify link"
              className="inline-flex items-center justify-center min-w-[44px] sm:min-w-[40px] min-h-[44px] sm:min-h-[40px] text-[#CBD5E1] hover:text-white bg-[#161E2E] border border-[#263147] rounded-lg hover:bg-[#1E293D] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss link verification report"
              title="Dismiss report"
              className="inline-flex items-center justify-center min-w-[44px] sm:min-w-[40px] min-h-[44px] sm:min-h-[40px] text-[#94A3B8] hover:text-white bg-[#161E2E] border border-[#263147] rounded-lg hover:bg-[#1E293D] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Body Content */}
      <div className="p-5 sm:p-6 space-y-6">
        {/* Resolved Destination Overview */}
        <div className="bg-[#0B0F17] border border-[#1E2636] rounded-lg p-3.5 sm:p-4 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#CBD5E1]">
              <Globe className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              <span>Resolved Destination</span>
            </span>
            <span className="font-mono tabular-nums text-[11px] text-[#94A3B8]">
              {passCount} passed · {warnCount} warnings · {failCount} failed
            </span>
          </div>
          {report.pageTitle && (
            <p className="text-sm font-medium text-white truncate" title={report.pageTitle}>
              {report.pageTitle}
            </p>
          )}
          <p className="font-mono text-xs text-[#94A3B8] break-all leading-relaxed">
            {report.finalUrl}
          </p>
        </div>

        {/* AI Intelligence Assessment */}
        {report.aiStatus === 'available' && report.aiAnalysis ? (
          <div className="bg-[#0B0F17] border border-[#232D3F] rounded-lg p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#F87171] shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-white">AI Intelligence Assessment</h3>
              </div>
              <span
                className={`text-xs font-semibold ${RECOMMENDATION_META[report.aiAnalysis.recommendation].textClass}`}
              >
                {RECOMMENDATION_META[report.aiAnalysis.recommendation].label}
              </span>
            </div>

            <p className="text-sm text-[#E2E8F0] leading-relaxed">{report.aiAnalysis.summary}</p>
            <p className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
              <span className="text-[#CBD5E1] font-medium">Payload preview:</span>{' '}
              {report.aiAnalysis.contentAssessment}
            </p>

            {report.aiAnalysis.safetySignals.length > 0 && (
              <ul className="space-y-1.5 pt-1 border-t border-[#1E2636]">
                {report.aiAnalysis.safetySignals.map((signal, idx) => (
                  <li
                    key={`${idx}-${signal.slice(0, 24)}`}
                    className="flex items-start gap-2 text-xs text-[#CBD5E1] leading-relaxed"
                  >
                    <ArrowRight
                      className="w-3.5 h-3.5 text-[#64748B] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{signal}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="bg-[#0B0F17] border border-[#1E2636] rounded-lg px-4 py-3 flex items-start gap-2.5 text-xs text-[#94A3B8]">
            <Info className="w-4 h-4 text-[#64748B] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {report.aiError ||
                'AI link intelligence summary is unavailable right now. Live security checks below are complete.'}
            </span>
          </div>
        )}

        {/* Security & Integrity Checks Grid */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
            Security &amp; Integrity Checks
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {report.checks.map((check) => (
              <div
                key={check.id}
                className="bg-[#0B0F17] border border-[#1E2636] rounded-lg p-3.5 flex items-start gap-3"
              >
                {renderCheckIcon(check.status)}
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs sm:text-sm font-semibold text-white">{check.label}</p>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">{check.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Redirect Chain Trace */}
        {report.redirectChain.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                Redirect Chain Trace ({report.redirectChain.length}{' '}
                {report.redirectChain.length === 1 ? 'hop' : 'hops'})
              </h3>
              {!showTraceByDefault && (
                <button
                  type="button"
                  onClick={() => setTraceExpanded((prev) => !prev)}
                  aria-expanded={isTraceVisible}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#94A3B8] hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] rounded px-1.5 py-1"
                >
                  <span>{isTraceVisible ? 'Hide trace' : 'Inspect trace'}</span>
                  {isTraceVisible ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>

            {isTraceVisible && (
              <ol className="bg-[#0B0F17] border border-[#1E2636] rounded-lg divide-y divide-[#1E2636]">
                {report.redirectChain.map((hop) => (
                  <li
                    key={`${hop.step}-${hop.url}`}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums text-[#64748B]">
                        {String(hop.step).padStart(2, '0')}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          hop.statusCode >= 200 && hop.statusCode < 300
                            ? 'text-[#22C55E]'
                            : hop.statusCode >= 300 && hop.statusCode < 400
                              ? 'text-[#F59E0B]'
                              : 'text-[#EF4444]'
                        }`}
                      >
                        {hop.statusCode}
                      </span>
                      <span className="font-mono text-[#E2E8F0] font-medium">{hop.host}</span>
                      {hop.crossDomain && (
                        <span className="text-[11px] font-medium text-[#F59E0B]">
                          · Cross-domain
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-[#64748B] truncate sm:ml-auto">
                      {hop.url}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="px-5 sm:px-6 py-4 bg-[#0D1320] border-t border-[#1E2636] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onProceedToDownload(report.finalUrl)}
            className={`inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[40px] px-5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
              report.riskLevel === 'high_risk'
                ? 'bg-[#161E2E] hover:bg-[#1E293D] border border-[#5C1D24] text-[#FCA5A5]'
                : 'bg-[#DC2626] hover:bg-[#EF4444] text-white'
            }`}
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>
              {report.riskLevel === 'high_risk' ? 'Inspect Anyway' : 'Proceed to Download'}
            </span>
          </button>

          {report.riskLevel !== 'high_risk' && (
            <button
              type="button"
              onClick={() => onScheduleVerified(report)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium text-[#E2E8F0] hover:text-white bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <CalendarClock className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
              <span>Schedule Off-Peak</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleCopyFinalUrl()}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:text-white bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
        >
          {copiedUrl ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
              <span>Copied Final URL</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              <span>Copy Final URL</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
