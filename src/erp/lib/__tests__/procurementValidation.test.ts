import { describe, expect, it } from 'vitest';
import { remainingPurchaseQuantity, canSettleSupplierInvoice, validSupplierPayment, supplierPaymentRate, procurementError } from '../procurementValidation';

describe('procurement integrity', () => {
  it('does not invent an extra unit for a fully received purchase order', () => {
    expect(remainingPurchaseQuantity(5, 5)).toBe(0);
    expect(remainingPurchaseQuantity(5, 7)).toBe(0);
    expect(remainingPurchaseQuantity(5, 2)).toBe(3);
  });
  it('allows partial and final payments, rejects zero, excessive, invalid and over-precision amounts', () => {
    expect(validSupplierPayment(20, 50)).toBe(true);
    expect(validSupplierPayment(50, 50)).toBe(true);
    for (const amount of [0, -1, 51, Infinity, NaN, 0.0001]) expect(validSupplierPayment(amount, 50)).toBe(false);
  });
  it('only settles a posted, outstanding supplier invoice', () => {
    const invoice = { total_amount: 50, amount_paid: 20, journal_entry_id: 'journal', status: 'partially_paid' };
    expect(canSettleSupplierInvoice(invoice)).toBe(true);
    expect(canSettleSupplierInvoice({...invoice, status: 'draft'})).toBe(false);
    expect(canSettleSupplierInvoice({...invoice, journal_entry_id: null})).toBe(false);
    expect(canSettleSupplierInvoice({...invoice, amount_paid: 50})).toBe(false);
  });
  it('never converts QAR payments as though they were USD', () => {
    expect(supplierPaymentRate('QAR', 3.64)).toBe(1);
    expect(supplierPaymentRate('USD', 3.64)).toBe(3.64);
  });
  it('translates known server errors without leaking raw database messages', () => {
    expect(procurementError({message: 'GRN_UNLINKED_PRODUCT'}, true)).toContain('المخزون');
    expect(procurementError({message: 'postgres schema error'}, false)).not.toContain('postgres');
  });
});
