import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageSquare,
  Presentation,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, type FormEvent, useRef, useState } from 'react';
import {
  buildDocumentSummaryForDecisions,
  createSampleBriefPdfBytes,
  DOCUMENT_ACCEPT_ATTRIBUTE,
  type DocumentAnalysisResult,
  type DocumentQaTurn,
  formatDocumentByteSize,
  MAX_DOCUMENT_BYTES,
  resolveDocumentSpec,
  type SupportedDocumentSpec,
} from '../lib/documentAnalyzer';
import { extractErrorMessage } from '../lib/errorUtils';

export interface DocumentDecisionHandoff {
  label: string;
  text: string;
  pdfBase64?: string | null;
  pdfFileName?: string | null;
}

interface DocumentAnalyzerSectionProps {
  onInspectUrlInDownloader?: (url: string) => void;
  onSendToDecisionStudio?: (payload: DocumentDecisionHandoff) => void;
}

interface AttachedDocumentState {
  fileName: string;
  spec: SupportedDocumentSpec;
  sizeBytes: number;
  dataBase64: string;
}

type ResultTab = 'overview' | 'structured' | 'qa';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file from disk.'));
    reader.readAsDataURL(file);
  });
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function getFileTypeIcon(shortLabel: SupportedDocumentSpec['shortLabel']) {
  if (shortLabel === 'XLSX') return FileSpreadsheet;
  if (shortLabel === 'PPTX') return Presentation;
  return FileText;
}

export function DocumentAnalyzerSection({
  onInspectUrlInDownloader,
  onSendToDecisionStudio,
}: DocumentAnalyzerSectionProps) {
  const [attachedFile, setAttachedFile] = useState<AttachedDocumentState | null>(null);
  const [focusPrompt, setFocusPrompt] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<DocumentAnalysisResult | null>(null);
  const [activeTab, setActiveTab] = useState<ResultTab>('overview');
  const [copiedSummary, setCopiedSummary] = useState(false);

  const [questionInput, setQuestionInput] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [qaTurns, setQaTurns] = useState<DocumentQaTurn[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const askAbortRef = useRef<AbortController | null>(null);

  async function attachSelectedFile(file: File) {
    const spec = resolveDocumentSpec(file.name, file.type);
    if (!spec) {
      setErrorMessage(
        'Unsupported file type. Upload a PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) document.'
      );
      return;
    }
    if (file.size === 0) {
      setErrorMessage('The selected file is empty. Choose a non-empty document.');
      return;
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      setErrorMessage('File exceeds the 20 MB maximum size limit.');
      return;
    }

    try {
      const dataBase64 = await readFileAsBase64(file);
      analyzeAbortRef.current?.abort();
      askAbortRef.current?.abort();
      setAttachedFile({
        fileName: file.name,
        spec,
        sizeBytes: file.size,
        dataBase64,
      });
      setErrorMessage(null);
      setAnalysis(null);
      setQaTurns([]);
      setQaError(null);
      setActiveTab('overview');
    } catch (err) {
      setErrorMessage(extractErrorMessage(err, 'Unable to read the selected file.'));
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void attachSelectedFile(file);
    }
    e.target.value = '';
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void attachSelectedFile(file);
    }
  }

  function handleLoadSamplePdf() {
    const bytes = createSampleBriefPdfBytes();
    const spec = resolveDocumentSpec('clipvault-q4-media-brief.pdf', 'application/pdf')!;
    analyzeAbortRef.current?.abort();
    askAbortRef.current?.abort();
    setAttachedFile({
      fileName: 'clipvault-q4-media-brief.pdf',
      spec,
      sizeBytes: bytes.byteLength,
      dataBase64: uint8ArrayToBase64(bytes),
    });
    setErrorMessage(null);
    setAnalysis(null);
    setQaTurns([]);
    setQaError(null);
    setActiveTab('overview');
  }

  function handleClearFile() {
    analyzeAbortRef.current?.abort();
    askAbortRef.current?.abort();
    setAttachedFile(null);
    setAnalysis(null);
    setErrorMessage(null);
    setQaTurns([]);
    setQaError(null);
    setFocusPrompt('');
    setQuestionInput('');
  }

  async function handleAnalyzeDocument() {
    if (!attachedFile) {
      setErrorMessage('Upload a PDF, Word, Excel, or PowerPoint file first.');
      return;
    }

    analyzeAbortRef.current?.abort();
    const controller = new AbortController();
    analyzeAbortRef.current = controller;

    setIsAnalyzing(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/documents/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          fileName: attachedFile.fileName,
          mimeType: attachedFile.spec.mimeType,
          dataBase64: attachedFile.dataBase64,
          focusPrompt: focusPrompt.trim() || undefined,
        }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as {
        analysis?: DocumentAnalysisResult;
        error?: unknown;
      } | null;

      if (!response.ok || !payload?.analysis) {
        setErrorMessage(
          extractErrorMessage(
            payload?.error ?? payload,
            `Document analysis failed (status ${response.status}). Please try again.`
          )
        );
        return;
      }

      setAnalysis(payload.analysis);
      setActiveTab('overview');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMessage(extractErrorMessage(err, 'Unable to reach document analysis service.'));
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function submitDocumentQuestion(rawQuestion: string) {
    const trimmed = rawQuestion.trim();
    if (!attachedFile) {
      setQaError('Upload a document first to ask questions grounded in its contents.');
      return;
    }
    if (!trimmed) {
      setQaError('Enter a question about the uploaded file.');
      return;
    }

    askAbortRef.current?.abort();
    const controller = new AbortController();
    askAbortRef.current = controller;

    setIsAsking(true);
    setQaError(null);
    setActiveTab('qa');

    try {
      const response = await fetch('/api/documents/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          fileName: attachedFile.fileName,
          mimeType: attachedFile.spec.mimeType,
          dataBase64: attachedFile.dataBase64,
          question: trimmed,
          history: qaTurns.slice(-5).map((t) => ({ question: t.question, answer: t.answer })),
        }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as {
        answer?: string;
        citations?: string[];
        error?: unknown;
      } | null;

      if (!response.ok || !payload?.answer) {
        setQaError(
          extractErrorMessage(
            payload?.error ?? payload,
            `Could not answer your question (status ${response.status}).`
          )
        );
        return;
      }

      setQaTurns((prev) => [
        ...prev,
        {
          id: `qa-${Date.now()}-${prev.length + 1}`,
          question: trimmed,
          answer: payload.answer!,
          citations: Array.isArray(payload.citations) ? payload.citations : [],
          createdAtMs: Date.now(),
        },
      ]);
      setQuestionInput('');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setQaError(extractErrorMessage(err, 'Unable to reach document Q&A endpoint.'));
    } finally {
      setIsAsking(false);
    }
  }

  function handleQaSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submitDocumentQuestion(questionInput);
  }

  async function handleCopySummary() {
    if (!analysis || !attachedFile) return;
    const text = buildDocumentSummaryForDecisions(attachedFile.fileName, analysis);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Clipboard blocked silently
    }
  }

  function handleSendToDecisions() {
    if (!attachedFile || !onSendToDecisionStudio) return;
    const isPdf = attachedFile.spec.mimeType === 'application/pdf';
    const summaryText = analysis
      ? buildDocumentSummaryForDecisions(attachedFile.fileName, analysis)
      : `Uploaded ${attachedFile.spec.displayName}: ${attachedFile.fileName}`;

    onSendToDecisionStudio({
      label: analysis?.title || attachedFile.fileName,
      text: summaryText,
      pdfBase64: isPdf ? attachedFile.dataBase64 : null,
      pdfFileName: isPdf ? attachedFile.fileName : null,
    });
  }

  const FileIcon = attachedFile ? getFileTypeIcon(attachedFile.spec.shortLabel) : FileText;

  return (
    <section
      id="doc-analyzer"
      aria-labelledby="doc-analyzer-heading"
      className="mt-14 pt-12 border-t border-[#1E2636] scroll-mt-24 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h2
            id="doc-analyzer-heading"
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance"
          >
            Analyze Documents &amp; Files
          </h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Upload PDF, Word, Excel, or PowerPoint files to summarize key takeaways, extract structured fields and tables, and ask grounded questions.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#94A3B8] font-mono shrink-0">
          <span>.pdf</span>
          <span aria-hidden="true">·</span>
          <span>.docx</span>
          <span aria-hidden="true">·</span>
          <span>.xlsx</span>
          <span aria-hidden="true">·</span>
          <span>.pptx</span>
          <span aria-hidden="true">·</span>
          <span>Max 20 MB</span>
        </div>
      </div>

      <div className="bg-[#111827] border border-[#232D3F] rounded-xl p-5 sm:p-6 space-y-6">
        {/* Upload Zone or Attached File Bar */}
        <input
          ref={fileInputRef}
          id="document-analyzer-file-input"
          type="file"
          accept={DOCUMENT_ACCEPT_ATTRIBUTE}
          tabIndex={-1}
          aria-hidden="true"
          onChange={handleFileChange}
          className="sr-only"
        />

        {!attachedFile ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`rounded-lg border border-dashed p-6 sm:p-8 transition-colors duration-150 ${
              isDragging
                ? 'border-[#EF4444] bg-[#161E2E]'
                : 'border-[#2D3B55] bg-[#0B0F17]'
            }`}
          >
            <div className="flex flex-col items-center text-center gap-4 max-w-lg mx-auto">
              <div className="w-11 h-11 rounded-lg bg-[#161E2E] border border-[#263147] flex items-center justify-center text-[#EF4444]">
                <Upload className="w-5 h-5" aria-hidden="true" />
              </div>

              <div className="space-y-1">
                <p className="text-sm sm:text-base font-semibold text-white">
                  Drop a document here or browse from your device
                </p>
                <p className="text-xs sm:text-sm text-[#94A3B8]">
                  Supports PDF reports, Word briefs, Excel workbooks, and PowerPoint decks up to 20 MB.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-[#DC2626] hover:bg-[#EF4444] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>Choose Document</span>
                </button>

                <button
                  type="button"
                  onClick={handleLoadSamplePdf}
                  className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[40px] px-4 py-2 text-sm font-medium text-[#E2E8F0] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <FileText className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                  <span>Load Sample PDF Brief</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#1E2636]">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-[#0B0F17] border border-[#263147] flex items-center justify-center text-[#EF4444] shrink-0">
                  <FileIcon className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm sm:text-base font-semibold text-white truncate">
                    {attachedFile.fileName}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8] font-mono tabular-nums">
                    <span className="text-[#E2E8F0]">{attachedFile.spec.shortLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{attachedFile.spec.displayName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDocumentByteSize(attachedFile.sizeBytes)}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3.5 py-2 text-xs font-medium text-[#E2E8F0] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <Upload className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                  <span>Replace File</span>
                </button>

                <button
                  type="button"
                  onClick={handleClearFile}
                  aria-label="Remove attached document"
                  className="inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            </div>

            {/* Optional Focus Prompt + Primary Analyze Action */}
            <div className="flex flex-col md:flex-row gap-3">
              <div className="flex-1 min-w-0">
                <label htmlFor="document-focus-input" className="sr-only">
                  Optional analysis focus
                </label>
                <input
                  id="document-focus-input"
                  type="text"
                  value={focusPrompt}
                  onChange={(e) => setFocusPrompt(e.target.value)}
                  placeholder="Optional focus (e.g., extract deadlines, budget figures, or compliance risks)"
                  className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#0B0F17] border border-[#263147] rounded-lg text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444]"
                />
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleAnalyzeDocument()}
                  disabled={isAnalyzing}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-[#DC2626] hover:bg-[#EF4444] disabled:bg-[#7F1D1D] disabled:text-[#FCA5A5] text-white text-sm font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Analyzing Document...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>{analysis ? 'Re-Analyze Document' : 'Analyze Document'}</span>
                    </>
                  )}
                </button>

                {onSendToDecisionStudio && (
                  <button
                    type="button"
                    onClick={handleSendToDecisions}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] text-xs sm:text-sm font-semibold text-[#E2E8F0] hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    <span>Send to Sort &amp; Decide</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="bg-[#0B0F17] border border-[#7F1D1D] rounded-lg p-4 flex items-start gap-3"
          >
            <AlertCircle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-white">Document analysis error</p>
              <p className="text-sm text-[#CBD5E1] leading-relaxed">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Loading Skeleton */}
        {isAnalyzing && (
          <div className="space-y-4 pt-2 border-t border-[#1E2636]" aria-live="polite">
            <div className="h-5 w-48 bg-[#1E293D] rounded animate-pulse" />
            <div className="space-y-2">
              <div className="h-4 w-full bg-[#161E2E] rounded animate-pulse" />
              <div className="h-4 w-5/6 bg-[#161E2E] rounded animate-pulse" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="h-20 bg-[#0B0F17] border border-[#1E2636] rounded-lg animate-pulse" />
              <div className="h-20 bg-[#0B0F17] border border-[#1E2636] rounded-lg animate-pulse" />
              <div className="h-20 bg-[#0B0F17] border border-[#1E2636] rounded-lg animate-pulse" />
            </div>
          </div>
        )}

        {/* Analysis Results + Grounded Q&A */}
        {!isAnalyzing && analysis && (
          <div className="space-y-6 pt-4 border-t border-[#1E2636]">
            {/* Result Header + Segmented View Switcher */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                  <span className="text-[#F87171] font-medium">{analysis.documentType}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {analysis.keyPoints.length} key points
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {analysis.structuredFields.length} fields
                  </span>
                  {analysis.actionItems.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {analysis.actionItems.length} action items
                      </span>
                    </>
                  )}
                </div>
                <h3 className="font-display text-lg sm:text-xl font-bold text-white leading-snug line-clamp-2">
                  {analysis.title}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <div
                  role="tablist"
                  aria-label="Document analysis sections"
                  className="inline-flex items-center gap-1 p-1 bg-[#0B0F17] border border-[#232D3F] rounded-lg"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'overview'}
                    onClick={() => setActiveTab('overview')}
                    className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'overview'
                        ? 'bg-[#1E293D] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    Summary &amp; Points
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'structured'}
                    onClick={() => setActiveTab('structured')}
                    className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'structured'
                        ? 'bg-[#1E293D] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    Structured Data
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'qa'}
                    onClick={() => setActiveTab('qa')}
                    className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'qa'
                        ? 'bg-[#1E293D] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ask File{qaTurns.length > 0 ? ` (${qaTurns.length})` : ''}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedSummary ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
                      <span>Copy Summary</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Executive Summary */}
                <div className="bg-[#0B0F17] border border-[#1E2636] rounded-lg p-4 sm:p-5 space-y-2">
                  <h4 className="text-xs font-semibold text-[#94A3B8]">Executive Summary</h4>
                  <p className="text-sm sm:text-[15px] text-[#E2E8F0] leading-relaxed">
                    {analysis.executiveSummary}
                  </p>
                </div>

                {/* Key Takeaways */}
                {analysis.keyPoints.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-sm font-semibold text-white">Key Takeaways</h4>
                    <ol className="divide-y divide-[#1E2636] border-t border-b border-[#1E2636]">
                      {analysis.keyPoints.map((point, index) => (
                        <li
                          key={`${point.heading}-${index}`}
                          className="py-3.5 flex flex-col sm:flex-row sm:items-baseline gap-1.5 sm:gap-4"
                        >
                          <span className="font-mono text-xs text-[#64748B] tabular-nums shrink-0 w-7">
                            {String(index + 1).padStart(2, '0')}.
                          </span>
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <span className="text-sm font-semibold text-white">
                                {point.heading}
                              </span>
                              {point.reference && (
                                <span className="font-mono text-xs text-[#94A3B8]">
                                  {point.reference}
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-[#CBD5E1] leading-relaxed">
                              {point.detail}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {/* Action Items */}
                {analysis.actionItems.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-sm font-semibold text-white">Action Items &amp; Deadlines</h4>
                    <ul className="divide-y divide-[#1E2636] border-t border-b border-[#1E2636]">
                      {analysis.actionItems.map((item, index) => (
                        <li
                          key={`${item.task}-${index}`}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <span className="text-sm text-[#E2E8F0] leading-relaxed">{item.task}</span>
                          <div className="flex items-center gap-2 text-xs font-mono shrink-0">
                            {item.owner && <span className="text-[#94A3B8]">{item.owner}</span>}
                            {item.owner && <span aria-hidden="true" className="text-[#475569]">·</span>}
                            <span
                              className={
                                item.priority === 'high'
                                  ? 'text-[#EF4444] font-semibold'
                                  : item.priority === 'medium'
                                    ? 'text-[#F59E0B] font-semibold'
                                    : 'text-[#94A3B8]'
                              }
                            >
                              {item.priority === 'high'
                                ? 'High priority'
                                : item.priority === 'medium'
                                  ? 'Medium priority'
                                  : 'Low priority'}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Detected Links */}
                {analysis.detectedUrls.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="text-sm font-semibold text-white">Detected Links in File</h4>
                    <div className="divide-y divide-[#1E2636] border-t border-b border-[#1E2636]">
                      {analysis.detectedUrls.map((detectedUrl) => (
                        <div
                          key={detectedUrl}
                          className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <a
                            href={detectedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-mono text-xs text-[#94A3B8] hover:text-white truncate max-w-full"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{detectedUrl}</span>
                          </a>
                          {onInspectUrlInDownloader && (
                            <button
                              type="button"
                              onClick={() => onInspectUrlInDownloader(detectedUrl)}
                              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 text-xs font-semibold text-[#E2E8F0] bg-[#161E2E] hover:bg-[#1E293D] border border-[#263147] rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                            >
                              <span>Inspect in ClipVault</span>
                              <ArrowRight className="w-3 h-3 text-[#EF4444]" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'structured' && (
              <div className="space-y-6">
                {/* Key-Value Structured Fields */}
                {analysis.structuredFields.length > 0 ? (
                  <div className="space-y-3">
                    <h4 className="text-sm font-semibold text-white">Extracted Structured Fields</h4>
                    <div className="overflow-x-auto border border-[#1E2636] rounded-lg">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="bg-[#0B0F17] border-b border-[#1E2636] text-xs text-[#94A3B8]">
                            <th className="py-2.5 px-4 font-semibold">Field</th>
                            <th className="py-2.5 px-4 font-semibold">Extracted Value</th>
                            <th className="py-2.5 px-4 font-semibold">Category</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E2636]">
                          {analysis.structuredFields.map((field, idx) => (
                            <tr key={`${field.label}-${idx}`} className="hover:bg-[#161E2E]/50">
                              <td className="py-2.5 px-4 font-medium text-[#CBD5E1]">
                                {field.label}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-xs sm:text-sm text-white tabular-nums">
                                {field.value}
                              </td>
                              <td className="py-2.5 px-4 text-xs text-[#94A3B8]">
                                {field.category}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-[#94A3B8]">
                    No discrete key-value metadata fields were detected in this file.
                  </p>
                )}

                {/* Extracted Tables */}
                {analysis.tables.length > 0 && (
                  <div className="space-y-5">
                    {analysis.tables.map((tbl, tIdx) => (
                      <div key={`${tbl.title}-${tIdx}`} className="space-y-2.5">
                        <h4 className="text-sm font-semibold text-white">{tbl.title}</h4>
                        <div className="overflow-x-auto border border-[#1E2636] rounded-lg">
                          <table className="w-full text-left border-collapse text-xs sm:text-sm">
                            <thead>
                              <tr className="bg-[#0B0F17] border-b border-[#1E2636] text-[#94A3B8]">
                                {tbl.columns.map((col, cIdx) => (
                                  <th key={`${col}-${cIdx}`} className="py-2.5 px-3.5 font-semibold whitespace-nowrap">
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1E2636]">
                              {tbl.rows.map((row, rIdx) => (
                                <tr key={rIdx} className="hover:bg-[#161E2E]/50">
                                  {row.map((cell, cellIdx) => (
                                    <td
                                      key={cellIdx}
                                      className="py-2.5 px-3.5 text-[#E2E8F0] font-mono tabular-nums"
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'qa' && (
              <div className="space-y-4">
                {analysis.suggestedQuestions.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-[#94A3B8]">Suggested questions</p>
                    <div className="flex flex-wrap gap-2">
                      {analysis.suggestedQuestions.map((sq) => (
                        <button
                          key={sq}
                          type="button"
                          disabled={isAsking}
                          onClick={() => void submitDocumentQuestion(sq)}
                          className="text-left text-xs text-[#E2E8F0] bg-[#0B0F17] hover:bg-[#161E2E] border border-[#263147] rounded-lg px-3 py-2 transition-colors duration-150 cursor-pointer disabled:opacity-50"
                        >
                          {sq}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Q&A Conversation List */}
                {qaTurns.length > 0 && (
                  <div className="space-y-3">
                    {qaTurns.map((turn) => (
                      <div
                        key={turn.id}
                        className="bg-[#0B0F17] border border-[#1E2636] rounded-lg p-4 space-y-2.5"
                      >
                        <p className="text-xs sm:text-sm font-semibold text-white">
                          Q: {turn.question}
                        </p>
                        <p className="text-sm text-[#CBD5E1] leading-relaxed whitespace-pre-line">
                          {turn.answer}
                        </p>
                        {turn.citations.length > 0 && (
                          <p className="text-xs font-mono text-[#94A3B8] pt-1 border-t border-[#1E2636]">
                            Sources: {turn.citations.join(' · ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {qaError && (
                  <div
                    role="alert"
                    className="bg-[#0B0F17] border border-[#7F1D1D] rounded-lg p-3.5 text-sm text-[#FCA5A5]"
                  >
                    {qaError}
                  </div>
                )}

                <form onSubmit={handleQaSubmit} className="flex flex-col sm:flex-row gap-2.5">
                  <label htmlFor="document-qa-input" className="sr-only">
                    Ask a question about the uploaded document
                  </label>
                  <input
                    id="document-qa-input"
                    type="text"
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    placeholder="Ask any question grounded in this document..."
                    className="flex-1 min-h-[44px] px-3.5 py-2.5 bg-[#0B0F17] border border-[#263147] rounded-lg text-sm text-white placeholder:text-[#64748B] focus:outline-none focus:border-[#EF4444] focus:ring-1 focus:ring-[#EF4444]"
                  />
                  <button
                    type="submit"
                    disabled={isAsking}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 bg-[#DC2626] hover:bg-[#EF4444] disabled:bg-[#7F1D1D] text-white text-sm font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
                  >
                    {isAsking ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Answering...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" aria-hidden="true" />
                        <span>Ask</span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
