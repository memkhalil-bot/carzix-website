// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {buildQuotationPrintHtml} from '../quotationPrint';
const company={company_name:'Legal trading company',logo_url:'https://carzix.qa/custom.png',letterhead_url:'https://carzix.qa/header.png',stamp_url:'https://carzix.qa/stamp.png',signature_url:'https://carzix.qa/sig.png'};
it('prints the legal identity and configured header without approving draft quotations',()=>{
 const html=buildQuotationPrintHtml({quotation:{quotation_number:'Q-001',status:'draft',created_at:'2026-12-28',subtotal:10,total_amount:10},company,lang:'en'});
 expect(html).toContain('Legal trading company');
 expect(html).toContain(company.logo_url);
 expect(html).toContain(company.letterhead_url);
 expect(html).not.toContain(company.stamp_url);
 expect(html).not.toContain(company.signature_url);
});
