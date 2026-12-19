import type { SalesInvoice, SalesInvoiceItem } from '../api/types';
import type { CompanySettings } from '../api/settings';
import { getCompanyDisplayName } from '../api/settings';
import { buildTableHTML } from './export';
import { fmtPrintDate, fmtPrintQAR } from './print';

export type InvoicePrintLine = SalesInvoiceItem & { description: string; description_ar: string | null };
export type InvoicePrintData = SalesInvoice & { currency: string };
const escape = (value: unknown) => String(value ?? '—').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');

export function buildInvoicePrint(invoice: InvoicePrintData, lines: InvoicePrintLine[], company: CompanySettings | null, lang: 'ar'|'en'): string {
  const ar=lang==='ar';
  const label=(a:string,b:string)=>ar?a:b;
  const money=(amount:number)=>invoice.currency==='QAR'?fmtPrintQAR(amount):escape(invoice.currency)+' '+Number(amount).toLocaleString('en',{minimumFractionDigits:2,maximumFractionDigits:2});
  const state=invoice.status==='confirmed'?(invoice.amount_due<=0?label('مدفوعة','Paid'):invoice.amount_paid>0?label('مدفوعة جزئيًا','Partially paid'):label('غير مدفوعة','Unpaid')):invoice.status==='draft'?label('مسودة – ليست فاتورة صادرة','Draft – not issued'):label('ملغاة / مؤرشفة','Cancelled / archived');
  const customer=ar?(invoice.customers?.name_ar||invoice.customer_name):(invoice.customer_name||invoice.customers?.name);
  const rows:(string|number)[][]=lines.map(i=>[escape(ar?i.description_ar||i.description:i.description),i.quantity,money(i.unit_price),i.discount_pct+'%',money(i.line_total)]);
  rows.push([label('الإجمالي الفرعي','Subtotal'),'','','',money(invoice.subtotal)]);
  if(Number(invoice.vat_amount)!==0)rows.push([label('الضريبة المسجلة','Recorded tax'),'','','',money(invoice.vat_amount)]);
  rows.push([label('إجمالي الفاتورة','Invoice total'),'','','',money(invoice.total_amount)],[label('المدفوع','Paid'),'','','',money(invoice.amount_paid)]);
  const html=buildTableHTML({
    title:label('فاتورة مبيعات','Sales invoice'),
    subtitle:escape(invoice.invoice_number)+' · '+escape(state)+'<div>'+label('العميل: ','Customer: ')+escape(customer)+'</div><div>'+label('الإصدار: ','Issued: ')+escape(fmtPrintDate(invoice.issue_date))+' · '+label('الاستحقاق: ','Due: ')+escape(fmtPrintDate(invoice.due_date))+'</div>',
    headers:[label('الصنف','Item'),label('الكمية','Quantity'),label('سعر الوحدة','Unit price'),label('الخصم','Discount'),label('المبلغ','Amount')],
    rows,totalsRow:[label('الرصيد المستحق','Balance due'),'','','',money(invoice.amount_due)],
    companyName:escape(getCompanyDisplayName(company,lang)),lang
  });
  const logo=new URL('/logo-en.png',window.location.origin).href;
  return html.replace('<div class="brand">','<img src="'+escape(logo)+'" alt="CARZIX" style="width:140px;height:auto;margin-bottom:8px;display:block"><div class="brand">');
}
