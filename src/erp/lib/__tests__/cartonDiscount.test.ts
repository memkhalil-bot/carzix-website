import { describe,expect,it } from 'vitest';
import {calculateCartonPolicy,cartonPolicyForCount,validCartonSize} from '../cartonDiscount';
describe('carton policy',()=>{
 it.each([[1,0],[5,0],[6,5],[10,5],[11,8],[20,8],[21,12],[50,12],[51,15],[100,15],[101,18]])('matches %i cartons to %i percent',(n,p)=>expect(cartonPolicyForCount(n)?.discount).toBe(p));
 it('totals full cartons across different SKUs and merges repeated SKU lines',()=>expect(calculateCartonPolicy([{variant_id:'a',quantity:7},{variant_id:'a',quantity:5},{variant_id:'b',quantity:8}],[{id:'a',units_per_carton:3},{id:'b',units_per_carton:4}])).toMatchObject({cartons:6,ready:true,tier:{discount:5}}));
 it('does not guess missing packaging',()=>expect(calculateCartonPolicy([{variant_id:'a',quantity:12}],[{id:'a'}])).toMatchObject({ready:false,missing:['a']}));
 it('rejects malformed carton counts',()=>{for(const n of [0,-1,1.1,10001,null,'12'])expect(validCartonSize(n)).toBe(false);});
});