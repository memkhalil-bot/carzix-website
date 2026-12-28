/** Validate receipt/settlement inputs before contacting the database.
 *  The RPC repeats these checks; this is only for actionable UI feedback. */
export function remainingPurchaseQuantity(ordered: number, received: number): number {
  return Math.max(0, Number(ordered) - Number(received));
}

export function canSettleSupplierInvoice(invoice: {
  status: string; journal_entry_id?: string | null; amount_paid: number; total_amount: number;
}): boolean {
  return ['received','approved','partially_paid','overdue'].includes(invoice.status)
    && Boolean(invoice.journal_entry_id) && Number(invoice.total_amount) > Number(invoice.amount_paid);
}

export function validSupplierPayment(amount: number, outstanding: number): boolean {
  return Number.isFinite(amount) && Number.isFinite(outstanding) && amount > 0
    && amount <= outstanding && Number(amount.toFixed(3)) === amount;
}

export function supplierPaymentRate(currency: string, rate: number): number {
  return currency === 'QAR' ? 1 : Number(rate);
}

export function procurementError(error: unknown, ar: boolean): string {
  const message = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : String(error);
  const codes: Record<string, [string, string]> = {
    GRN_UNLINKED_PRODUCT: ['اربط جميع أصناف الاستلام بمنتجات المخزون قبل الاعتماد.', 'Link every receipt line to a stock item before confirmation.'],
    GRN_EXISTING_SUPPLIER_INVOICE: ['يوجد بالفعل فاتورة مورد لهذا الاستلام. يلزم مراجعتها قبل الاعتماد لمنع التكرار.', 'A supplier invoice already exists for this receipt. Reconcile it before confirmation.'],
    GRN_PO_LINE_MISMATCH: ['راجع مطابقة الصنف والتكلفة مع أمر الشراء.', 'Match the product and cost to the purchase order line.'],
    GRN_EXCEEDS_ORDER_QUANTITY: ['الكمية تتجاوز المتبقي في أمر الشراء.', 'Receipt quantity exceeds the outstanding purchase order quantity.'],
    GRN_PO_CURRENCY_UNSUPPORTED: ['هذا الاستلام يحتاج مراجعة تحويل تكلفة أمر الشراء إلى الدولار.', 'Review the conversion of the purchase order cost to USD before receiving.'],
    GRN_EXCHANGE_RATE_REVIEW_REQUIRED: ['سعر الصرف التاريخي مختلف عن السعر الحالي. يلزم مراجعة الحسابات قبل الاعتماد.', 'The historical exchange rate differs from the current rate. Review before confirmation.'],
    GRN_SUPPLIER_WAREHOUSE_REQUIRED: ['حدد المورد والمخزن قبل الاعتماد.', 'Select the supplier and warehouse before confirmation.'],
    GRN_INVALID_PURCHASE_ORDER: ['راجع حالة أمر الشراء والمورد المرتبط.', 'Review the purchase order status and supplier.'],
    SUPPLIER_PAYMENT_INVOICE_NOT_POSTED: ['الفاتورة غير مرحلة محاسبيًا. الدفعة المقدمة تحتاج مسارها المستقل.', 'The invoice is not posted. An advance requires a separate workflow.'],
    SUPPLIER_PAYMENT_EXCEEDS_DUE: ['المبلغ أكبر من الرصيد المستحق.', 'Payment exceeds the outstanding balance.'],
    SUPPLIER_PAYMENT_CURRENCY_REVIEW_REQUIRED: ['راجع عملة الفاتورة وسعر صرف الدفعة.', 'Review the invoice currency and payment exchange rate.'],
    SUPPLIER_PAYMENT_INVALID: ['راجع المبلغ وتاريخ وطريقة الدفع.', 'Review the amount, date and payment method.'],
    SUPPLIER_PAYMENT_KEY_CONFLICT: ['تم استخدام مرجع هذه العملية من قبل؛ راجع سجل الدفعات.', 'This request reference has already been used; review payment history.'],
  };
  for (const [code, labels] of Object.entries(codes)) {
    if (message.includes(code)) return labels[ar ? 0 : 1];
  }
  return ar ? 'تعذر إتمام العملية. راجع البيانات والصلاحيات وحاول مرة أخرى.' : 'The operation could not be completed. Review the details and permissions, then try again.';
}
