import { documentImageUrl } from './documentBrand';
import { fmtPrintDate, fmtPrintQAR } from './print';

const esc = (v: unknown) =>
  String(v ?? '—').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');

interface QuotationLine {
  variant_id: string;
  quantity: number;
  unit_price: number;
  discount_pct: number;
  line_total?: number;
  product_variants?: { size?: string; sku?: string; products?: { name?: string; name_ar?: string } };
}

interface QuotationPrintOptions {
  quotation: {
    quotation_number: string;
    status: string;
    created_at: string;
    expiry_date?: string | null;
    notes?: string | null;
    subtotal: number;
    total_amount: number;
    customers?: { name?: string; name_ar?: string | null; phone?: string | null; city?: string | null };
    quotation_items?: QuotationLine[];
  };
  company: {
    company_name?: string;
    company_name_ar?: string;
    cr_number?: string;
    phone?: string;
    email?: string;
    website?: string;
    logo_url?: string | null;
    letterhead_url?: string | null;
    stamp_url?: string | null;
    signature_url?: string | null;
  } | null;
  lang: 'ar' | 'en';
}

export function buildQuotationPrintHtml(opts: QuotationPrintOptions): string {
  const { quotation, company, lang } = opts;
  const ar = lang === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const lbl = (a: string, b: string) => ar ? a : b;

  const customerName = ar
    ? (quotation.customers?.name_ar || quotation.customers?.name || '—')
    : (quotation.customers?.name || '—');

  const statusLabel: Record<string, string> = {
    draft: lbl('مسودة','Draft'),
    pending: lbl('قيد المراجعة','Pending'),
    approved: lbl('مقبولة','Approved'),
    rejected: lbl('مرفوضة','Rejected'),
    cancelled: lbl('ملغاة','Cancelled'),
  };

  const lines = quotation.quotation_items ?? [];
  const lineRows = lines.map(line => {
    const pName = ar
      ? (line.product_variants?.products?.name_ar || line.product_variants?.products?.name || '—')
      : (line.product_variants?.products?.name || '—');
    const size = line.product_variants?.size ?? '';
    const total = line.line_total ?? Math.round(line.quantity * line.unit_price * (1 - line.discount_pct / 100) * 100) / 100;
    return `<tr>
      <td>${esc(pName)} ${esc(size)}</td>
      <td class="num">${esc(line.quantity)}</td>
      <td class="num">${fmtPrintQAR(line.unit_price)}</td>
      <td class="num">${esc(line.discount_pct)}%</td>
      <td class="num">${fmtPrintQAR(total)}</td>
    </tr>`;
  }).join('');

  const companyNameEn = company?.company_name || 'CARZIX';
  const companyNameAr = company?.company_name_ar || companyNameEn;
  const companyDisplay = ar ? companyNameAr : companyNameEn;

  const logo = documentImageUrl(company?.logo_url) || documentImageUrl('/logo-en.png');
  const letterhead = documentImageUrl(company?.letterhead_url);
  const headerHtml = `${letterhead ? `<div class="lh-wrap"><img src="${esc(letterhead)}" alt="${esc(companyDisplay)}" class="letterhead-img"/></div>` : ''}<div class="fallback-header">
        ${logo ? `<img src="${esc(logo)}" alt="CARZIX" style="max-width:180px;max-height:65px;object-fit:contain"/>` : ''}
        <div class="brand-name">${esc(companyDisplay)}</div>
        ${company?.cr_number ? `<div class="brand-sub">C.R. ${esc(company.cr_number)}</div>` : ''}
        <div class="brand-sub">${[company?.phone, company?.email, company?.website].filter(Boolean).map(esc).join(' · ')}</div>
      </div>`;

  const stampHtml = quotation.status === 'approved' && documentImageUrl(company?.stamp_url)
    ? `<img src="${esc(documentImageUrl(company?.stamp_url))}" alt="stamp" class="stamp-img"/>`
    : `<div class="stamp-box">${lbl('الختم','Stamp')}</div>`;

  const sigHtml = quotation.status === 'approved' && documentImageUrl(company?.signature_url)
    ? `<img src="${esc(documentImageUrl(company?.signature_url))}" alt="signature" class="sig-img"/>`
    : `<div class="sig-line-blank"></div>`;

  const fontStack = ar
    ? "'Noto Kufi Arabic','Segoe UI',Tahoma,Arial,sans-serif"
    : "'Segoe UI',Arial,sans-serif";

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="UTF-8"/>
<title>${esc(quotation.quotation_number)}</title>
${ar ? '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Noto+Kufi+Arabic:wght@400;600;700&display=swap" rel="stylesheet">' : ''}
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:${fontStack};font-size:12px;color:#111;padding:0;max-width:800px;margin:auto;direction:${dir}}
  .letterhead-img{width:100%;max-height:160px;object-fit:contain;object-position:top;display:block}
  .lh-wrap{margin-bottom:16px}
  .fallback-header{padding:20px 24px 16px;border-bottom:3px solid #0F4C75;margin-bottom:16px}
  .brand-name{font-size:22px;font-weight:800;color:#0F4C75;letter-spacing:1px}
  .brand-sub{font-size:10px;color:#64748b;margin-top:3px}
  .body-pad{padding:0 24px 24px}
  .doc-header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:20px}
  .doc-title{font-size:18px;font-weight:700;color:#0F4C75}
  .doc-num{font-size:11px;color:#64748b;margin-top:3px}
  .meta-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:20px}
  .meta-box{border:1px solid #e2e8f0;border-radius:6px;padding:10px 12px}
  .meta-label{font-size:10px;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px}
  .meta-value{font-size:13px;font-weight:500}
  table{width:100%;border-collapse:collapse;margin-bottom:16px}
  thead tr{background:#f1f5f9}
  th{text-align:start;padding:8px 10px;font-size:10px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;border-bottom:1px solid #e2e8f0}
  td{padding:8px 10px;border-bottom:1px solid #f1f5f9;font-size:12px}
  .num{text-align:end}
  .totals-wrap{display:flex;justify-content:flex-end;margin-bottom:20px}
  .totals{width:260px}
  .totals td{font-size:12px}
  .totals td:first-child{color:#64748b}
  .totals td:last-child{text-align:end;font-weight:500}
  .totals .grand td{font-weight:700;font-size:14px;border-top:2px solid #0F4C75;padding-top:8px}
  .notes-box{border:1px solid #e2e8f0;border-radius:6px;padding:10px 12px;margin-bottom:24px;font-size:11px;color:#374151}
  .notes-label{font-size:10px;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px}
  .footer-sigs{display:flex;gap:24px;margin-top:40px;align-items:flex-end}
  .sig-col{flex:1;text-align:center}
  .sig-col-label{font-size:10px;color:#64748b;margin-top:6px;border-top:1px solid #94a3b8;padding-top:6px}
  .stamp-box{border:1px dashed #cbd5e1;border-radius:6px;height:80px;width:100%;display:flex;align-items:center;justify-content:center;color:#cbd5e1;font-size:10px}
  .stamp-img{max-width:120px;max-height:120px;object-fit:contain;display:block;margin:auto}
  .sig-img{max-width:160px;max-height:60px;object-fit:contain;display:block;margin:auto}
  .sig-line-blank{height:60px}
  .validity-note{font-size:10px;color:#94a3b8;text-align:center;margin-top:16px}
  @media print{body{padding:0}button,.no-print{display:none!important}}
</style>
</head>
<body>
${headerHtml}
<div class="body-pad">
  <div class="doc-header">
    <div>
      <div class="doc-title">${lbl('عرض سعر','Quotation')}</div>
      <div class="doc-num">${esc(quotation.quotation_number)}</div>
    </div>
    <div style="text-align:${ar?'start':'end'}">
      <div style="font-weight:600;font-size:13px">${esc(statusLabel[quotation.status] ?? quotation.status)}</div>
      <div class="doc-num">${lbl('تاريخ الإصدار: ','Issued: ')}${esc(fmtPrintDate(quotation.created_at))}</div>
      ${quotation.expiry_date ? `<div class="doc-num">${lbl('صالح حتى: ','Valid until: ')}${esc(fmtPrintDate(quotation.expiry_date))}</div>` : ''}
    </div>
  </div>

  <div class="meta-grid">
    <div class="meta-box">
      <div class="meta-label">${lbl('العميل','Customer')}</div>
      <div class="meta-value">${esc(customerName)}</div>
      ${quotation.customers?.phone ? `<div style="font-size:11px;color:#64748b;margin-top:2px" dir="ltr">${esc(quotation.customers.phone)}</div>` : ''}
      ${quotation.customers?.city ? `<div style="font-size:11px;color:#64748b">${esc(quotation.customers.city)}</div>` : ''}
    </div>
    <div class="meta-box">
      <div class="meta-label">${lbl('البائع','Seller')}</div>
      <div class="meta-value">${esc(companyDisplay)}</div>
      ${company?.cr_number ? `<div style="font-size:11px;color:#64748b;margin-top:2px">C.R. ${esc(company.cr_number)}</div>` : ''}
      ${company?.phone ? `<div style="font-size:11px;color:#64748b" dir="ltr">${esc(company.phone)}</div>` : ''}
    </div>
  </div>

  ${lines.length > 0 ? `
  <table>
    <thead>
      <tr>
        <th>${lbl('الصنف','Item')}</th>
        <th class="num">${lbl('الكمية','Qty')}</th>
        <th class="num">${lbl('سعر الوحدة','Unit Price')}</th>
        <th class="num">${lbl('الخصم','Disc%')}</th>
        <th class="num">${lbl('الإجمالي','Total')}</th>
      </tr>
    </thead>
    <tbody>${lineRows}</tbody>
  </table>
  <div class="totals-wrap">
    <table class="totals">
      <tbody>
        <tr><td>${lbl('الإجمالي الفرعي','Subtotal')}</td><td>${fmtPrintQAR(quotation.subtotal)}</td></tr>
        <tr class="grand"><td>${lbl('الإجمالي الكلي','Grand Total')}</td><td>${fmtPrintQAR(quotation.total_amount)}</td></tr>
      </tbody>
    </table>
  </div>
  ` : ''}

  ${quotation.notes ? `
  <div class="notes-box">
    <div class="notes-label">${lbl('ملاحظات','Notes')}</div>
    ${esc(quotation.notes)}
  </div>
  ` : ''}

  <div class="footer-sigs">
    <div class="sig-col">
      ${sigHtml}
      <div class="sig-col-label">${lbl('توقيع المفوض','Authorized Signature')}</div>
    </div>
    <div class="sig-col">
      ${stampHtml}
      <div class="sig-col-label">${lbl('الختم الرسمي','Company Seal')}</div>
    </div>
    <div class="sig-col">
      <div class="sig-line-blank"></div>
      <div class="sig-col-label">${lbl('توقيع العميل','Customer Signature')}</div>
    </div>
  </div>

  ${quotation.expiry_date ? `<div class="validity-note">${lbl(`هذا العرض صالح حتى ${fmtPrintDate(quotation.expiry_date)}`,`This quotation is valid until ${fmtPrintDate(quotation.expiry_date)}`)}</div>` : ''}
</div>
<script>window.onload=function(){window.print()}<\/script>
</body>
</html>`;
}
