import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';

describe('CARZIX SheetJS Excel compatibility', () => {
  const stock = [
    { SKU: '00123', Warehouse: 'مخزن الدوحة', Product: 'شامبو', 'Current quantity': 12, 'Counted quantity': '', 'Current unit cost QAR': 3.75 },
    { SKU: 'A-002', Warehouse: 'Doha', Product: 'Wax', 'Current quantity': 0, 'Counted quantity': 0, 'Current unit cost QAR': 20.5 },
  ];

  it.each(['xlsx', 'biff8'] as const)('round-trips the stock-count/purchase import format (%s)', (bookType) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stock), 'Stock count');
    const data = XLSX.write(wb, { bookType, type: 'array' });
    const parsed = XLSX.read(data);
    expect(XLSX.utils.sheet_to_json(parsed.Sheets[parsed.SheetNames[0]], { defval: '' })).toEqual(stock);
  });

  it('preserves Arabic/English headers, SKU strings, zero and decimals in data table exports', () => {
    const rows = [['الصنف', 'SKU', 'Quantity', 'QAR'], ['شامبو', '00123', 0, 18.75], ['Wax', 'A-002', 12, 1.5]];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Data');
    const parsed = XLSX.read(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
    expect(XLSX.utils.sheet_to_json(parsed.Sheets.Data, { header: 1 })).toEqual(rows);
  });

  it('reads the purchase-order template and rows from CSV', () => {
    const csv = 'SKU,Quantity,Unit cost\n00123,12,18.75\nA-002,0,1.5';
    const data = new TextEncoder().encode(csv);
    const wb = XLSX.read(data, { type: 'array' });
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(wb.Sheets[wb.SheetNames[0]], { header: 1 });
    expect(rows[0]).toEqual(['SKU', 'Quantity', 'Unit cost']);
    expect(rows[1].slice(1)).toEqual([12, 18.75]);
    expect(rows[2]).toEqual(['A-002', 0, 1.5]);
  });
});
