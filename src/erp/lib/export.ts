type Cell = string | number | null | undefined;

function escapeCsv(v: Cell): string {
  const s = String(v ?? '');
  return s.includes(',') || s.includes('"') || s.includes('\n')
    ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportCsv(headers: string[], rows: Cell[][], filename: string): void {
  const csv = [
    headers.map(escapeCsv).join(','),
    ...rows.map(r => r.map(escapeCsv).join(',')),
  ].join('\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildTableHTML(opts: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: Cell[][];
  totalsRow?: Cell[];
  companyName?: string;
  lang?: 'en' | 'ar';
}): string {
  const { title, subtitle, headers, rows, totalsRow, companyName = 'CARZIX', lang = 'en' } = opts;
  const ar = lang === 'ar';
  const dash = ar ? '—' : '—';
  const printed = ar ? `طُبع: ${new Date().toLocaleDateString('ar-QA')}` : `Printed: ${new Date().toLocaleDateString()}`;
  const thCells = headers.map(h => `<th>${h}</th>`).join('');
  const tdRows = rows.map(r =>
    `<tr>${r.map(c => `<td>${c ?? dash}</td>`).join('')}</tr>`
  ).join('');
  const totalRow = totalsRow
    ? `<tr class="total-row">${totalsRow.map(c => `<td><strong>${c ?? ''}</strong></td>`).join('')}</tr>`
    : '';
  return `
    <div class="header">
      <div>
        <div class="brand">${companyName}</div>
        <div class="brand-sub">${ar ? 'نظام إدارة الموارد' : 'ERP System'}</div>
      </div>
      <div>
        <div class="doc-title">${title}</div>
        ${subtitle ? `<div class="doc-num">${subtitle}</div>` : ''}
        <div class="doc-num">${printed}</div>
      </div>
    </div>
    <table>
      <thead><tr>${thCells}</tr></thead>
      <tbody>${tdRows}${totalRow}</tbody>
    </table>
    <div class="footer">
      <span>${companyName} ERP</span>
      <span>${new Date().toLocaleString(ar ? 'ar-QA' : 'en-GB')}</span>
    </div>
  `;
}
