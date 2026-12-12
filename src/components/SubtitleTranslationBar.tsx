import { AlertCircle, Check, Download, Languages, Loader2, X } from 'lucide-react';
import {
  MAX_TARGET_LANGUAGES_PER_REQUEST,
  MAX_TRANSLATE_CUES,
  type SubtitleTranslationStyle,
  type TranslatedSubtitleTrack,
  TRANSLATION_LANGUAGES,
} from '../lib/subtitleTranslation';

interface SubtitleTranslationBarProps {
  sourceLanguage: string;
  cueCount: number;
  selectedTargetCodes: string[];
  onToggleTargetCode: (code: string) => void;
  onAddTargetCode: (code: string) => void;
  onClearTargets: () => void;
  style: SubtitleTranslationStyle;
  onStyleChange: (style: SubtitleTranslationStyle) => void;
  isTranslating: boolean;
  errorMessage: string | null;
  onTranslate: () => void;
  translatedTracks: Record<string, TranslatedSubtitleTrack>;
  activeTrackKey: string; // 'original' or languageCode
  onSelectTrackKey: (key: string) => void;
  bilingualMode: boolean;
  onBilingualModeChange: (enabled: boolean) => void;
  onExportAllTranslated: () => void;
}

const STYLE_OPTIONS: Array<{ id: SubtitleTranslationStyle; label: string }> = [
  { id: 'natural', label: 'Natural' },
  { id: 'literal', label: 'Literal' },
  { id: 'concise', label: 'Concise' },
];

export function SubtitleTranslationBar({
  sourceLanguage,
  cueCount,
  selectedTargetCodes,
  onToggleTargetCode,
  onAddTargetCode,
  onClearTargets,
  style,
  onStyleChange,
  isTranslating,
  errorMessage,
  onTranslate,
  translatedTracks,
  activeTrackKey,
  onSelectTrackKey,
  bilingualMode,
  onBilingualModeChange,
  onExportAllTranslated,
}: SubtitleTranslationBarProps) {
  const quickLanguages = TRANSLATION_LANGUAGES.filter((l) => l.quickPick);
  const extraLanguages = TRANSLATION_LANGUAGES.filter((l) => !l.quickPick);
  const selectedExtraLanguages = extraLanguages.filter((l) => selectedTargetCodes.includes(l.code));
  const translatedList = Object.values(translatedTracks);
  const atLimit = selectedTargetCodes.length >= MAX_TARGET_LANGUAGES_PER_REQUEST;
  const exceedsCueLimit = cueCount > MAX_TRANSLATE_CUES;

  return (
    <div
      data-testid="subtitle-translation-panel"
      className="px-5 sm:px-6 py-4 bg-[#0B0F17] space-y-3.5"
    >
      {/* Top Row: Heading + Style + Primary Action */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <Languages className="w-4 h-4 text-[#EF4444] shrink-0" aria-hidden="true" />
            <h4 className="text-xs font-semibold text-white">AI Subtitle Translation</h4>
            <span className="text-xs text-[#64748B]" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-[#94A3B8]">
              Select up to {MAX_TARGET_LANGUAGES_PER_REQUEST} target languages
            </span>
          </div>
          {exceedsCueLimit && (
            <p className="text-xs text-[#F59E0B]">
              Long transcript detected ({cueCount} cues). The first {MAX_TRANSLATE_CUES} cues will be translated.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="subtitle-translation-style"
              className="text-xs font-medium text-[#94A3B8] whitespace-nowrap"
            >
              Tone
            </label>
            <select
              id="subtitle-translation-style"
              value={style}
              disabled={isTranslating}
              onChange={(e) => onStyleChange(e.target.value as SubtitleTranslationStyle)}
              className="min-h-[36px] px-2.5 py-1 bg-[#111827] border border-[#263147] rounded-lg text-xs font-medium text-white focus:outline-none focus:border-[#EF4444] disabled:opacity-60"
            >
              {STYLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onTranslate}
            disabled={isTranslating || selectedTargetCodes.length === 0}
            className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3.5 py-1.5 bg-[#DC2626] hover:bg-[#EF4444] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
          >
            {isTranslating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Languages className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {isTranslating
                ? `Translating (${selectedTargetCodes.length})...`
                : selectedTargetCodes.length === 0
                  ? 'Select Languages'
                  : selectedTargetCodes.length === 1
                    ? 'Translate to 1 Language'
                    : `Translate to ${selectedTargetCodes.length} Languages`}
            </span>
          </button>
        </div>
      </div>

      {/* Language Picker Row */}
      <div className="flex flex-wrap items-center gap-1.5">
        {quickLanguages.map((lang) => {
          const isSelected = selectedTargetCodes.includes(lang.code);
          const isTranslated = Boolean(translatedTracks[lang.code]);
          const isDisabled = isTranslating || (!isSelected && atLimit);

          return (
            <button
              key={lang.code}
              type="button"
              aria-pressed={isSelected}
              disabled={isDisabled}
              onClick={() => onToggleTargetCode(lang.code)}
              className={`inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                isSelected
                  ? 'bg-[#1E293D] border-[#EF4444]/70 text-white'
                  : 'bg-[#111827] border-[#232D3F] text-[#CBD5E1] hover:text-white hover:border-[#334155]'
              }`}
            >
              {isSelected && <Check className="w-3 h-3 text-[#EF4444]" aria-hidden="true" />}
              <span>{lang.label}</span>
              <span className="text-[#64748B] font-mono text-[11px]">{lang.code}</span>
              {isTranslated && (
                <span className="text-[10px] font-semibold text-[#22C55E]">Ready</span>
              )}
            </button>
          );
        })}

        {/* Selected non-quick-pick languages */}
        {selectedExtraLanguages.map((lang) => {
          const isTranslated = Boolean(translatedTracks[lang.code]);
          return (
            <button
              key={lang.code}
              type="button"
              aria-pressed={true}
              disabled={isTranslating}
              onClick={() => onToggleTargetCode(lang.code)}
              className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-md border bg-[#1E293D] border-[#EF4444]/70 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3 h-3 text-[#EF4444]" aria-hidden="true" />
              <span>{lang.label}</span>
              <span className="text-[#94A3B8] font-mono text-[11px]">{lang.code}</span>
              {isTranslated && (
                <span className="text-[10px] font-semibold text-[#22C55E]">Ready</span>
              )}
              <X className="w-3 h-3 text-[#94A3B8]" aria-hidden="true" />
            </button>
          );
        })}

        {/* Dropdown for remaining target languages */}
        <label htmlFor="subtitle-more-languages" className="sr-only">
          Add another target language
        </label>
        <select
          id="subtitle-more-languages"
          value=""
          disabled={isTranslating || atLimit}
          onChange={(e) => {
            if (e.target.value) {
              onAddTargetCode(e.target.value);
            }
          }}
          className="min-h-[32px] px-2.5 py-1 bg-[#111827] border border-[#232D3F] rounded-md text-xs font-medium text-[#CBD5E1] focus:outline-none focus:border-[#EF4444] disabled:opacity-45"
        >
          <option value="">+ More languages...</option>
          {extraLanguages
            .filter((lang) => !selectedTargetCodes.includes(lang.code))
            .map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label} — {lang.nativeLabel} ({lang.code})
              </option>
            ))}
        </select>

        {selectedTargetCodes.length > 0 && !isTranslating && (
          <button
            type="button"
            onClick={onClearTargets}
            className="text-xs text-[#94A3B8] hover:text-white px-2 py-1 underline underline-offset-4 cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      {/* Inline Translation Error */}
      {errorMessage && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-[#161E2E] border border-[#EF4444]/40 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-[#FCA5A5] leading-relaxed">{errorMessage}</p>
        </div>
      )}

      {/* Translated Output Switcher & Bilingual Controls */}
      {translatedList.length > 0 && (
        <div className="pt-3 border-t border-[#1E2636] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Active subtitle language">
            <button
              type="button"
              role="tab"
              aria-selected={activeTrackKey === 'original'}
              onClick={() => onSelectTrackKey('original')}
              className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTrackKey === 'original'
                  ? 'bg-[#1E293D] border-[#EF4444]/60 text-white'
                  : 'bg-[#111827] border-[#232D3F] text-[#94A3B8] hover:text-white'
              }`}
            >
              Original ({sourceLanguage})
            </button>

            {translatedList.map((track) => (
              <button
                key={track.languageCode}
                type="button"
                role="tab"
                aria-selected={activeTrackKey === track.languageCode}
                onClick={() => onSelectTrackKey(track.languageCode)}
                className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTrackKey === track.languageCode
                    ? 'bg-[#1E293D] border-[#EF4444]/60 text-white'
                    : 'bg-[#111827] border-[#232D3F] text-[#CBD5E1] hover:text-white'
                }`}
              >
                {track.languageLabel} ({track.languageCode})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {activeTrackKey !== 'original' && (
              <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={bilingualMode}
                  onChange={(e) => onBilingualModeChange(e.target.checked)}
                  className="rounded border-[#263147] bg-[#111827] accent-[#DC2626]"
                />
                <span>Dual-Language (Bilingual)</span>
              </label>
            )}

            {translatedList.length > 1 && (
              <button
                type="button"
                onClick={onExportAllTranslated}
                className="inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs font-semibold text-[#E2E8F0] hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                <span>Download All ({translatedList.length} .SRT)</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
