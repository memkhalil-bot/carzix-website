import { documentImageUrl } from './documentBrand';
import type { SalesInvoice, SalesInvoiceItem } from '../api/types';
import { fmtPrintDate, fmtPrintQAR } from './print';

export type InvoicePrintLine = SalesInvoiceItem & { description: string; description_ar: string | null };
export type InvoicePrintData = SalesInvoice & { currency: string };

const esc = (v: unknown) =>
  String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

export function buildInvoicePrint(
  invoice: InvoicePrintData,
  lines: InvoicePrintLine[],
  company: { legal_name_en: string; legal_name_ar: string; phone?: string; email?: string; website?: string; vat_number?: string | null; commercial_registration?: string; logo_url?: string | null; letterhead_url?: string | null } | null,
  lang: 'ar' | 'en',
  payments: {method:string;amount:number;currency:string;payment_date:string}[] = [],
): string {
  const ar = lang === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const lbl = (a: string, b: string) => ar ? a : b;
  const money = (n: number) => {
    if (ar) {
      const formatted = Number(n).toLocaleString('ar-QA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const sym = invoice.currency === 'QAR' ? 'ر.ق' : esc(invoice.currency);
      return formatted + '\u00A0' + sym;
    }
    return invoice.currency === 'QAR' ? fmtPrintQAR(n) : esc(invoice.currency) + ' ' + n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const pmLabel = (m: string) => {
    if (ar) {
      const map: Record<string,string> = {bank_transfer:'تحويل بنكي',cash:'نقداً',card:'بطاقة ائتمانية',cheque:'شيك',pos:'نقطة بيع'};
      return map[m] ?? m;
    }
    const map: Record<string,string> = {bank_transfer:'Bank Transfer',cash:'Cash',card:'Card Payment',cheque:'Cheque',pos:'POS'};
    return map[m] ?? m;
  };

  const companyNameEn = company?.legal_name_en || 'CARZIX';
  const companyNameAr = company?.legal_name_ar || company?.legal_name_en || 'كارزيكس';
  const companyName = ar ? companyNameAr : companyNameEn;
  const phone = company?.phone || '';
  const email = company?.email || '';
  const website = company?.website || '';
  const vatNum = company?.vat_number || '';
  const crNum = company?.commercial_registration || '';

  const customer = ar
    ? (invoice.customers?.name_ar || invoice.customer_name || '')
    : (invoice.customer_name || invoice.customers?.name || '');

  const paymentState = invoice.status === 'confirmed'
    ? (invoice.amount_due <= 0 ? lbl('مدفوعة', 'Paid') : invoice.amount_paid > 0 ? lbl('مدفوعة جزئيًا', 'Partially paid') : lbl('غير مدفوعة', 'Unpaid'))
    : invoice.status === 'draft' ? lbl('مسودة – غير صادرة', 'Draft – not issued')
    : lbl('ملغاة', 'Cancelled');

  const logo = documentImageUrl(company?.logo_url) || documentImageUrl('/logo-en.png') || '/logo-en.png';
  const letterhead = documentImageUrl(company?.letterhead_url);

  const lineRows = lines.map((l, i) => {
    const desc = esc(ar ? (l.description_ar || l.description) : l.description);
    const qty = Number(l.quantity);
    const up = money(Number(l.unit_price));
    const pct = Number(l.discount_pct ?? 0);
    const discVal = qty * Number(l.unit_price) * pct / 100;
    const disc = `${pct}%${pct > 0 ? `<br/><small style="color:#64748B">${money(discVal)}</small>` : ''}`;
    const total = money(Number(l.line_total));
    return `
      <tr class="${i % 2 === 1 ? 'row-alt' : ''}">
        <td class="item-desc">${desc}</td>
        <td class="center">${qty}</td>
        <td class="right">${up}</td>
        <td class="center">${disc}</td>
        <td class="right bold">${total}</td>
      </tr>`;
  }).join('');

  const hasVat = Number(invoice.vat_amount) !== 0;

  return `<!DOCTYPE html>
<html lang="${ar ? 'ar' : 'en'}" dir="${dir}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${esc(invoice.invoice_number)}</title>
${ar ? '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Noto+Kufi+Arabic:wght@400;600;700&display=swap" rel="stylesheet">' : ''}
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:${ar ? "'Noto Kufi Arabic','Segoe UI',Tahoma,Arial,sans-serif" : "'Segoe UI','Helvetica Neue',Arial,sans-serif"};font-size:11pt;color:#1a1a2e;background:#fff;direction:${dir}}

  /* ── Page layout ── */
  .page{max-width:800px;margin:0 auto;padding:32px 36px}

  /* ── Letterhead header ── */
  .letterhead{text-align:center;padding-bottom:16px;border-bottom:3px solid #0F4C75;margin-bottom:20px}
  .letterhead img{height:80px;width:auto;display:inline-block;margin-bottom:4px}
  .company-sub{font-size:8.5pt;color:#64748B;margin-top:2px}
  .company-contact{font-size:8pt;color:#64748B;margin-top:4px}

  /* ── Invoice title band ── */
  .title-band{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:20px;gap:16px}
  .inv-title{font-size:26pt;font-weight:800;color:#0F4C75;line-height:1}
  .inv-number{font-size:9pt;color:#64748B;margin-top:4px}
  .inv-state{display:inline-block;margin-top:6px;padding:2px 10px;border-radius:12px;font-size:8pt;font-weight:600;background:${invoice.amount_due <= 0 && invoice.status === 'confirmed' ? '#dcfce7' : invoice.status === 'draft' ? '#fef9c3' : '#fee2e2'};color:${invoice.amount_due <= 0 && invoice.status === 'confirmed' ? '#166534' : invoice.status === 'draft' ? '#854d0e' : '#991b1b'}}
  .meta-block{text-align:${ar ? 'left' : 'right'};font-size:9pt;line-height:1.9}
  .meta-block td:first-child{color:#64748B;padding-${ar ? 'left' : 'right'}:12px}
  .meta-block td:last-child{font-weight:600;color:#1a1a2e}

  /* ── Bill To ── */
  .bill-section{display:flex;gap:24px;margin-bottom:20px;padding:14px 16px;border:1px solid #E2E8F0;border-radius:8px;background:#F8FAFC}
  .bill-block{flex:1}
  .bill-block h3{font-size:9pt;font-weight:700;color:#0F4C75;text-transform:uppercase;letter-spacing:.6px;margin-bottom:6px;border-bottom:1px solid #E2E8F0;padding-bottom:4px}
  .bill-block table{font-size:9pt;width:100%;border-collapse:collapse}
  .bill-block td{padding:1.5px 0}
  .bill-block td:first-child{color:#64748B;width:40%;padding-${ar ? 'left' : 'right'}:8px}
  .bill-block td:last-child{font-weight:500;color:#111827}

  /* ── Items table ── */
  .items-table{width:100%;border-collapse:collapse;margin-bottom:16px;font-size:9.5pt}
  .items-table thead tr{background:#0F4C75;color:#fff}
  .items-table thead th{padding:9px 10px;font-weight:600;font-size:9pt}
  .items-table th.center,.items-table td.center{text-align:center}
  .items-table th.right,.items-table td.right{text-align:${ar ? 'left' : 'right'}}
  .items-table th.item-desc,.items-table td.item-desc{text-align:${ar ? 'right' : 'left'}}
  .items-table tbody tr td{padding:8px 10px;border-bottom:1px solid #E2E8F0}
  .items-table tbody tr.row-alt{background:#F8FAFC}
  .items-table td.bold{font-weight:600}

  /* ── Totals ── */
  .totals-wrap{display:flex;justify-content:flex-end;margin-bottom:20px}
  .totals-table{width:280px;border-collapse:collapse;font-size:9.5pt}
  .totals-table td{padding:5px 10px}
  .totals-table td:last-child{text-align:${ar ? 'left' : 'right'};font-weight:600}
  .totals-table td:first-child{color:#64748B}
  .totals-table tr.subtotal-row td{border-top:1px solid #E2E8F0}
  .totals-table tr.grand-row td{border-top:2px solid #0F4C75;background:#0F4C75;color:#fff;font-size:11pt;font-weight:700;border-radius:0}
  .totals-table tr.grand-row td:first-child{color:#D4AF37}
  .totals-table tr.due-row td{border-top:1px solid #E2E8F0;color:#0F4C75;font-weight:700;font-size:10.5pt}
  .totals-table tr.due-row td:first-child{color:#0F4C75}

  /* ── Notes ── */
  .notes-section{margin-bottom:20px;font-size:9pt;color:#64748B;border-left:3px solid #D4AF37;padding-left:10px}

  /* ── Footer band ── */
  .footer-band{display:flex;gap:24px;padding:14px 16px;border:1px solid #E2E8F0;border-radius:8px;background:#F8FAFC;font-size:8.5pt}
  .footer-col{flex:1}
  .footer-col h4{font-size:8.5pt;font-weight:700;color:#0F4C75;margin-bottom:6px;text-transform:uppercase;letter-spacing:.5px}
  .footer-col ul{list-style:disc;padding-${ar ? 'right' : 'left'}:14px;color:#374151;line-height:1.9}
  .footer-col p{color:#374151;line-height:1.9}
  .signature-line{margin-top:28px;border-top:1px solid #374151;width:140px;text-align:center;font-size:8pt;color:#64748B;padding-top:4px}
  .stamp{width:100px;height:100px;border:3px solid #0F4C75;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#0F4C75;font-size:7.5pt;font-weight:700;text-align:center;margin:0 auto 8px;padding:8px;line-height:1.3;opacity:.85}

  /* ── Print media ── */
  @media print{
    body{print-color-adjust:exact;-webkit-print-color-adjust:exact}
    .page{padding:16px 20px}
    .items-table thead tr{-webkit-print-color-adjust:exact}
  }
</style>
</head>
<body>
<div class="page">

  <!-- LETTERHEAD -->
  <div class="letterhead">
    ${letterhead ? `<img src="${esc(letterhead)}" alt="${esc(companyName)}" style="width:100%;height:auto;max-height:160px;object-fit:contain"/>` : ''}
    <img src="${esc(logo)}" alt="${esc(companyNameEn)}" onerror="this.style.display='none'"/>
    <div class="company-sub">${esc(companyName)}</div>
    ${vatNum || crNum ? `<div class="company-sub">${vatNum ? esc(lbl('رقم ضريبي: ', 'VAT: ') + vatNum) : ''}${vatNum && crNum ? ' &nbsp;|&nbsp; ' : ''}${crNum ? esc(lbl('سجل تجاري: ', 'CR: ') + crNum) : ''}</div>` : ''}
    ${phone || email || website ? `<div class="company-contact">${[phone, email, website].filter(Boolean).map(esc).join(' &nbsp;·&nbsp; ')}</div>` : ''}
  </div>

  <!-- INVOICE TITLE + META -->
  <div class="title-band">
    <div>
      <div class="inv-title">${lbl('فاتورة', 'Invoice')}</div>
      <div class="inv-number">${esc(invoice.invoice_number)}</div>
      <div><span class="inv-state">${esc(paymentState)}</span></div>
    </div>
    <table class="meta-block">
      <tr><td>${lbl('تاريخ الإصدار', 'Issue Date')}</td><td>${esc(fmtPrintDate(invoice.issue_date))}</td></tr>
      <tr><td>${lbl('تاريخ الاستحقاق', 'Due Date')}</td><td>${esc(fmtPrintDate(invoice.due_date))}</td></tr>
      ${invoice.order_id ? `<tr><td>${lbl('أمر البيع', 'Sales Order')}</td><td>${esc(invoice.order_id)}</td></tr>` : ''}
    </table>
  </div>

  <!-- BILL TO -->
  <div class="bill-section">
    <div class="bill-block">
      <h3>${lbl('بيانات العميل', 'Bill To')}</h3>
      <table>
        <tr><td>${lbl('العميل', 'Client')}</td><td>${esc(customer)}</td></tr>
      </table>
    </div>
    <div class="bill-block">
      <h3>${lbl('تفاصيل الفاتورة', 'Invoice Details')}</h3>
      <table>
        <tr><td>${lbl('رقم الفاتورة', 'Invoice No.')}</td><td>${esc(invoice.invoice_number)}</td></tr>
        <tr><td>${lbl('تاريخ الإصدار', 'Date')}</td><td>${esc(fmtPrintDate(invoice.issue_date))}</td></tr>
        <tr><td>${lbl('تاريخ الاستحقاق', 'Due Date')}</td><td>${esc(fmtPrintDate(invoice.due_date))}</td></tr>
        <tr><td>${lbl('العملة', 'Currency')}</td><td>${esc(invoice.currency)}</td></tr>
      </table>
    </div>
  </div>

  <!-- ITEMS TABLE -->
  <table class="items-table">
    <thead>
      <tr>
        <th class="item-desc">${lbl('الصنف / الوصف', 'Item Description')}</th>
        <th class="center">${lbl('الكمية', 'Qty')}</th>
        <th class="right">${lbl('سعر الوحدة', 'Unit Price')}</th>
        <th class="center">${lbl('الخصم', 'Discount')}</th>
        <th class="right">${lbl('الإجمالي', 'Total')}</th>
      </tr>
    </thead>
    <tbody>
      ${lineRows}
    </tbody>
  </table>

  <!-- TOTALS -->
  <div class="totals-wrap">
    <table class="totals-table">
      <tr class="subtotal-row">
        <td>${lbl('الإجمالي الفرعي', 'Subtotal')}</td>
        <td>${money(invoice.subtotal ?? invoice.total_amount)}</td>
      </tr>
      ${hasVat ? `<tr><td>${lbl('الضريبة المسجلة', 'VAT')}</td><td>${money(invoice.vat_amount)}</td></tr>` : ''}
      <tr class="grand-row">
        <td>${lbl('الإجمالي الكلي', 'Grand Total')}</td>
        <td>${money(invoice.total_amount)}</td>
      </tr>
      <tr><td>${lbl('المدفوع', 'Paid')}</td><td>${money(invoice.amount_paid)}</td></tr>
      <tr class="due-row">
        <td>${lbl('الرصيد المستحق', 'Balance Due')}</td>
        <td>${money(invoice.amount_due)}</td>
      </tr>
    </table>
  </div>

  <!-- FOOTER BAND -->
  <div class="footer-band">
    <div class="footer-col">
      <h4>${lbl('طرق الدفع', 'Payment Methods')}</h4>
      ${payments.length > 0
        ? `<ul>${[...new Set(payments.map(p=>p.method))].map(m=>`<li>${esc(pmLabel(m))}</li>`).join('')}</ul>`
        : `<ul>
            <li>${lbl('تحويل بنكي', 'Bank Transfer')}</li>
            <li>${lbl('نقداً', 'Cash')}</li>
            <li>${lbl('الصيرفة المحمولة', 'Mobile Banking')}</li>
            <li>${lbl('بطاقة ائتمانية', 'Card Payment')}</li>
          </ul>`}
    </div>
    <div class="footer-col">
      <h4>${lbl('التفاصيل البنكية', 'Bank Details')}</h4>
      <p>${lbl('اسم البنك:', 'Bank Name:')} ___________________</p>
      <p>${lbl('رقم الحساب:', 'Account No.:')}</p>
    </div>
    <div class="footer-col" style="text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:flex-end">
      <div class="stamp">
        <div>${esc(ar ? companyNameAr : companyNameEn)}</div>
        <div style="font-size:6pt;margin-top:2px">${lbl('ختم الشركة', 'Company Seal')}</div>
      </div>
      <div class="signature-line">${lbl('توقيع مفوض', 'Authorised Signature')}</div>
    </div>
  </div>

</div>
</body>
</html>`;
}
