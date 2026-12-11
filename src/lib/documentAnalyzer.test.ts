import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDocumentSummaryForDecisions,
  createSampleBriefPdfBytes,
  formatDocumentByteSize,
  parseDocumentAnalysisJson,
  resolveDocumentSpec,
  sanitizeDocumentFileName,
  sanitizeExtractedHttpUrl,
  verifyDocumentMagicBytes,
} from './documentAnalyzer';

test('resolveDocumentSpec supports pdf, docx, xlsx, pptx by MIME type or extension', () => {
  assert.equal(resolveDocumentSpec('report.pdf', 'application/pdf')?.shortLabel, 'PDF');
  assert.equal(
    resolveDocumentSpec(
      'proposal.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )?.shortLabel,
    'DOCX'
  );
  assert.equal(resolveDocumentSpec('budget.XLSX', '')?.shortLabel, 'XLSX');
  assert.equal(resolveDocumentSpec('deck.pptx', 'application/octet-stream')?.shortLabel, 'PPTX');
  assert.equal(resolveDocumentSpec('script.exe', 'application/x-msdownload'), null);
  assert.equal(resolveDocumentSpec('notes.txt', 'text/plain'), null);
});

test('verifyDocumentMagicBytes validates real PDF and OOXML ZIP headers and rejects spoofed files', () => {
  const samplePdf = createSampleBriefPdfBytes();
  assert.equal(verifyDocumentMagicBytes(samplePdf, 'application/pdf'), true);
  assert.equal(
    verifyDocumentMagicBytes(
      samplePdf,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ),
    false
  );

  const zipHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  assert.equal(
    verifyDocumentMagicBytes(
      zipHeader,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ),
    true
  );
  assert.equal(verifyDocumentMagicBytes(zipHeader, 'application/pdf'), false);

  const fakeScript = new TextEncoder().encode('<script>alert(1)</script>');
  assert.equal(verifyDocumentMagicBytes(fakeScript, 'application/pdf'), false);
});

test('sanitizeDocumentFileName strips traversal paths and control characters', () => {
  assert.equal(sanitizeDocumentFileName('../../etc/passwd.pdf'), 'passwd.pdf');
  assert.equal(sanitizeDocumentFileName('C:\\Users\\demo\\Q4<Brief>.docx'), 'Q4Brief.docx');
  assert.equal(sanitizeDocumentFileName('   '), 'document.pdf');
});

test('parseDocumentAnalysisJson extracts structured data, tables, action items, and filters unsafe URLs', () => {
  const raw = JSON.stringify({
    documentType: 'Production Brief',
    title: 'Q4 Media Plan',
    executiveSummary: 'Covers 4K archival workflow and deadlines.',
    keyPoints: [
      { heading: 'Storage Allocation', detail: '4.8 TB reserved.', reference: 'Page 1' },
    ],
    structuredFields: [
      { label: 'Total Storage', value: '4.8 TB', category: 'Capacity' },
    ],
    tables: [
      {
        title: 'Deliverables',
        columns: ['Deliverable', 'Size'],
        rows: [['Master Keynote Series', '1.8 TB']],
      },
    ],
    actionItems: [
      { task: 'Verify music licensing', owner: 'Legal', priority: 'high' },
    ],
    detectedUrls: [
      'https://www.youtube.com/watch?v=PkZNo7MFNFg',
      'javascript:alert(1)',
      'https://user:pass@example.com/secret',
    ],
    suggestedQuestions: ['What is the total storage required?'],
  });

  const parsed = parseDocumentAnalysisJson(raw);
  assert.ok(parsed);
  assert.equal(parsed.title, 'Q4 Media Plan');
  assert.equal(parsed.keyPoints.length, 1);
  assert.equal(parsed.tables.length, 1);
  assert.equal(parsed.actionItems[0].priority, 'high');
  assert.deepEqual(parsed.detectedUrls, ['https://www.youtube.com/watch?v=PkZNo7MFNFg']);

  const decisionSummary = buildDocumentSummaryForDecisions('brief.pdf', parsed);
  assert.match(decisionSummary, /Q4 Media Plan/);
  assert.match(decisionSummary, /Verify music licensing/);
});

test('sanitizeExtractedHttpUrl and formatDocumentByteSize handle edge cases cleanly', () => {
  assert.equal(sanitizeExtractedHttpUrl('https://example.com/file.pdf'), 'https://example.com/file.pdf');
  assert.equal(sanitizeExtractedHttpUrl('data:text/html,hi'), null);
  assert.equal(formatDocumentByteSize(512), '512 B');
  assert.equal(formatDocumentByteSize(1536), '1.5 KB');
  assert.equal(formatDocumentByteSize(2 * 1024 * 1024), '2.00 MB');
});
