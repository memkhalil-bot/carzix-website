import { describe, expect, it } from 'vitest';
import { orderTableColumns, type Column } from '../../components/ui/DataTable';

type Row = { sku: string; product_name: string; qty: number; id: string };
const cols: Column<Row>[] = [
  { key: 'sku', header: 'SKU' },
  { key: 'actions', header: 'الإجراءات' },
  { key: 'product_name', header: 'المنتج', pinned: true },
  { key: 'qty', header: 'Quantity' },
];
describe('ERP table columns', () => {
  it('pins product at reading start and actions at end', () => {
    expect(orderTableColumns(cols,new Set()).map(c=>c.key)).toEqual(['product_name','sku','qty','actions']);
  });
  it('pins another visible identity when product is hidden', () => {
    expect(orderTableColumns(cols,new Set(['product_name'])).map(c=>c.key)).toEqual(['sku','qty','actions']);
  });
  it('recognizes legacy id action column by its header', () => {
    const legacy: Column<Row>[] = [{key:'id',header:'Actions',render:()=>null},{key:'qty',header:'Qty'},{key:'sku',header:'SKU'}];
    expect(orderTableColumns(legacy,new Set()).map(c=>c.key)).toEqual(['sku','qty','id']);
  });
});
