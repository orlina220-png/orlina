'use client';

import React, { useRef, useState } from 'react';
import Link from '@/components/ui/IntentLink';
import { ArrowRight, CheckCircle2, AlertCircle, FileDown, Loader2, Printer, Share2 } from 'lucide-react';
import { buildInvoicesPdf, downloadBlob } from '@/lib/invoice-pdf';

interface InvoiceToolbarProps {
  sheetsRef: React.RefObject<HTMLDivElement | null>;
  backHref: string;
  backLabel: string;
  printLabel: string;
  fileName: string;
  shareTitle: string;
  summary?: string;
  disabled?: boolean;
}

type Busy = 'pdf' | 'share' | null;

function errorName(error: unknown) {
  return error && typeof error === 'object' && 'name' in error ? String((error as { name: unknown }).name) : '';
}

/** Print, save as PDF, or share the invoices rendered under `sheetsRef`. Hidden when printing. */
export function InvoiceToolbar({ sheetsRef, backHref, backLabel, printLabel, fileName, shareTitle, summary, disabled = false }: InvoiceToolbarProps) {
  const pdfRef = useRef<Blob | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [readyToShare, setReadyToShare] = useState(false);

  async function getPdf() {
    if (pdfRef.current) return pdfRef.current;
    const sheets = Array.from(sheetsRef.current?.querySelectorAll<HTMLElement>('[data-invoice-sheet]') ?? []);
    setProgress({ done: 0, total: sheets.length });
    const blob = await buildInvoicesPdf(sheets, (done, total) => setProgress({ done, total }));
    pdfRef.current = blob;
    return blob;
  }

  function reset() {
    setNotice('');
    setError('');
  }

  async function handleSavePdf() {
    reset();
    setBusy('pdf');
    try {
      downloadBlob(await getPdf(), fileName);
      setNotice('تم حفظ ملف PDF.');
    } catch (err) {
      console.error('Invoice PDF export failed:', err);
      setError('تعذر تجهيز ملف PDF. جرّب مرة أخرى أو استخدم الطباعة ثم «حفظ كـ PDF».');
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  async function handleShare() {
    reset();
    const pdfWasReady = Boolean(pdfRef.current);
    setBusy('share');
    try {
      const blob = await getPdf();
      const file = new File([blob], fileName, { type: 'application/pdf' });
      if (typeof navigator.share !== 'function' || !navigator.canShare?.({ files: [file] })) {
        downloadBlob(blob, fileName);
        setNotice('هذا المتصفح لا يدعم مشاركة الملفات، لذلك تم تنزيل ملف PDF لتشاركه يدويًا.');
        return;
      }
      try {
        await navigator.share({ files: [file], title: shareTitle });
        setReadyToShare(false);
      } catch (shareError) {
        const name = errorName(shareError);
        if (name === 'AbortError') return;
        // Some browsers (Safari) only allow sharing straight from a tap. The PDF took a moment to
        // prepare, so ask for one more tap now that the file is ready.
        if (name === 'NotAllowedError' && !pdfWasReady) {
          setReadyToShare(true);
          setNotice('ملف PDF جاهز. اضغط «مشاركة» مرة أخرى لإرساله.');
          return;
        }
        throw shareError;
      }
    } catch (err) {
      console.error('Invoice share failed:', err);
      setError('تعذرت مشاركة الفواتير. يمكنك حفظ ملف PDF ومشاركته يدويًا.');
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  const working = busy !== null;
  const progressLabel = progress && progress.total > 1 ? ` (${progress.done}/${progress.total})` : '';

  return (
    <div className="invoice-toolbar max-w-4xl mx-auto mb-4 sm:mb-6 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link href={backHref} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#532735] hover:text-[#A56A78]">
            <ArrowRight className="w-4 h-4" />
            <span>{backLabel}</span>
          </Link>
          {summary && <p className="mt-1 text-[11px] text-gray-500">{summary}</p>}
        </div>

        <div className="invoice-toolbar-actions flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            disabled={disabled || working}
            className="inline-flex items-center gap-2 px-5 sm:px-6 py-2.5 rounded-full bg-[#532735] text-white text-xs font-semibold hover:bg-[#A56A78] hover:text-[#532735] shadow-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Printer className="w-4 h-4" />
            <span>{printLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSavePdf()}
            disabled={disabled || working}
            className="inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-full border border-[#532735] bg-white text-[#532735] text-xs font-semibold hover:bg-[#FCF7F8] shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
            <span>{busy === 'pdf' ? `جارٍ تجهيز PDF${progressLabel}…` : 'حفظ PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            disabled={disabled || working}
            className={`inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 rounded-full border text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${readyToShare ? 'border-[#19805b] bg-[#19805b] text-white hover:bg-[#146a4b]' : 'border-[#532735] bg-white text-[#532735] hover:bg-[#FCF7F8]'}`}
          >
            {busy === 'share' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
            <span>{busy === 'share' ? `جارٍ تجهيز PDF${progressLabel}…` : readyToShare ? 'مشاركة ملف PDF الآن' : 'مشاركة'}</span>
          </button>
        </div>
      </div>

      {(notice || error) && (
        <p
          role={error ? 'alert' : 'status'}
          className={`mt-3 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${error ? 'border-red-200 bg-red-50 text-red-700' : 'border-[#E9D9DE] bg-white text-[#532735]'}`}
        >
          {error ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0 text-[#19805b]" />}
          <span>{error || notice}</span>
        </p>
      )}
    </div>
  );
}
