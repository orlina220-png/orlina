/**
 * Client-side PDF export for invoices. Each invoice is a 10 × 15 cm label: it is rendered to an
 * image and placed on its own 100 × 150 mm PDF page, so the file prints 1:1 on label printers.
 * Arabic text is drawn by the browser, so shaping and right-to-left order stay correct.
 * The PDF libraries are loaded only when someone asks for a PDF.
 */

const LABEL_WIDTH_MM = 100;
const LABEL_HEIGHT_MM = 150;
/** Rounding can make a 150 mm label a fraction of a pixel taller; never start a page for that. */
const OVERFLOW_TOLERANCE_MM = 3;

export type InvoicePdfProgress = (done: number, total: number) => void;

function prepareClone(sheet: HTMLElement) {
  sheet.style.margin = '0';
  sheet.style.boxShadow = 'none';
  sheet.style.borderRadius = '0';
  sheet.style.setProperty('zoom', '1');
  // Letter spacing splits Arabic words into separate glyphs when rasterised; keep words joined.
  for (const node of [sheet, ...Array.from(sheet.querySelectorAll<HTMLElement>('*'))]) {
    node.style.letterSpacing = 'normal';
  }
}

export async function buildInvoicesPdf(sheets: HTMLElement[], onProgress?: InvoicePdfProgress): Promise<Blob> {
  if (sheets.length === 0) throw new Error('There are no invoices to export.');
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas-pro')]);
  if (typeof document !== 'undefined' && document.fonts?.ready) await document.fonts.ready;

  const pdf = new jsPDF({ unit: 'mm', format: [LABEL_WIDTH_MM, LABEL_HEIGHT_MM], orientation: 'portrait', compress: true });
  // ~11 px/mm keeps small Arabic text sharp on 203 dpi thermal printers; large batches stay lighter.
  const scale = sheets.length > 20 ? 2.2 : 3;
  let pageCount = 0;

  for (let index = 0; index < sheets.length; index += 1) {
    const canvas = await html2canvas(sheets[index], {
      scale,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: 1200,
      onclone: (_document, clone) => prepareClone(clone),
    });

    const pxPerMm = canvas.width / LABEL_WIDTH_MM;
    const pageHeightPx = Math.round(LABEL_HEIGHT_MM * pxPerMm);
    const pages = Math.max(1, Math.ceil((canvas.height - OVERFLOW_TOLERANCE_MM * pxPerMm) / pageHeightPx));
    // A very long order continues on the next label instead of being squeezed.
    for (let page = 0; page < pages; page += 1) {
      const offset = page * pageHeightPx;
      const sliceHeight = Math.min(pageHeightPx, canvas.height - offset);
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = pageHeightPx;
      const context = slice.getContext('2d');
      if (!context) throw new Error('This browser could not prepare the PDF.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, slice.width, slice.height);
      context.drawImage(canvas, 0, offset, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
      if (pageCount > 0) pdf.addPage([LABEL_WIDTH_MM, LABEL_HEIGHT_MM], 'portrait');
      pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, LABEL_WIDTH_MM, LABEL_HEIGHT_MM, undefined, 'FAST');
      pageCount += 1;
    }

    onProgress?.(index + 1, sheets.length);
    // Let the progress label repaint between invoices.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return pdf.output('blob');
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
