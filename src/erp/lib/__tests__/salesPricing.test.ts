import { describe, it, expect } from 'vitest';
import { customerPriceTier, effectiveQarPrice, validSaleLine, type DatedPrice } from '../salesPricing';
const tiers=[{id:'retail',name:'Retail',is_default:true,is_active:true},{id:'b2b',name:'B2B',is_default:false,is_active:true}];
const price=(overrides:Partial<DatedPrice>={}):DatedPrice=>({id:'p',variant_id:'sku',price_tier_id:'b2b',unit_price:66,currency:'QAR',is_approved:true,effective_from:'2026-12-01',effective_to:null,...overrides});
describe('sales price selection',()=>{
  it('respects a customer-specific price tier',()=>expect(customerPriceTier({price_tier_id:'b2b',is_active:true},tiers)?.id).toBe('b2b'));
  it('uses default only when no tier is assigned',()=>{expect(customerPriceTier({price_tier_id:null,is_active:true},tiers)?.id).toBe('retail');expect(customerPriceTier({price_tier_id:'missing',is_active:true},tiers)).toBeUndefined();});
  it('rejects inactive customers',()=>expect(customerPriceTier({price_tier_id:'b2b',is_active:false},tiers)).toBeUndefined());
  it('does not leak prices across customer tiers',()=>expect(effectiveQarPrice([price()],'sku','retail','2026-12-19')).toBeUndefined());
  it('ignores draft, future, expired and non-QAR prices',()=>expect(effectiveQarPrice([price({is_approved:false}),price({effective_from:'2026-12-20'}),price({effective_to:'2026-12-18'}),price({currency:'USD'})],'sku','b2b','2026-12-19')).toBeUndefined());
  it('returns the latest approved applicable price',()=>expect(effectiveQarPrice([price(),price({id:'p2',effective_from:'2026-12-19',unit_price:67})],'sku','b2b','2026-12-19')).toBe(67));
  it('validates quantity, positive price and discount',()=>{expect(validSaleLine(1,66,5)).toBe(true);expect(validSaleLine(0,66,5)).toBe(false);expect(validSaleLine(1,0,5)).toBe(false);expect(validSaleLine(1,66,101)).toBe(false);expect(validSaleLine(1,66,1.234)).toBe(false);});
});
