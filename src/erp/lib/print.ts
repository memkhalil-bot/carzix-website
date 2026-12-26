/**
 * Opens a new browser tab with printable HTML content.
 * Uses window.open + document.write so no server-side rendering is required.
 * The user can Ctrl+P / Cmd+P from the opened tab.
 */
export function printDocument(html: string, title: string, lang: 'en' | 'ar' = 'en'): void {
  const win = window.open('', '_blank');
  if (!win) return;
  // If html is already a complete document, write it directly
  if (html.trimStart().startsWith('<!DOCTYPE') || html.trimStart().startsWith('<html')) {
    win.document.write(html);
    win.document.close();
    // Trigger print after resources load
    win.onload = () => win.print();
    return;
  }
  const ar = lang === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const fontStack = ar
    ? "'Noto Kufi Arabic', 'Segoe UI', Tahoma, Arial, sans-serif"
    : "'Segoe UI', Arial, sans-serif";
  win.document.write(`<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
  <meta charset="UTF-8"/>
  <title>${title}</title>
  ${ar ? '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Noto+Kufi+Arabic:wght@400;600;700&display=swap" rel="stylesheet">' : ''}
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: ${fontStack}; font-size: 12px; color: #111; padding: 24px; max-width: 800px; margin: auto; direction: ${dir}; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; border-bottom: 2px solid #0F4C75; padding-bottom: 16px; }
    .brand { font-size: 22px; font-weight: 800; color: #0F4C75; letter-spacing: 1px; }
    .brand-sub { font-size: 10px; color: #64748b; margin-top: 2px; }
    .doc-title { font-size: 16px; font-weight: 700; text-align: ${ar ? 'left' : 'right'}; }
    .doc-num { font-size: 11px; color: #64748b; text-align: ${ar ? 'left' : 'right'}; margin-top: 2px; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
    .meta-box { border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 12px; }
    .meta-label { font-size: 10px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px; }
    .meta-value { font-size: 13px; font-weight: 500; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    thead tr { background: #f1f5f9; }
    th { text-align: left; padding: 8px 10px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; border-bottom: 1px solid #e2e8f0; }
    td { padding: 8px 10px; border-bottom: 1px solid #f1f5f9; font-size: 12px; }
    tr:last-child td { border-bottom: none; }
    .totals { margin-left: auto; width: 240px; }
    .totals tr td:first-child { color: #64748b; }
    .totals tr td:last-child { text-align: right; font-weight: 500; }
    .totals .grand-total td { font-weight: 700; font-size: 14px; border-top: 1px solid #cbd5e1; padding-top: 8px; }
    .footer { margin-top: 32px; border-top: 1px solid #e2e8f0; padding-top: 12px; display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; }
    .sig-line { margin-top: 48px; display: flex; gap: 48px; }
    .sig-box { flex: 1; border-top: 1px solid #94a3b8; padding-top: 6px; font-size: 10px; color: #64748b; text-align: center; }
    .stamp-area { border: 1px dashed #cbd5e1; border-radius: 6px; height: 60px; display: flex; align-items: center; justify-content: center; color: #cbd5e1; font-size: 10px; }
    @media print {
      body { padding: 0; }
      button, .no-print { display: none !important; }
    }
  </style>
</head>
<body>
${html}
<script>window.onload = function(){ window.print(); }<\/script>
</body>
</html>`);
  win.document.close();
}

export function fmtPrintDate(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    const dt = new Date(d);
    return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`;
  } catch { return d ?? '—'; }
}

export function fmtPrintQAR(n: number | null | undefined): string {
  if (n == null) return '—';
  return `QAR ${Number(n).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
