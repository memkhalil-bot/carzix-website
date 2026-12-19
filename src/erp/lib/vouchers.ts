/**
 * Voucher HTML generators — called by any page that needs a print button.
 * Each function returns an HTML string consumed by printDocument().
 */
import { printDocument, fmtPrintDate, fmtPrintQAR } from './print';

export interface ReceiptVoucherData {
  number: string;
  date: string;
  receivedFrom: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  invoiceNumber: string | null;
  notes: string | null;
  companyName: string;
}

export function printReceiptVoucher(data: ReceiptVoucherData): void {
  const html = `
    <div class="header">
      <div>
        <div class="brand">${data.companyName}</div>
        <div class="brand-sub">Receipt Voucher · إيصال استلام</div>
      </div>
      <div>
        <div class="doc-title">RECEIPT VOUCHER</div>
        <div class="doc-num">${data.number}</div>
      </div>
    </div>
    <div class="meta-grid">
      <div class="meta-box">
        <div class="meta-label">Date / التاريخ</div>
        <div class="meta-value">${fmtPrintDate(data.date)}</div>
      </div>
      <div class="meta-box">
        <div class="meta-label">Received From / مستلم من</div>
        <div class="meta-value">${data.receivedFrom}</div>
      </div>
      <div class="meta-box">
        <div class="meta-label">Payment Method / طريقة الدفع</div>
        <div class="meta-value">${data.method}</div>
      </div>
      <div class="meta-box">
        <div class="meta-label">Reference / المرجع</div>
        <div class="meta-value">${data.reference ?? '—'}</div>
      </div>
      ${data.invoiceNumber ? `
      <div class="meta-box">
        <div class="meta-label">Invoice No. / رقم الفاتورة</div>
        <div class="meta-value">${data.invoiceNumber}</div>
      </div>` : ''}
    </div>
    <table class="totals" style="width:100%;margin-bottom:20px;">
      <tr>
        <td style="font-size:14px;font-weight:600;padding:12px;">Amount Received / المبلغ المستلم</td>
        <td style="font-size:18px;font-weight:800;text-align:right;padding:12px;color:#1d4ed8;">${fmtPrintQAR(data.amount)}</td>
      </tr>
    </table>
    ${data.notes ? `<p style="font-size:11px;color:#64748b;margin-bottom:16px;">${data.notes}</p>` : ''}
    <div class="sig-line">
      <div class="sig-box">Received By / المستلم</div>
      <div class="sig-box">Authorized / المعتمد</div>
      <div class="stamp-area" style="flex:0;width:120px;margin-top:0;">STAMP / ختم</div>
    </div>
    <div class="footer">
      <span>Generated: ${new Date().toISOString().split('T')[0]}</span>
      <span>${data.companyName} · CARZIX ERP</span>
    </div>`;
  printDocument(html, `Receipt ${data.number}`);
}

export interface PaymentVoucherData {
  number: string;
  date: string;
  paidTo: string;
  amount: number;
  currency: string;
  exchangeRate: number;
  amountQar: number;
  method: string;
  reference: string | null;
  invoiceNumber: string | null;
  notes: string | null;
  companyName: string;
}

export function printPaymentVoucher(data: PaymentVoucherData): void {
  const html = `
    <div class="header">
      <div>
        <div class="brand">${data.companyName}</div>
        <div class="brand-sub">Payment Voucher · سند صرف</div>
      </div>
      <div>
        <div class="doc-title">PAYMENT VOUCHER</div>
        <div class="doc-num">${data.number}</div>
      </div>
    </div>
    <div class="meta-grid">
      <div class="meta-box">
        <div class="meta-label">Date / التاريخ</div>
        <div class="meta-value">${fmtPrintDate(data.date)}</div>
      </div>
      <div class="meta-box">
        <div class="meta-label">Paid To / مدفوع إلى</div>
        <div class="meta-value">${data.paidTo}</div>
      </div>
      <div class="meta-box">
        <div class="meta-label">Payment Method / طريقة الدفع</div>
        <div class="meta-value">${data.method}</div>
      </div>
      <div class="meta-box">
        <div class="meta-label">Reference / المرجع</div>
        <div class="meta-value">${data.reference ?? '—'}</div>
      </div>
      ${data.currency !== 'QAR' ? `
      <div class="meta-box">
        <div class="meta-label">Currency / العملة</div>
        <div class="meta-value">${data.currency} @ ${data.exchangeRate} QAR</div>
      </div>` : ''}
      ${data.invoiceNumber ? `
      <div class="meta-box">
        <div class="meta-label">Invoice No. / رقم الفاتورة</div>
        <div class="meta-value">${data.invoiceNumber}</div>
      </div>` : ''}
    </div>
    <table style="width:100%;margin-bottom:20px;">
      ${data.currency !== 'QAR' ? `
      <tr>
        <td style="padding:8px;">Amount (${data.currency}) / المبلغ</td>
        <td style="text-align:right;padding:8px;font-weight:600;">
          ${data.currency} ${Number(data.amount).toLocaleString('en',{minimumFractionDigits:2})}
        </td>
      </tr>` : ''}
      <tr>
        <td style="font-size:14px;font-weight:600;padding:12px;">Amount Paid QAR / المبلغ المدفوع</td>
        <td style="font-size:18px;font-weight:800;text-align:right;padding:12px;color:#1d4ed8;">${fmtPrintQAR(data.amountQar)}</td>
      </tr>
    </table>
    ${data.notes ? `<p style="font-size:11px;color:#64748b;margin-bottom:16px;">${data.notes}</p>` : ''}
    <div class="sig-line">
      <div class="sig-box">Prepared By / أعده</div>
      <div class="sig-box">Approved By / اعتمده</div>
      <div class="sig-box">Received By / استلمه</div>
    </div>
    <div class="footer">
      <span>Generated: ${new Date().toISOString().split('T')[0]}</span>
      <span>${data.companyName} · CARZIX ERP</span>
    </div>`;
  printDocument(html, `Payment ${data.number}`);
}

export interface DeliveryNoteData {
  number: string;
  date: string;
  customerName: string;
  customerAddress: string | null;
  salesOrderNumber: string | null;
  driverName: string | null;
  vehicleRef: string | null;
  items: Array<{
    sku: string; name: string; size: string; quantity: number; unit: string;
  }>;
  notes: string | null;
  companyName: string;
}

export function printDeliveryNote(data: DeliveryNoteData): void {
  const rows = data.items.map(i => `
    <tr>
      <td>${i.sku}</td>
      <td>${i.name} ${i.size}</td>
      <td style="text-align:right;">${i.quantity}</td>
      <td>${i.unit}</td>
      <td style="text-align:center;">☐</td>
    </tr>`).join('');

  const html = `
    <div class="header">
      <div>
        <div class="brand">${data.companyName}</div>
        <div class="brand-sub">Delivery Note · إذن التسليم</div>
      </div>
      <div>
        <div class="doc-title">DELIVERY NOTE</div>
        <div class="doc-num">${data.number}</div>
      </div>
    </div>
    <div class="meta-grid">
      <div class="meta-box">
        <div class="meta-label">Date / التاريخ</div>
        <div class="meta-value">${fmtPrintDate(data.date)}</div>
      </div>
      <div class="meta-box">
        <div class="meta-label">Deliver To / التسليم إلى</div>
        <div class="meta-value">${data.customerName}</div>
        ${data.customerAddress ? `<div style="font-size:11px;color:#64748b;margin-top:4px;">${data.customerAddress}</div>` : ''}
      </div>
      ${data.salesOrderNumber ? `
      <div class="meta-box">
        <div class="meta-label">Sales Order / أمر البيع</div>
        <div class="meta-value">${data.salesOrderNumber}</div>
      </div>` : ''}
      ${data.driverName ? `
      <div class="meta-box">
        <div class="meta-label">Driver / السائق</div>
        <div class="meta-value">${data.driverName}${data.vehicleRef ? ` · ${data.vehicleRef}` : ''}</div>
      </div>` : ''}
    </div>
    <table>
      <thead>
        <tr>
          <th>SKU</th>
          <th>Description / الوصف</th>
          <th style="text-align:right;">Qty / الكمية</th>
          <th>Unit</th>
          <th style="text-align:center;">Received ✓</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    ${data.notes ? `<p style="font-size:11px;color:#64748b;margin-bottom:16px;">Notes: ${data.notes}</p>` : ''}
    <div class="sig-line">
      <div class="sig-box">Dispatched By / أرسله</div>
      <div class="sig-box">Driver Signature / توقيع السائق</div>
      <div class="sig-box">Received By / استلمه</div>
    </div>
    <div class="footer">
      <span>Generated: ${new Date().toISOString().split('T')[0]}</span>
      <span>${data.companyName} · CARZIX ERP</span>
    </div>`;
  printDocument(html, `Delivery Note ${data.number}`);
}
