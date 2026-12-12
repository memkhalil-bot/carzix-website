import { describe, it, expect } from 'vitest';
import { buildTableHTML } from '../export';

// exportCsv triggers DOM + URL.createObjectURL — test separately via integration
describe('buildTableHTML', () => {
  it('generates a table with correct headers', () => {
    const html = buildTableHTML({
      title: 'Test Report',
      headers: ['Name', 'Amount'],
      rows: [['Item A', '100.00']],
    });
    expect(html).toContain('<th>Name</th>');
    expect(html).toContain('<th>Amount</th>');
  });

  it('renders data rows', () => {
    const html = buildTableHTML({
      title: 'Sales',
      headers: ['Invoice', 'Total'],
      rows: [
        ['INV-001', 'QAR 500.00'],
        ['INV-002', 'QAR 1,200.00'],
      ],
    });
    expect(html).toContain('INV-001');
    expect(html).toContain('INV-002');
    expect(html).toContain('QAR 500.00');
  });

  it('renders totals row in bold when provided', () => {
    const html = buildTableHTML({
      title: 'Report',
      headers: ['Item', 'Amount'],
      rows: [['A', '100']],
      totalsRow: ['Total', '100'],
    });
    expect(html).toContain('class="total-row"');
    expect(html).toContain('<strong>Total</strong>');
  });

  it('omits totals row when not provided', () => {
    const html = buildTableHTML({
      title: 'Report',
      headers: ['Item'],
      rows: [['A']],
    });
    expect(html).not.toContain('total-row');
  });

  it('renders subtitle when provided', () => {
    const html = buildTableHTML({
      title: 'Invoice',
      subtitle: 'INV-2024-001',
      headers: ['Item'],
      rows: [],
    });
    expect(html).toContain('INV-2024-001');
  });

  it('renders — for null cells', () => {
    const html = buildTableHTML({
      title: 'Test',
      headers: ['Col'],
      rows: [[null]],
    });
    expect(html).toContain('<td>—</td>');
  });

  it('contains CARZIX brand in header', () => {
    const html = buildTableHTML({ title: 'T', headers: [], rows: [] });
    expect(html).toContain('CARZIX');
  });
});
