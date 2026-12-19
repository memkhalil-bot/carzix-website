import type { Customer, PriceTier, VariantPrice } from '../api/types';
export type DatedPrice = VariantPrice & { effective_from: string; effective_to: string | null };
export function customerPriceTier(customer: Pick<Customer, 'price_tier_id' | 'is_active'> | undefined, tiers: PriceTier[]) {
  if (!customer?.is_active) return undefined;
  return tiers.find(t => t.is_active !== false && (customer.price_tier_id ? t.id === customer.price_tier_id : t.is_default));
}
export function effectiveQarPrice(prices: DatedPrice[], variantId: string, tierId?: string, date = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Qatar',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())) {
  if (!variantId || !tierId) return undefined;
  const price = prices.filter(p => p.currency === 'QAR' && p.variant_id === variantId && p.price_tier_id === tierId && p.is_approved && p.effective_from <= date && (!p.effective_to || p.effective_to >= date)).sort((a,b) => b.effective_from.localeCompare(a.effective_from))[0];
  const amount = Number(price?.unit_price);
  return Number.isFinite(amount) && amount > 0 ? amount : undefined;
}
export function validSaleLine(quantity: number, unitPrice: number, discount: number) {
  return Number.isFinite(quantity) && quantity > 0 && quantity <= 999999999 && Math.abs(quantity * 1000 - Math.round(quantity * 1000)) < 0.00001 &&
    Number.isFinite(unitPrice) && unitPrice > 0 && Number.isFinite(discount) && discount >= 0 && discount <= 100 &&
    Math.abs(discount * 100 - Math.round(discount * 100)) < 0.00001;
}
