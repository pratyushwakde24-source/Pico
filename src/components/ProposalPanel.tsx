import { Check, Copy, Download, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { exportMissionProposalPdf } from '../lib/pdfExport';
import type {
  ConstraintReport,
  CoverageReport,
  MissionConfig,
} from '../lib/orbital/types';

interface ProposalPanelProps {
  config: MissionConfig;
  coverage: CoverageReport;
  constraints: ConstraintReport;
  markdown: string;
  isGenerating: boolean;
  onRegenerate: () => void;
}

/**
 * Safe structured Markdown renderer (no raw HTML injection).
 */
function MarkdownPreview({ content }: { content: string }) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let tableRows: string[] = [];

  const flushTable = (keyPrefix: string) => {
    if (tableRows.length < 2) {
      tableRows = [];
      return;
    }
    const headers = tableRows[0]
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const bodyRows = tableRows
      .slice(2)
      .map((r) =>
        r
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean)
      )
      .filter((r) => r.length > 0);

    blocks.push(
      <div key={`${keyPrefix}-tbl`} className="my-3 overflow-x-auto rounded border border-white/10">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-slate-900/90 text-slate-300">
            <tr>
              {headers.map((h, i) => (
                <th key={i} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6 bg-[#070b18]/80">
            {bodyRows.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td key={ci} className="ow-tabular px-2.5 py-1.5 text-slate-300">
                    {cell.replace(/\*\*/g, '')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    tableRows = [];
  };

  const renderInline = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((p, i) =>
      p.startsWith('**') && p.endsWith('**') ? (
        <strong key={i} className="font-semibold text-slate-100">
          {p.slice(2, -2)}
        </strong>
      ) : (
        <span key={i}>{p}</span>
      )
    );
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (line.startsWith('|')) {
      tableRows.push(line);
      return;
    }
    if (tableRows.length > 0) flushTable(`t-${idx}`);

    if (!line) return;
    if (line.startsWith('# ')) {
      blocks.push(
        <h2 key={idx} className="mt-2 mb-1 text-base font-bold text-slate-50">
          {line.slice(2)}
        </h2>
      );
    } else if (line.startsWith('## ')) {
      blocks.push(
        <h3 key={idx} className="mt-4 mb-1.5 border-b border-violet-300/15 pb-1 text-xs font-semibold text-violet-300">
          {line.slice(3)}
        </h3>
      );
    } else if (line.startsWith('### ')) {
      blocks.push(
        <h4 key={idx} className="mt-3 mb-1 text-xs font-semibold text-slate-200">
          {line.slice(4)}
        </h4>
      );
    } else if (line.startsWith('- ')) {
      blocks.push(
        <p key={idx} className="ml-3 text-[12px] leading-relaxed text-slate-300">
          • {renderInline(line.slice(2))}
        </p>
      );
    } else if (/^\d+\.\s/.test(line)) {
      blocks.push(
        <p key={idx} className="ml-2 text-[12px] leading-relaxed text-slate-300">
          {renderInline(line)}
        </p>
      );
    } else {
      blocks.push(
        <p key={idx} className="text-[12px] leading-relaxed text-slate-300">
          {renderInline(line)}
        </p>
      );
    }
  });

  if (tableRows.length > 0) flushTable('t-end');
  return <div className="space-y-1.5">{blocks}</div>;
}

export default function ProposalPanel({
  config,
  coverage,
  constraints,
  markdown,
  isGenerating,
  onRegenerate,
}: ProposalPanelProps) {
  const [copied, setCopied] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'done' | 'error'>('idle');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  const handleExportPdf = () => {
    try {
      exportMissionProposalPdf(config, coverage, constraints, markdown);
      setPdfStatus('done');
      setTimeout(() => setPdfStatus('idle'), 2200);
    } catch {
      setPdfStatus('error');
      setTimeout(() => setPdfStatus('idle'), 2500);
    }
  };

  return (
    <div className="flex flex-col space-y-3 pb-6">
      {/* Action strip */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleExportPdf}
          className="ow-btn-violet inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
        >
          {pdfStatus === 'done' ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-300" />
              PDF Exported
            </>
          ) : pdfStatus === 'error' ? (
            'Export Failed — Retry'
          ) : (
            <>
              <Download className="h-3.5 w-3.5" />
              Export PDF
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onRegenerate}
          disabled={isGenerating}
          className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300/20 bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          title="Regenerate proposal"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
          Refresh
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center justify-center rounded-xl border border-violet-300/20 bg-white/[0.04] p-2 text-slate-300 transition-colors hover:bg-white/[0.08] cursor-pointer"
          title="Copy Markdown"
          aria-label="Copy Markdown"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Preview box */}
      <div className="ow-card-subtle rounded-xl p-4">
        <MarkdownPreview content={markdown} />
      </div>
    </div>
  );
}
