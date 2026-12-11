import {
  AlertCircle,
  ArrowDownUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Layers,
  Loader2,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  clampNoulThreshold,
  DECISION_PRESETS,
  type DecisionBatchSortBy,
  type DecisionItemEvaluation,
  type DecisionQuestionConfig,
  type DecisionQuestionType,
  MAX_DECISION_BATCH_ITEMS,
  MAX_DECISION_PDF_BYTES,
  MAX_DECISION_QUESTIONS,
  sanitizeDecisionKey,
  sortDecisionBatchResults,
} from '../lib/decisionStudio';
import { formatDocumentByteSize } from '../lib/documentAnalyzer';
import { extractErrorMessage } from '../lib/errorUtils';
import { type EnrichedVideoInfo } from '../lib/mediaExtractor';
import { type SavedVideoRecord } from '../lib/savedVideos';
import { type DocumentDecisionHandoff } from './DocumentAnalyzerSection';

interface DecisionStudioSectionProps {
  activeVideo: EnrichedVideoInfo | null;
  savedVideos: SavedVideoRecord[];
  incomingHandoff: DocumentDecisionHandoff | null;
  onConsumedHandoff?: () => void;
}

type InputMode = 'single' | 'batch';

function formatPercent(prob: number): string {
  return `${Math.round(Math.min(1, Math.max(0, prob)) * 100)}%`;
}

function readPdfFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected PDF file.'));
    reader.readAsDataURL(file);
  });
}

export function DecisionStudioSection({
  activeVideo,
  savedVideos,
  incomingHandoff,
  onConsumedHandoff,
}: DecisionStudioSectionProps) {
  const defaultPreset = DECISION_PRESETS[0];

  const [presetId, setPresetId] = useState<string>(defaultPreset.id);
  const [mode, setMode] = useState<InputMode>('single');
  const [questions, setQuestions] = useState<DecisionQuestionConfig[]>(() =>
    defaultPreset.questions.map((q) => ({ ...q }))
  );

  // Single-item inputs
  const [singleLabel, setSingleLabel] = useState('TypeScript 4K Masterclass');
  const [singleText, setSingleText] = useState(defaultPreset.sampleSingleInput);
  const [attachedPdf, setAttachedPdf] = useState<{
    fileName: string;
    sizeBytes: number;
    base64: string;
  } | null>(null);

  // Batch inputs (one item per line: "Title | Details" or plain text)
  const [batchLines, setBatchLines] = useState(() =>
    defaultPreset.sampleBatchItems.map((item) => `${item.label} | ${item.text}`).join('\n')
  );

  // Custom question builder state
  const [isRuleEditorOpen, setIsRuleEditorOpen] = useState(false);
  const [newRuleType, setNewRuleType] = useState<DecisionQuestionType>('noul');
  const [newRuleLabel, setNewRuleLabel] = useState('');
  const [newRuleInstructions, setNewRuleInstructions] = useState('');
  const [newRuleOptionsText, setNewRuleOptionsText] = useState(
    'approve: Meets quality bar\nrevise: Needs minor updates\nother: Outside scope'
  );
  const [newRuleRubricText, setNewRuleRubricText] = useState(
    'Low priority\nStandard priority\nHigh priority\nCritical priority'
  );

  // Evaluation & sorting state
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [evaluations, setEvaluations] = useState<DecisionItemEvaluation[]>([]);
  const [sortBy, setSortBy] = useState<DecisionBatchSortBy>('composite_desc');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [expandedItemIds, setExpandedItemIds] = useState<Record<string, boolean>>({});

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const evalAbortRef = useRef<AbortController | null>(null);

  // Receive handoff from Document Analyzer
  useEffect(() => {
    if (!incomingHandoff) return;
    const docPreset = DECISION_PRESETS.find((p) => p.id === 'document_review') ?? DECISION_PRESETS[0];
    setPresetId(docPreset.id);
    setQuestions(docPreset.questions.map((q) => ({ ...q })));
    setMode('single');
    setSingleLabel(incomingHandoff.label);
    setSingleText(incomingHandoff.text);
    setBatchLines(
      docPreset.sampleBatchItems.map((item) => `${item.label} | ${item.text}`).join('\n')
    );
    if (incomingHandoff.pdfBase64 && incomingHandoff.pdfFileName) {
      const approxBytes = Math.round((incomingHandoff.pdfBase64.length * 3) / 4);
      setAttachedPdf({
        fileName: incomingHandoff.pdfFileName,
        sizeBytes: approxBytes,
        base64: incomingHandoff.pdfBase64,
      });
    } else {
      setAttachedPdf(null);
    }
    setEvaluations([]);
    setErrorMessage(null);
    onConsumedHandoff?.();
  }, [incomingHandoff, onConsumedHandoff]);

  function handleSelectPreset(nextPresetId: string) {
    const preset = DECISION_PRESETS.find((p) => p.id === nextPresetId);
    if (!preset) return;
    setPresetId(preset.id);
    setQuestions(preset.questions.map((q) => ({ ...q })));
    setSingleLabel(preset.sampleBatchItems[0]?.label ?? preset.shortLabel);
    setSingleText(preset.sampleSingleInput);
    setBatchLines(preset.sampleBatchItems.map((item) => `${item.label} | ${item.text}`).join('\n'));
    setAttachedPdf(null);
    setEvaluations([]);
    setErrorMessage(null);
    setCategoryFilter('all');
  }

  function handleImportActiveVideo() {
    if (!activeVideo) return;
    const mediaPreset = DECISION_PRESETS[0];
    setPresetId(mediaPreset.id);
    setQuestions(mediaPreset.questions.map((q) => ({ ...q })));
    setMode('single');
    setAttachedPdf(null);
    setSingleLabel(activeVideo.title);
    setSingleText(
      [
        `Title: ${activeVideo.title}`,
        `Channel: ${activeVideo.channelName}`,
        activeVideo.durationSeconds
          ? `Duration: ${Math.round(activeVideo.durationSeconds / 60)} min`
          : null,
        activeVideo.chapters && activeVideo.chapters.length > 0
          ? `Chapters: ${activeVideo.chapters
              .slice(0, 8)
              .map((c) => `${c.startLabel} ${c.title}`)
              .join('; ')}`
          : null,
      ]
        .filter(Boolean)
        .join('\n')
    );
    setErrorMessage(null);
  }

  function handleImportSavedVideosToBatch() {
    if (savedVideos.length === 0) return;
    const mediaPreset = DECISION_PRESETS[0];
    setPresetId(mediaPreset.id);
    setQuestions(mediaPreset.questions.map((q) => ({ ...q })));
    setMode('batch');
    const lines = savedVideos
      .slice(0, MAX_DECISION_BATCH_ITEMS)
      .map((v) => `${v.title} | Channel: ${v.channelName} (${v.canonicalUrl})`);
    setBatchLines(lines.join('\n'));
    setErrorMessage(null);
  }

  async function handlePdfAttach(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setErrorMessage('Only PDF (.pdf) documents can be attached directly to Decisions API.');
      return;
    }
    if (file.size === 0 || file.size > MAX_DECISION_PDF_BYTES) {
      setErrorMessage('PDF attachment must be non-empty and under 10 MB.');
      return;
    }
    try {
      const base64 = await readPdfFileAsBase64(file);
      setAttachedPdf({ fileName: file.name, sizeBytes: file.size, base64 });
      setSingleLabel(file.name.replace(/\.pdf$/i, ''));
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(extractErrorMessage(err, 'Could not read attached PDF file.'));
    }
  }

  function handleAddCustomRule() {
    if (questions.length >= MAX_DECISION_QUESTIONS) {
      setErrorMessage(`Maximum of ${MAX_DECISION_QUESTIONS} decision rules reached.`);
      return;
    }
    const label = newRuleLabel.trim();
    const instructions = newRuleInstructions.trim();
    if (!label || !instructions) {
      setErrorMessage('Provide both a rule name and clear question instructions before adding.');
      return;
    }

    const baseKey = sanitizeDecisionKey(label, `rule_${questions.length + 1}`);
    const existingKeys = new Set(questions.map((q) => q.key));
    let key = baseKey;
    let suffix = 2;
    while (existingKeys.has(key)) {
      key = `${baseKey.slice(0, 58)}_${suffix}`;
      suffix += 1;
    }

    let created: DecisionQuestionConfig;
    if (newRuleType === 'noul') {
      created = {
        key,
        label,
        type: 'noul',
        instructions,
        passThreshold: 0.6,
      };
    } else if (newRuleType === 'choice') {
      const options = newRuleOptionsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, idx) => {
          const [rawOpt, ...rest] = line.split(':');
          const optLabel = rawOpt.trim();
          const id = sanitizeDecisionKey(optLabel, `opt_${idx + 1}`);
          return {
            id,
            label: optLabel || id,
            description: rest.join(':').trim(),
          };
        });
      if (options.length < 2) {
        setErrorMessage('Choice rules require at least 2 options (one per line).');
        return;
      }
      created = {
        key,
        label,
        type: 'choice',
        instructions,
        options,
      };
    } else {
      const rubricLevels = newRuleRubricText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      if (rubricLevels.length < 2 || rubricLevels.length > 10) {
        setErrorMessage('Rubric score rules require between 2 and 10 ordered levels (lowest first).');
        return;
      }
      created = {
        key,
        label,
        type: 'score',
        instructions,
        rubricLevels,
      };
    }

    setQuestions((prev) => [...prev, created]);
    setNewRuleLabel('');
    setNewRuleInstructions('');
    setErrorMessage(null);
  }

  function handleRemoveRule(key: string) {
    if (questions.length <= 1) {
      setErrorMessage('Keep at least one decision question active.');
      return;
    }
    setQuestions((prev) => prev.filter((q) => q.key !== key));
  }

  function handleThresholdChange(key: string, nextVal: number) {
    setQuestions((prev) =>
      prev.map((q) => (q.key === key ? { ...q, passThreshold: clampNoulThreshold(nextVal) } : q))
    );
  }

  async function handleRunEvaluation() {
    if (questions.length === 0) {
      setErrorMessage('Add at least one decision question to evaluate.');
      return;
    }

    const itemsPayload: Array<{
      id: string;
      label: string;
      text?: string;
      pdfBase64?: string;
    }> = [];

    if (mode === 'single') {
      const trimmedText = singleText.trim();
      if (!trimmedText && !attachedPdf) {
        setErrorMessage('Enter text to evaluate or attach a PDF document first.');
        return;
      }
      itemsPayload.push({
        id: 'single-item',
        label: singleLabel.trim() || attachedPdf?.fileName || 'Submitted Item',
        text: trimmedText || undefined,
        pdfBase64: attachedPdf?.base64 || undefined,
      });
    } else {
      const lines = batchLines
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) {
        setErrorMessage('Paste at least one item (one per line) to evaluate and sort.');
        return;
      }
      if (lines.length > MAX_DECISION_BATCH_ITEMS) {
        setErrorMessage(
          `Batch mode evaluates up to ${MAX_DECISION_BATCH_ITEMS} items at once. Trim your list and retry.`
        );
        return;
      }
      lines.forEach((line, idx) => {
        const pipeIdx = line.indexOf('|');
        const label =
          pipeIdx > 0 ? line.slice(0, pipeIdx).trim() : line.slice(0, 56).trim() || `Item ${idx + 1}`;
        const text = pipeIdx > 0 ? line.slice(pipeIdx + 1).trim() || label : line;
        itemsPayload.push({
          id: `batch-${idx + 1}`,
          label,
          text,
        });
      });
    }

    evalAbortRef.current?.abort();
    const controller = new AbortController();
    evalAbortRef.current = controller;

    setIsEvaluating(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/decisions/evaluate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          items: itemsPayload,
          questions,
        }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as {
        evaluations?: DecisionItemEvaluation[];
        error?: unknown;
      } | null;

      if (!response.ok || !Array.isArray(payload?.evaluations)) {
        setErrorMessage(
          extractErrorMessage(
            payload?.error ?? payload,
            `Decision evaluation failed (status ${response.status}). Please try again.`
          )
        );
        return;
      }

      setEvaluations(payload.evaluations);
      setCategoryFilter('all');
      const ranked = sortDecisionBatchResults(payload.evaluations, sortBy);
      if (ranked[0]) {
        setExpandedItemIds({ [ranked[0].id]: true });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMessage(extractErrorMessage(err, 'Unable to reach Decisions API endpoint.'));
    } finally {
      setIsEvaluating(false);
    }
  }

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    evaluations.forEach((ev) => {
      if (ev.primaryCategory) set.add(ev.primaryCategory);
    });
    return Array.from(set);
  }, [evaluations]);

  const sortedFilteredEvaluations = useMemo(() => {
    const filtered =
      categoryFilter === 'all'
        ? evaluations
        : evaluations.filter((ev) => ev.primaryCategory === categoryFilter);
    return sortDecisionBatchResults(filtered, sortBy);
  }, [evaluations, categoryFilter, sortBy]);

  return (
    <section
      id="decision-scorer"
      aria-labelledby="decision-scorer-heading"
      className="mt-14 pt-12 border-t border-[#1E2636] scroll-mt-24 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h2
            id="decision-scorer-heading"
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance"
          >
            Sort, Score &amp; Decide
          </h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Run calibrated yes/no policy gates, single-select category routing, and ordered rubric scoring across text, PDFs, or batch lists with zero generated output tokens.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#94A3B8] font-mono shrink-0">
          <span>Yes/No Gates</span>
          <span aria-hidden="true">·</span>
          <span>Routing</span>
          <span aria-hidden="true">·</span>
          <span>Rubric Scores</span>
        </div>
      </div>

      <div className="bg-[#111827] border border-[#232D3F] rounded-xl p-5 sm:p-6 space-y-6">
        {/* Preset Selector + Mode Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#1E2636]">
          <div
            role="group"
            aria-label="Decision rubric presets"
            className="flex flex-wrap items-center gap-1.5"
          >
            {DECISION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={presetId === preset.id}
                onClick={() => handleSelectPreset(preset.id)}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444] ${
                  presetId === preset.id
                    ? 'bg-[#1E293D] border-[#3B4B6B] text-white'
                    : 'bg-[#0B0F17] border-[#232D3F] text-[#94A3B8] hover:text-white'
                }`}
              >
                {preset.shortLabel}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Evaluation mode"
            className="inline-flex items-center gap-1 p-1 bg-[#0B0F17] border border-[#232D3F] rounded-lg self-start"
          >
            <button
              type="button"
              aria-pressed={mode === 'single'}
              onClick={() => {
                setMode('single');
                setErrorMessage(null);
              }}
              className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'single'
                  ? 'bg-[#1E293D] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Single Item
            </button>
            <button
              type="button"
              aria-pressed={mode === 'batch'}
              onClick={() => {
                setMode('batch');
                setErrorMessage(null);
              }}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'batch'
                  ? 'bg-[#1E293D] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Batch Sort &amp; Rank</span>
            </button>
          </div>
        </div>

        {/* Active Decision Rules Strip + Toggle Editor */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
              <span className="font-semibold text-[#E2E8F0]">Active Evaluation Criteria</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{questions.length} rules</span>
            </div>

            <button
              type="button"
              aria-expanded={isRuleEditorOpen}
              onClick={() => setIsRuleEditorOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#CBD5E1] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              <span>{isRuleEditorOpen ? 'Hide Rule Builder' : 'Customize Rules & Rubric'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {questions.map((q, idx) => (
              <div
                key={q.key}
                className="bg-[#0B0F17] border border-[#1E2636] rounded-lg p-3.5 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-mono text-[#64748B] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <span className="font-semibold text-white">{q.label}</span>
                    <span aria-hidden="true" className="text-[#475569]">·</span>
                    <span className="font-mono text-[#94A3B8]">
                      {q.type === 'noul'
                        ? `Yes/No >= ${formatPercent(q.passThreshold ?? 0.6)}`
                        : q.type === 'choice'
                          ? `Choice (${q.options?.length ?? 0})`
                          : `Rubric (0-${(q.rubricLevels?.length ?? 2) - 1})`}
                    </span>
                  </div>
                  <p className="text-xs text-[#94A3B8] leading-relaxed line-clamp-2">
                    {q.instructions}
                  </p>
                </div>

                {isRuleEditorOpen && (
                  <button
                    type="button"
                    onClick={() => handleRemoveRule(q.key)}
                    aria-label={`Remove rule ${q.label}`}
                    className="p-1.5 text-[#94A3B8] hover:text-[#EF4444] rounded-md transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Expandable Custom Rule Builder */}
          {isRuleEditorOpen && (
            <div className="bg-[#0B0F17] border border-[#263147] rounded-lg p-4 space-y-4">
              {/* Threshold sliders for existing noul gates */}
              {questions.some((q) => q.type === 'noul') && (
                <div className="space-y-2 pb-3 border-b border-[#1E2636]">
                  <p className="text-xs font-semibold text-[#E2E8F0]">Yes/No Gate Pass Thresholds</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {questions
                      .filter((q) => q.type === 'noul')
                      .map((q) => (
                        <label
                          key={q.key}
                          className="flex items-center justify-between gap-3 text-xs text-[#CBD5E1]"
                        >
                          <span className="truncate">{q.label}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="range"
                              min={0.1}
                              max={0.9}
                              step={0.05}
                              value={q.passThreshold ?? 0.6}
                              onChange={(e) =>
                                handleThresholdChange(q.key, Number(e.target.value))
                              }
                              className="w-24 accent-[#EF4444]"
                            />
                            <span className="font-mono tabular-nums text-white w-9 text-right">
                              {formatPercent(q.passThreshold ?? 0.6)}
                            </span>
                          </div>
                        </label>
                      ))}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <p className="text-xs font-semibold text-[#E2E8F0]">Add Custom Decision Question</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="custom-rule-type" className="block text-xs text-[#94A3B8] mb-1">
                      Question Type
                    </label>
                    <select
                      id="custom-rule-type"
                      value={newRuleType}
                      onChange={(e) => setNewRuleType(e.target.value as DecisionQuestionType)}
                      className="w-full min-h-[40px] px-3 py-2 bg-[#111827] border border-[#263147] rounded-lg text-xs text-white focus:outline-none focus:border-[#EF4444]"
                    >
                      <option value="noul">Yes / No Gate (noul)</option>
                      <option value="choice">Category Choice (choice)</option>
                      <option value="score">Ordered Rubric (score)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="custom-rule-label" className="block text-xs text-[#94A3B8] mb-1">
                      Rule Name
                    </label>
                    <input
                      id="custom-rule-label"
                      type="text"
                      value={newRuleLabel}
                      onChange={(e) => setNewRuleLabel(e.target.value)}
                      placeholder="e.g., Needs Legal Sign-Off"
                      className="w-full min-h-[40px] px-3 py-2 bg-[#111827] border border-[#263147] rounded-lg text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="custom-rule-instructions" className="block text-xs text-[#94A3B8] mb-1">
                    Evaluation Instructions (model sees this exact prompt)
                  </label>
                  <input
                    id="custom-rule-instructions"
                    type="text"
                    value={newRuleInstructions}
                    onChange={(e) => setNewRuleInstructions(e.target.value)}
                    placeholder="e.g., Does this submission require legal review before distribution?"
                    className="w-full min-h-[40px] px-3 py-2 bg-[#111827] border border-[#263147] rounded-lg text-xs text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444]"
                  />
                </div>

                {newRuleType === 'choice' && (
                  <div>
                    <label htmlFor="custom-rule-options" className="block text-xs text-[#94A3B8] mb-1">
                      Options (one per line as &quot;Label: Description&quot;)
                    </label>
                    <textarea
                      id="custom-rule-options"
                      rows={3}
                      value={newRuleOptionsText}
                      onChange={(e) => setNewRuleOptionsText(e.target.value)}
                      className="w-full px-3 py-2 bg-[#111827] border border-[#263147] rounded-lg font-mono text-xs text-white focus:outline-none focus:border-[#EF4444]"
                    />
                  </div>
                )}

                {newRuleType === 'score' && (
                  <div>
                    <label htmlFor="custom-rule-rubric" className="block text-xs text-[#94A3B8] mb-1">
                      Ordered Rubric Levels (lowest first, one per line, 2-10 levels)
                    </label>
                    <textarea
                      id="custom-rule-rubric"
                      rows={4}
                      value={newRuleRubricText}
                      onChange={(e) => setNewRuleRubricText(e.target.value)}
                      className="w-full px-3 py-2 bg-[#111827] border border-[#263147] rounded-lg font-mono text-xs text-white focus:outline-none focus:border-[#EF4444]"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleAddCustomRule}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-semibold text-white bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                  <span>Add Rule to Evaluation</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Input Editor (Single Item or Batch List) */}
        <div className="space-y-3 pt-2 border-t border-[#1E2636]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={mode === 'single' ? 'decision-single-input' : 'decision-batch-input'}
              className="text-sm font-medium text-[#CBD5E1]"
            >
              {mode === 'single'
                ? 'Content or PDF to Evaluate'
                : `Batch Items to Score & Sort (1 per line as "Title | Details", max ${MAX_DECISION_BATCH_ITEMS})`}
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {activeVideo && mode === 'single' && (
                <button
                  type="button"
                  onClick={handleImportActiveVideo}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs font-medium text-[#E2E8F0] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-md transition-colors cursor-pointer"
                >
                  <span>Import Active Video</span>
                </button>
              )}

              {savedVideos.length > 0 && (
                <button
                  type="button"
                  onClick={handleImportSavedVideosToBatch}
                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs font-medium text-[#E2E8F0] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-md transition-colors cursor-pointer"
                >
                  <span>Import Saved History ({Math.min(savedVideos.length, MAX_DECISION_BATCH_ITEMS)})</span>
                </button>
              )}

              {mode === 'single' && (
                <>
                  <input
                    ref={pdfInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(e) => void handlePdfAttach(e)}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    onClick={() => pdfInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs font-medium text-[#E2E8F0] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-md transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                    <span>{attachedPdf ? 'Replace PDF' : 'Attach PDF'}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {mode === 'single' ? (
            <div className="space-y-3">
              {attachedPdf && (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#0B0F17] border border-[#263147] rounded-lg">
                  <div className="flex items-center gap-2 min-w-0 text-xs">
                    <FileText className="w-4 h-4 text-[#EF4444] shrink-0" aria-hidden="true" />
                    <span className="font-medium text-white truncate">{attachedPdf.fileName}</span>
                    <span aria-hidden="true" className="text-[#475569]">·</span>
                    <span className="font-mono text-[#94A3B8] tabular-nums shrink-0">
                      {formatDocumentByteSize(attachedPdf.sizeBytes)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachedPdf(null)}
                    aria-label="Remove attached PDF"
                    className="text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )}

              <textarea
                id="decision-single-input"
                rows={4}
                value={singleText}
                onChange={(e) => setSingleText(e.target.value)}
                placeholder="Paste video metadata, transcript excerpt, document brief, or ticket description to evaluate..."
                className="w-full px-3.5 py-3 bg-[#0B0F17] border border-[#263147] rounded-lg text-sm text-white placeholder:text-[#64748B] leading-relaxed focus:outline-none focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444]"
              />
            </div>
          ) : (
            <textarea
              id="decision-batch-input"
              rows={5}
              value={batchLines}
              onChange={(e) => setBatchLines(e.target.value)}
              placeholder={'Item Title | Brief description or metadata\nSecond Item | Details to score and route'}
              className="w-full px-3.5 py-3 bg-[#0B0F17] border border-[#263147] rounded-lg font-mono text-xs sm:text-sm text-white placeholder:text-[#64748B] leading-relaxed focus:outline-none focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444]"
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[#94A3B8]">
              Evaluated with calibrated probabilities via <span className="font-mono text-[#E2E8F0]">gemini-decision-1</span>
            </p>

            <button
              type="button"
              onClick={() => void handleRunEvaluation()}
              disabled={isEvaluating}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-[#DC2626] hover:bg-[#EF4444] disabled:bg-[#7F1D1D] disabled:text-[#FCA5A5] text-white text-sm font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              {isEvaluating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>{mode === 'batch' ? 'Scoring & Sorting...' : 'Evaluating...'}</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" aria-hidden="true" />
                  <span>{mode === 'batch' ? 'Evaluate & Sort Batch' : 'Run Calibrated Evaluation'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {errorMessage && (
          <div
            role="alert"
            className="bg-[#0B0F17] border border-[#7F1D1D] rounded-lg p-4 flex items-start gap-3"
          >
            <AlertCircle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">Evaluation error</p>
              <p className="text-sm text-[#CBD5E1] leading-relaxed">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Evaluation Results */}
        {!isEvaluating && evaluations.length > 0 && (
          <div className="space-y-5 pt-4 border-t border-[#1E2636]">
            {/* Sort & Filter Controls (for batch or multi-item results) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8] font-mono tabular-nums">
                <span className="text-white font-semibold font-sans text-sm">
                  {evaluations.length === 1 ? 'Calibrated Decision Report' : 'Ranked Evaluation Queue'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{sortedFilteredEvaluations.length} evaluated</span>
                <span aria-hidden="true">·</span>
                <span>{evaluations[0]?.totalOutputTokens ?? 0} output tokens</span>
              </div>

              {evaluations.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  {availableCategories.length > 1 && (
                    <select
                      aria-label="Filter by category"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="min-h-[36px] px-3 py-1.5 bg-[#0B0F17] border border-[#263147] rounded-lg text-xs text-[#E2E8F0] focus:outline-none focus:border-[#EF4444]"
                    >
                      <option value="all">All Categories</option>
                      {availableCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="inline-flex items-center gap-1.5">
                    <ArrowDownUp className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                    <select
                      aria-label="Sort evaluated items"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as DecisionBatchSortBy)}
                      className="min-h-[36px] px-3 py-1.5 bg-[#0B0F17] border border-[#263147] rounded-lg text-xs text-[#E2E8F0] focus:outline-none focus:border-[#EF4444]"
                    >
                      <option value="composite_desc">Highest Score First</option>
                      <option value="composite_asc">Lowest Score First</option>
                      <option value="confidence_desc">Highest Confidence</option>
                      <option value="gates_desc">Most Gates Passed</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Result Rows / Cards */}
            <div className="space-y-4">
              {sortedFilteredEvaluations.map((ev, rankIdx) => {
                const isExpanded = evaluations.length === 1 || Boolean(expandedItemIds[ev.id]);
                return (
                  <div
                    key={ev.id}
                    className="bg-[#0B0F17] border border-[#1E2636] rounded-lg overflow-hidden"
                  >
                    {/* Summary Row */}
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="font-mono text-xs font-semibold text-[#64748B] tabular-nums pt-0.5 shrink-0">
                          {String(rankIdx + 1).padStart(2, '0')}.
                        </span>
                        <div className="min-w-0 space-y-1">
                          <h4 className="text-sm sm:text-base font-semibold text-white truncate">
                            {ev.label}
                          </h4>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8] font-mono tabular-nums">
                            {ev.primaryCategory && (
                              <>
                                <span className="text-[#E2E8F0] font-sans font-medium">
                                  {ev.primaryCategory}
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            {ev.gatesTotal > 0 && (
                              <>
                                <span>
                                  Gates {ev.gatesPassed}/{ev.gatesTotal}
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span>Avg confidence {formatPercent(ev.averageConfidence)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="text-right">
                          <div className="font-mono text-lg font-bold text-white tabular-nums">
                            {ev.compositeScore}
                            <span className="text-xs font-normal text-[#64748B]">/100</span>
                          </div>
                          <div className="text-[11px] text-[#94A3B8]">Composite Rank</div>
                        </div>

                        {evaluations.length > 1 && (
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} breakdown for ${ev.label}`}
                            onClick={() =>
                              setExpandedItemIds((prev) => ({ ...prev, [ev.id]: !prev[ev.id] }))
                            }
                            className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-md cursor-pointer"
                          >
                            <span>Details</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Calibrated Breakdown */}
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-3 border-t border-[#1E2636] grid grid-cols-1 md:grid-cols-2 gap-4">
                        {ev.answers.map((ans) => {
                          if (ans.type === 'noul') {
                            return (
                              <div key={ans.key} className="space-y-2">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-white">{ans.label}</span>
                                  <span
                                    className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums ${
                                      ans.passed ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                                    }`}
                                  >
                                    {ans.passed ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                    )}
                                    <span>
                                      {ans.passed ? 'Yes' : 'No'} · P(yes) {formatPercent(ans.probability)}
                                    </span>
                                  </span>
                                </div>
                                <div className="relative h-2 bg-[#161E2E] rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      ans.passed ? 'bg-[#22C55E]' : 'bg-[#F59E0B]'
                                    }`}
                                    style={{ width: `${Math.round(ans.probability * 100)}%` }}
                                  />
                                </div>
                                <div className="flex items-center justify-between text-[11px] font-mono text-[#94A3B8] tabular-nums">
                                  <span>Threshold {formatPercent(ans.passThreshold)}</span>
                                  <span>Confidence {formatPercent(ans.confidence)}</span>
                                </div>
                              </div>
                            );
                          }

                          if (ans.type === 'choice') {
                            return (
                              <div key={ans.key} className="space-y-2">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-white">{ans.label}</span>
                                  <span className="font-mono text-[#E2E8F0] tabular-nums">
                                    {ans.choiceLabel} · {formatPercent(ans.confidence)}
                                  </span>
                                </div>
                                <div className="space-y-1.5">
                                  {ans.probabilities.slice(0, 4).map((opt) => (
                                    <div key={opt.id} className="space-y-0.5">
                                      <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                                        <span
                                          className={
                                            opt.id === ans.choice ? 'text-white font-medium' : ''
                                          }
                                        >
                                          {opt.label}
                                        </span>
                                        <span className="font-mono tabular-nums">
                                          {formatPercent(opt.probability)}
                                        </span>
                                      </div>
                                      <div className="h-1.5 bg-[#161E2E] rounded-full overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${
                                            opt.id === ans.choice ? 'bg-[#EF4444]' : 'bg-[#334155]'
                                          }`}
                                          style={{ width: `${Math.round(opt.probability * 100)}%` }}
                                        />
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div key={ans.key} className="space-y-2">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-white">{ans.label}</span>
                                <span className="font-mono text-[#E2E8F0] tabular-nums">
                                  {ans.score.toFixed(2)} / {ans.maxScore} · {formatPercent(ans.normalized)}
                                </span>
                              </div>
                              <p className="text-xs text-[#CBD5E1] leading-snug">
                                Top level: <span className="text-white font-medium">{ans.topLevelLabel}</span>
                              </p>
                              <div className="grid grid-cols-[repeat(auto-fit,minmax(56px,1fr))] gap-1.5 pt-0.5">
                                {ans.levels.map((lvl) => (
                                  <div key={lvl.index} className="space-y-1">
                                    <div className="h-1.5 bg-[#161E2E] rounded-full overflow-hidden">
                                      <div
                                        className={`h-full rounded-full ${
                                          lvl.index === ans.topLevelIndex
                                            ? 'bg-[#EF4444]'
                                            : 'bg-[#475569]'
                                        }`}
                                        style={{ width: `${Math.round(lvl.probability * 100)}%` }}
                                      />
                                    </div>
                                    <div className="flex items-center justify-between text-[10px] font-mono text-[#94A3B8] tabular-nums">
                                      <span>L{lvl.index}</span>
                                      <span>{formatPercent(lvl.probability)}</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                              <div className="text-[11px] font-mono text-[#94A3B8] tabular-nums text-right">
                                Confidence {formatPercent(ans.confidence)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
