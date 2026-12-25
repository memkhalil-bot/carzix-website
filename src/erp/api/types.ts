// Shared domain types used across API modules

export type DocumentStatus = 'draft' | 'confirmed' | 'cancelled' | 'archived';
export type ApprovalStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'cancelled';
export type PaymentSubStatus = 'pending' | 'verified' | 'approved' | 'rejected' | 'voided';
export type PaymentMethod = 'bank_transfer' | 'cheque' | 'cash' | 'card' | 'pos';
export type CurrencyCode = 'QAR' | 'USD' | 'EUR' | 'GBP';
export type InventoryTxnType = 'purchase' | 'sale' | 'adjustment' | 'return' | 'opening_balance' | 'transfer';
export type CreditNoteReasonCode = 'return' | 'price_correction' | 'damaged_goods' | 'billing_error' | 'discount_adjustment' | 'other';

export interface Category { id: string; name: string; name_ar: string | null; }

export interface Product {
  id: string; sku: string; name: string; name_ar: string | null;
  image_url?: string | null;
  features: string[]; is_published: boolean; category_id: string | null;
  status: string; created_at: string;
  product_categories?: Category;
  product_variants?: ProductVariant[];
}

export interface ProductVariant {
  id: string; product_id: string; size: string;
  sku: string;
  units_per_carton?: number | null;
  products?: Product;
}

export interface ProductImage {
  id: string; product_id: string; url: string; is_primary: boolean; sort_order: number;
}

export interface PriceTier { id: string; name: string; name_ar?: string | null; is_default: boolean; is_active?: boolean; }

export interface VariantPrice {
  id: string; variant_id: string; price_tier_id: string;
  unit_price: number; currency: CurrencyCode; is_approved: boolean;
  price_tiers?: PriceTier;
}

export interface Inventory {
  id: string; variant_id: string; warehouse_id: string;
  quantity_on_hand: number; quantity_reserved: number;
  minimum_stock: number; average_cost_usd: number;
  product_variants?: ProductVariant & { products?: Product };
  warehouses?: { id: string; name: string; code: string };
}

export interface Customer {
  customer_contacts?: { id: string; full_name: string; phone: string | null; email: string | null; is_primary: boolean }[];
  id: string; customer_number: string; name: string; name_ar: string | null;
  type: string;
  cr_number: string | null; vat_number: string | null;
  phone: string | null; email: string | null;
  address_line1: string | null; address_line2: string | null;
  city: string | null; country: string | null;
  credit_limit: number;
  payment_terms: number;
  price_tier_id: string | null;
  is_active: boolean;
  notes: string | null;
  created_at: string;
}

export interface Supplier {
  id: string; supplier_number: string; name: string; name_ar: string | null;
  country: string | null; contact_name: string | null;
  phone: string | null; email: string | null;
  payment_terms: number; currency: CurrencyCode;
  is_active: boolean;
  notes: string | null;
  created_at: string;
}

export interface PurchaseOrder {
  id: string; po_number: string; supplier_id: string;
  status: string; order_date: string; expected_date: string | null;
  currency: CurrencyCode; total_usd: number; created_at: string;
  suppliers?: Supplier;
  purchase_order_lines?: PurchaseOrderLine[];
}

export interface PurchaseOrderLine {
  id: string; po_id: string; variant_id: string;
  quantity: number; unit_cost_usd: number; line_total_usd: number;
  product_variants?: ProductVariant & { products?: Product };
}

export interface GoodsReceipt {
  id: string; grn_number: string; po_id: string | null; warehouse_id: string;
  receipt_date: string; notes: string | null; created_at: string;
  purchase_orders?: PurchaseOrder;
  goods_receipt_lines?: GoodsReceiptLine[];
}

export interface GoodsReceiptLine {
  id: string; grn_id: string; variant_id: string;
  quantity_received: number; unit_cost_usd: number;
  product_variants?: ProductVariant & { products?: Product };
}

export interface Quotation {
  id: string; quotation_number: string; customer_id: string;
  status: ApprovalStatus; expiry_date: string | null;
  subtotal: number; total_amount: number; notes: string | null; created_at: string;
  customers?: Customer;
}

export interface SalesOrder {
  id: string; order_number: string; customer_id: string;
  quotation_id: string | null; status: string;
  order_date: string; expected_delivery: string | null; notes: string | null;
  subtotal: number; total_amount: number; created_at: string;
  customers?: Customer;
  sales_order_items?: SalesOrderItem[];
}

export interface SalesOrderItem {
  id: string; order_id: string; variant_id: string;
  quantity_ordered: number; unit_price: number; discount_pct: number; line_total: number;
}

export interface SalesInvoice {
  id: string; invoice_number: string; customer_id: string; customer_name: string;
  status: DocumentStatus; issue_date: string; due_date: string;
  subtotal: number; vat_amount: number; total_amount: number;
  amount_paid: number; amount_due: number;
  order_id: string | null; dn_id: string | null; created_at: string;
  customers?: Customer;
}

export interface SalesInvoiceItem {
  id: string; invoice_id: string; variant_id: string;
  quantity: number; unit_price: number; discount_pct: number; line_total: number;
}

export interface DeliveryNote {
  id: string; dn_number: string; customer_name: string;
  customer_id: string | null; order_id: string | null; warehouse_id: string;
  dispatch_date: string; status: string;
  shipping_address: string | null; notes: string | null; created_at: string;
  customers?: Customer;
}

export interface SupplierInvoice {
  id: string; si_number: string; supplier_id: string;
  grn_id: string | null; po_id: string | null; status: string;
  invoice_date: string; due_date: string | null;
  amount_usd: number; amount_qar: number; exchange_rate: number;
  amount_paid: number; amount_due: number;
  notes: string | null; created_at: string;
  suppliers?: Supplier;
}

export interface Expense {
  id: string; expense_number: string; category_id: string;
  description: string; amount: number; amount_qar: number;
  currency: CurrencyCode; exchange_rate: number;
  expense_date: string; receipt_url: string | null; reference: string | null;
  status: ApprovalStatus;
  approved_by: string | null; created_at: string;
  expense_categories?: { id: string; name: string; name_ar: string | null };
}

export interface ExpenseCategory { id: string; name: string; name_ar: string | null; }

export interface CreditNote {
  id: string; cn_number: string; customer_id: string; customer_name: string;
  invoice_id: string | null; reason_code: CreditNoteReasonCode; reason_detail: string | null;
  total_amount: number; amount_applied: number; amount_remaining: number;
  status: DocumentStatus; issue_date: string;
  created_at: string;
  customers?: Customer;
}

export interface PaymentSubmission {
  id: string; reference_number?: string;
  invoice_id: string | null; si_id: string | null;
  amount: number; currency: CurrencyCode; exchange_rate: number;
  method: PaymentMethod; payment_date: string;
  bank_reference: string | null; evidence_url: string | null;
  bank_name?: string | null; cheque_date?: string | null; payment_rail?: string | null; request_id?: string | null;
  posted_payment_id?: string | null; rejection_reason?: string | null;
  notes: string | null; status: PaymentSubStatus;
  submitted_by: string; verified_by: string | null; verified_at: string | null;
  approved_by: string | null; approved_at: string | null;
  created_at: string;
}

export interface LandedCost {
  id: string; lc_number: string; grn_id: string;
  description: string;
  freight_amount_usd: number; customs_amount_usd: number;
  insurance_amount_usd: number; other_amount_usd: number;
  total_amount_usd: number; allocation_method: string; status: DocumentStatus; notes: string | null;
  created_at: string; goods_receipts?: GoodsReceipt;
}

export interface JournalEntry {
  id: string; entry_number: string; status: DocumentStatus;
  entry_date: string; description: string;
  reference: string | null;
  total_debit: number; total_credit: number;
  created_at: string;
  journal_lines?: JournalLine[];
  employees?: { full_name: string };
}

export interface JournalLine {
  id: string; entry_id: string; account_id: string;
  debit_amount: number; credit_amount: number;
  description: string | null;
  chart_of_accounts?: { code: string; name: string; name_ar: string | null };
}

export interface ChartAccount {
  id: string; code: string; name: string; name_ar: string | null;
  account_type: string; parent_id: string | null;
  is_control: boolean; is_active: boolean;
}

export interface PermissionOverride {
  id: string; employee_id: string; resource: string; action: string; is_granted: boolean;
  created_at: string;
}

export interface FinancialLimit {
  id: string; employee_id: string; category: string;
  max_amount_qar: number; requires_approval_above: number | null;
  created_at: string;
}

export interface Employee {
  id: string; auth_user_id: string | null; employee_number: string;
  full_name: string; email: string;
  status: 'active' | 'invited' | 'suspended' | 'terminated';
  created_at: string;
}

export interface ProductRequest {
  id: string; requester_name: string | null; requester_email: string | null;
  product_name: string | null; notes: string | null;
  request_number: string; requester_phone: string | null; requester_whatsapp: string | null;
  quantity: number | null; company: string | null; city: string | null; business_type: string | null;
  converted_to_quotation_id: string | null;
  status: string; created_at: string;
}

export interface ContactMessage {
  id: string; name: string; email: string | null;
  subject: string | null; message: string; phone: string | null;
  is_read: boolean; created_at: string;
}
