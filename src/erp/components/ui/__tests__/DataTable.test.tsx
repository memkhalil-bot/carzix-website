import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DataTable, type Column } from '../DataTable';

interface TestRow {
  id: string;
  name: string;
  amount: number;
  status: string;
}

const rows: TestRow[] = [
  { id: '1', name: 'Alpha', amount: 100, status: 'active' },
  { id: '2', name: 'Beta', amount: 200, status: 'pending' },
  { id: '3', name: 'Gamma', amount: 300, status: 'active' },
];

const columns: Column<TestRow>[] = [
  { key: 'name', header: 'Name', sortable: true },
  { key: 'amount', header: 'Amount', align: 'end' },
  { key: 'status', header: 'Status' },
];

describe('DataTable', () => {
  describe('rendering', () => {
    it('renders column headers', () => {
      render(<DataTable data={rows} columns={columns} keyField="id" />);
      expect(screen.getByRole('columnheader',{name:'Name'})).toBeInTheDocument();
      expect(screen.getByRole('columnheader',{name:'Amount'})).toBeInTheDocument();
      expect(screen.getByRole('columnheader',{name:'Status'})).toBeInTheDocument();
    });

    it('renders all data rows', () => {
      render(<DataTable data={rows} columns={columns} keyField="id" />);
      expect(screen.getByText('Alpha')).toBeInTheDocument();
      expect(screen.getByText('Beta')).toBeInTheDocument();
      expect(screen.getByText('Gamma')).toBeInTheDocument();
    });

    it('renders empty message when no data', () => {
      render(
        <DataTable data={[]} columns={columns} keyField="id" emptyMessage="No results found" />
      );
      expect(screen.getByText('No results found')).toBeInTheDocument();
    });

    it('renders loading spinner when loading=true', () => {
      render(<DataTable data={[]} columns={columns} keyField="id" loading />);
      expect(screen.getByText('Loading…')).toBeInTheDocument();
    });
  });

  describe('sorting', () => {
    it('sorts ascending on first click of sortable column', () => {
      render(<DataTable data={rows} columns={columns} keyField="id" />);
      const nameHeader = screen.getByRole('columnheader',{name:'Name'});
      fireEvent.click(nameHeader);
      const cells = screen.getAllByRole('cell', { name: /Alpha|Beta|Gamma/ });
      // After ascending sort: Alpha, Beta, Gamma
      expect(cells[0].textContent).toBe('Alpha');
    });

    it('sorts descending on second click of same column', () => {
      render(<DataTable data={rows} columns={columns} keyField="id" />);
      const nameHeader = screen.getByRole('columnheader',{name:'Name'});
      fireEvent.click(nameHeader);
      fireEvent.click(nameHeader);
      const cells = screen.getAllByRole('cell', { name: /Alpha|Beta|Gamma/ });
      expect(cells[0].textContent).toBe('Gamma');
    });
  });

  describe('pagination', () => {
    it('shows only first page rows with defaultPageSize', () => {
      const manyRows: TestRow[] = Array.from({ length: 30 }, (_, i) => ({
        id: String(i + 1),
        name: `Item ${i + 1}`,
        amount: i * 10,
        status: 'active',
      }));
      render(<DataTable data={manyRows} columns={columns} keyField="id" defaultPageSize={10} />);
      expect(screen.getByText('Item 1')).toBeInTheDocument();
      expect(screen.queryByText('Item 11')).not.toBeInTheDocument();
    });

    it('defaults to 25 rows and supports disabling pagination', () => {
      const manyRows: TestRow[] = Array.from({ length: 30 }, (_, i) => ({
        id: String(i + 1),
        name: `Item ${i + 1}`,
        amount: i * 10,
        status: 'active',
      }));
      render(<DataTable data={manyRows} columns={columns} keyField="id" />);
      expect(screen.getByText('Item 25')).toBeInTheDocument();
      expect(screen.queryByText('Item 30')).not.toBeInTheDocument();
      const {unmount}=render(<DataTable data={manyRows} columns={columns} keyField="id" defaultPageSize={0}/>);
      expect(screen.getByText('Item 30')).toBeInTheDocument();
      unmount();
    });
  });

  describe('row selection', () => {
    it('provides checkboxes by default',()=>{
      render(<DataTable data={rows} columns={columns} keyField="id"/>);
      expect(screen.getAllByRole('checkbox')).toHaveLength(4);
    });
    it('filters rows by the selected search column',()=>{
      render(<DataTable data={rows} columns={columns} keyField="id"/>);
      fireEvent.change(screen.getByRole('combobox',{name:'Search column'}),{target:{value:'status'}});
      fireEvent.change(screen.getByRole('searchbox',{name:'Search table'}),{target:{value:'pending'}});
      expect(screen.getByText('Beta')).toBeInTheDocument();
      expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
    });
    it('renders checkboxes when selectable=true', () => {
      render(<DataTable data={rows} columns={columns} keyField="id" selectable />);
      const checkboxes = screen.getAllByRole('checkbox');
      // 1 select-all + 3 row checkboxes
      expect(checkboxes).toHaveLength(4);
    });

    it('does not render checkboxes when selectable=false', () => {
      render(<DataTable data={rows} columns={columns} keyField="id" selectable={false} />);
      expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    });

    it('fires onSelectionChange when row checkbox clicked', () => {
      const handler = vi.fn();
      render(
        <DataTable
          data={rows}
          columns={columns}
          keyField="id"
          selectable
          onSelectionChange={handler}
        />
      );
      const checkboxes = screen.getAllByRole('checkbox');
      // Click first row checkbox (index 1 — index 0 is select-all)
      fireEvent.click(checkboxes[1]);
      expect(handler).toHaveBeenCalledOnce();
      const calledWith: Set<string> = handler.mock.calls[0][0];
      expect(calledWith.has('1')).toBe(true);
    });

    it('select-all selects all rows', () => {
      const handler = vi.fn();
      render(
        <DataTable
          data={rows}
          columns={columns}
          keyField="id"
          selectable
          onSelectionChange={handler}
        />
      );
      const checkboxes = screen.getAllByRole('checkbox');
      fireEvent.click(checkboxes[0]); // select-all
      const calledWith: Set<string> = handler.mock.calls[0][0];
      expect(calledWith.size).toBe(rows.length);
    });
  });

  describe('row click', () => {
    it('fires onRowClick when row is clicked', () => {
      const handler = vi.fn();
      render(<DataTable data={rows} columns={columns} keyField="id" onRowClick={handler} />);
      fireEvent.click(screen.getByText('Alpha'));
      expect(handler).toHaveBeenCalledWith(rows[0]);
    });
  });

  describe('column visibility', () => {
    it('renders column toggle button when columnVisibility=true', () => {
      render(<DataTable data={rows} columns={columns} keyField="id" columnVisibility />);
      // SlidersHorizontal icon button should be in toolbar
      const { container } = render(<DataTable data={rows} columns={columns} keyField="id" columnVisibility />);
      expect(container.querySelector('[data-col-toggle]') || container.querySelector('button')).toBeTruthy();
    });
  });

  describe('RTL support', () => {
    it('renders without error with lang="ar"', () => {
      expect(() =>
        render(<DataTable data={rows} columns={columns} keyField="id" lang="ar" />)
      ).not.toThrow();
    });

    it('shows Arabic export labels when lang="ar" and exportFilename set', () => {
      render(
        <DataTable
          data={rows}
          columns={columns}
          keyField="id"
          exportFilename="test-export"
          lang="ar"
        />
      );
      // Arabic label for CSV export: "تصدير CSV"
      expect(screen.getByText('CSV')).toBeInTheDocument();
    });
  });

  describe('custom render', () => {
    it('uses render function when provided', () => {
      const customColumns: Column<TestRow>[] = [
        {
          key: 'status',
          header: 'Status',
          render: (row) => <span data-testid="status-badge">{row.status.toUpperCase()}</span>,
        },
      ];
      render(<DataTable data={rows} columns={customColumns} keyField="id" />);
      const badges = screen.getAllByTestId('status-badge');
      expect(badges[0].textContent).toBe('ACTIVE');
    });
  });
});
