// @vitest-environment jsdom
import {describe,it,expect} from 'vitest';
import {buildInvoicePrint, type InvoicePrintData, type InvoicePrintLine} from '../invoicePrint';

const invoice:InvoicePrintData={id:'id',invoice_number:'INV-001',customer_id:'c',customer_name:'<script>bad</script>',status:'confirmed',issue_date:'2026-12-19',due_date:'2026-12-19',subtotal:60,vat_amount:0,total_amount:60,amount_paid:20,amount_due:40,order_id:null,dn_id:null,created_at:'2026-12-19',currency:'QAR'};
const lines:InvoicePrintLine[]=[{id:'l',invoice_id:'id',variant_id:'v',description:'Cleaner <b>',description_ar:'منظف',quantity:2,unit_price:30,discount_pct:0,line_total:60}];
describe('invoice printing',()=>{
  it('prints saved product, totals and payment status, not a receipt',()=>{
    const html=buildInvoicePrint(invoice,lines,null,'en');
    expect(html).toContain('Partially paid');
    expect(html).toContain('Cleaner &lt;b&gt;');
    expect(html).toContain('QAR 40.00');
    expect(html).toContain('QAR 20.00');
    expect(html).toContain('logo-en.png');
    expect(html).not.toContain('<script>bad</script>');
    expect(html).not.toContain('Recorded tax');
  });
  it('marks draft clearly and preserves prior recorded taxes',()=>{
    const html=buildInvoicePrint({...invoice,status:'draft',vat_amount:3},lines,null,'ar');
    expect(html).toContain('مسودة');
    expect(html).toContain('الضريبة المسجلة');
    expect(html).toContain('منظف');
    expect(html).toContain('٣٫٠٠');
  });
});
it('uses the saved company identity and images without accepting executable image URLs',()=>{
 const html=buildInvoicePrint(invoice,lines,{legal_name_en:'Doha International Trading',legal_name_ar:'الدوحة العالمية',logo_url:'https://carzix.qa/logo-custom.png',letterhead_url:'https://carzix.qa/letterhead.png'},'en');
 expect(html).toContain('Doha International Trading');
 expect(html).toContain('https://carzix.qa/logo-custom.png');
 expect(html).toContain('https://carzix.qa/letterhead.png');
 const invalid=buildInvoicePrint(invoice,lines,{legal_name_en:'CARZIX',legal_name_ar:'كارزيكس',logo_url:'javascript:alert(1)'},'en');
 expect(invalid).not.toContain('javascript:alert(1)');
});
