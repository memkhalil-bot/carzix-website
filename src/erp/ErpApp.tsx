import { ShipmentRegistry } from './pages/procurement/ShipmentRegistry';
import { Component, type ReactNode } from 'react';
import { Switch, Route, Redirect, Link, useLocation } from 'wouter';
import { LangProvider, useLang } from './contexts/LangContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { canAccessPath, homeForRoles } from './lib/roleAccess';
import { PermissionGuard } from './components/PermissionGuard';
import { ErpLogin } from './pages/Login';
import { ErpInviteAccept } from './pages/auth/InviteAccept';
import { ErpResetPassword } from './pages/auth/ResetPassword';
import { ErpDashboard } from './pages/Dashboard';
import { InventoryList } from './pages/inventory/InventoryList';
import { CompanySettings } from './pages/settings/CompanySettings';
import { EmployeeList } from './pages/settings/Employees';
import { ProductList } from './pages/products/ProductList';
import { ProductDetail } from './pages/products/ProductDetail';
import { PriceList } from './pages/products/PriceList';
import { DilutionCalc } from './pages/products/DilutionCalc';
import { CustomerList } from './pages/customers/CustomerList';
import { SupplierList } from './pages/suppliers/SupplierList';
import { SupplierDetail } from './pages/suppliers/SupplierDetail';
import { PurchaseOrderList } from './pages/procurement/PurchaseOrderList';
import { GoodsReceiptList } from './pages/procurement/GoodsReceiptList';
import { SupplierInvoiceList } from './pages/procurement/SupplierInvoiceList';
import { LandedCostList } from './pages/procurement/LandedCostList';
import { DiscountPolicies } from './pages/sales/DiscountPolicies';
import { QuotationList } from './pages/sales/QuotationList';
import { SalesOrderList } from './pages/sales/SalesOrderList';
import { SalesInvoiceList } from './pages/sales/SalesInvoiceList';
import { SalesInvoiceDetail } from './pages/sales/SalesInvoiceDetail';
import { PurchaseOrderDetail } from './pages/procurement/PurchaseOrderDetail';
import QuotationDetail from './pages/sales/QuotationDetail';
import SalesOrderDetail from './pages/sales/SalesOrderDetail';
import DeliveryNoteDetail from './pages/sales/DeliveryNoteDetail';
import SalesReturnDetail from './pages/sales/SalesReturnDetail';
import GoodsReceiptDetail from './pages/procurement/GoodsReceiptDetail';
import SupplierInvoiceDetail from './pages/procurement/SupplierInvoiceDetail';
import CreditNoteDetail from './pages/finance/CreditNoteDetail';
import { DeliveryNoteList } from './pages/sales/DeliveryNoteList';
import { PaymentSubmissionList } from './pages/sales/PaymentSubmissionList';
import { SalesTargets } from './pages/sales/SalesTargets';
import { ExpenseList } from './pages/finance/ExpenseList';
import { CreditNoteList } from './pages/finance/CreditNoteList';
import { JournalList } from './pages/finance/JournalList';
import { ChartOfAccounts } from './pages/finance/ChartOfAccounts';
import { ProductRequests } from './pages/requests/ProductRequests';
import { ContactMessages } from './pages/requests/ContactMessages';
import { PermissionMatrix } from './pages/settings/PermissionMatrix';
import { ApprovalLimits } from './pages/settings/ApprovalLimits';
import { TrialBalance } from './pages/reports/TrialBalance';
import { ProfitLoss } from './pages/reports/ProfitLoss';
import { BalanceSheet } from './pages/reports/BalanceSheet';
import { CashFlow } from './pages/reports/CashFlow';
import { ARAgingReport } from './pages/reports/ARAgingReport';
import { APAgingReport } from './pages/reports/APAgingReport';
import { GeneralLedger } from './pages/reports/GeneralLedger';
import { BankReconciliation } from './pages/reports/BankReconciliation';
import { SalesReturnList } from './pages/sales/SalesReturnList';
import { FieldSalesDashboard } from './pages/field-sales/FieldSalesDashboard';
import { SalesRepList } from './pages/field-sales/SalesRepList';
import { CustomerVisits } from './pages/field-sales/CustomerVisits';
import { DailyClosing } from './pages/field-sales/DailyClosing';
import { TerritoryManager } from './pages/field-sales/TerritoryManager';
import { CommissionPolicies } from './pages/field-sales/CommissionPolicies';
import { RepWorkspace } from './pages/field-sales/RepWorkspace';
import { RepMobileInvoice } from './pages/field-sales/RepMobileInvoice';
import { RepStockView } from './pages/field-sales/RepStockView';
import { StockTransferManager } from './pages/field-sales/StockTransferManager';
import { ApprovalsPage } from './pages/approvals/ApprovalsPage';
import { CustomerDetail } from './pages/crm/CustomerDetail';
import { CommissionRules } from './pages/sales/CommissionRules';
import { CommissionPeriods } from './pages/sales/CommissionPeriods';
import { CommissionEarnings } from './pages/sales/CommissionEarnings';
import { WarehouseTransfers } from './pages/inventory/WarehouseTransfers';
import { WarehouseList } from './pages/inventory/WarehouseList';
import { StockAdjustments } from './pages/inventory/StockAdjustments';
import { CycleCount } from './pages/inventory/CycleCount';
import { ReorderAlerts } from './pages/inventory/ReorderAlerts';
import { HRDashboard } from './pages/hr/HRDashboard';
import { EmployeeHRList } from './pages/hr/EmployeeHRList';
import { LeaveManagement } from './pages/hr/LeaveManagement';
import { PayrollRuns } from './pages/hr/PayrollRuns';
import { ExecutiveDashboard } from './pages/reports/ExecutiveDashboard';
import LandedCostDetail from './pages/procurement/LandedCostDetail';
import ExpenseDetail from './pages/finance/ExpenseDetail';
import AssetDetail from './pages/assets/AssetDetail';
import PaymentSubmissionDetail from './pages/finance/PaymentSubmissionDetail';
import { AssetDashboard } from './pages/assets/AssetDashboard';
import { AssetList } from './pages/assets/AssetList';
import { AssetDepreciation } from './pages/assets/AssetDepreciation';
import { AssetDisposals } from './pages/assets/AssetDisposals';
import { BudgetDashboard } from './pages/budgets/BudgetDashboard';
import { BudgetList } from './pages/budgets/BudgetList';
import { BudgetEditor } from './pages/budgets/BudgetEditor';
import { CostCenterList } from './pages/budgets/CostCenterList';
import { WebsiteCatalog } from './pages/website/WebsiteCatalog';
import { WebsiteClients } from './pages/website/WebsiteClients';

// Route-level permission guard wrappers — UI supplement; backend RLS is authoritative.
function G({ component: Comp, resource, action = 'view' }: {
  component: React.ComponentType;
  resource: string;
  action?: string;
}) {
  return (
    <PermissionGuard resource={resource} action={action}>
      <Comp />
    </PermissionGuard>
  );
}

class ErpRouteBoundary extends Component<{ children: ReactNode; isAr: boolean }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { console.error('ERP route render error:', error); }
  render() {
    if (!this.state.failed) return this.props.children;
    const ar = this.props.isAr;
    return (
      <div className="min-h-screen bg-erp-workspace text-erp-text flex items-center justify-center p-6">
        <div role="alert" className="max-w-md rounded-xl border border-erp-border bg-white p-6 space-y-4">
          <h1 className="text-lg font-semibold">{ar ? 'تعذر عرض الصفحة' : 'Unable to display this page'}</h1>
          <p className="text-sm text-gray-600">{ar ? 'حدث خطأ في عرض الصفحة. يمكنك المحاولة مرة أخرى أو العودة إلى لوحة التحكم.' : 'A display error occurred. Retry or return to the dashboard.'}</p>
          <div className="flex flex-wrap gap-3">
            <button className="bg-erp-primary text-white rounded-lg px-4 py-2 text-sm" onClick={() => this.setState({ failed: false })}>{ar ? 'إعادة المحاولة' : 'Retry'}</button>
            <Link href="/erp" className="border border-erp-border text-erp-primary rounded-lg px-4 py-2 text-sm">{ar ? 'لوحة التحكم' : 'Dashboard'}</Link>
          </div>
        </div>
      </div>
    );
  }
}

function ProtectedErpRoutes() {
  const [location] = useLocation();
  const { isAr } = useLang();
  return <ErpRouteBoundary key={location} isAr={isAr}><GuardedRoutes /></ErpRouteBoundary>;
}

function GuardedRoutes() {
  const { user, employee, loading, dbMissing, hasPermission, signOut } = useAuth();
  const [location] = useLocation();
  const { isAr } = useLang();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-erp-workspace">
        <div className="w-6 h-6 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) return <Redirect to="/erp/login" />;

  if (dbMissing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-erp-workspace px-4">
        <div className="max-w-sm text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-full bg-yellow-100 flex items-center justify-center">
            <svg className="w-6 h-6 text-yellow-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
          </div>
          <h1 className="text-lg font-semibold text-erp-text">ERP Database Not Configured</h1>
          <p className="text-sm text-erp-muted">
            You are signed in, but the ERP database schema has not been applied yet. Contact your system administrator to complete the ERP setup.
          </p>
          <p className="text-xs text-erp-muted font-mono bg-gray-50 rounded px-3 py-2">
            Signed in as: {user.email}
          </p>
          <button
            onClick={() => { window.location.href = '/erp/login'; }}
            className="text-sm text-erp-primary hover:underline"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const roles = employee?.roles ?? [];
  const home = homeForRoles(roles,hasPermission);
  if (!employee || home === '/erp/no-access') return (
    <div className="min-h-screen grid place-items-center bg-erp-workspace p-6">
      <div className="text-center space-y-4">
        <p className="font-semibold">{isAr ? 'الحساب غير مفعل أو لا توجد صلاحيات متاحة' : 'Account inactive or no permissions available'}</p>
        <button onClick={signOut} className="bg-erp-primary text-white px-4 py-2 rounded-lg">{isAr ? 'تسجيل الخروج' : 'Sign out'}</button>
      </div>
    </div>
  );
  if (location === '/erp' || location === '/erp/reports/dashboard') {
    if (home !== '/erp') return <Redirect to={home} />;
  } else if (!canAccessPath(location.replace(/\/$/,''),roles,hasPermission)) {
    return <Redirect to={home} />;
  }

  return (
    <Switch>
      {/* Dashboard — reps are redirected to their mobile workspace */}
      <Route path="/erp">
        {() => <ErpDashboard />}
      </Route>
      <Route path="/erp/reports/dashboard">{() => <Redirect to="/erp" />}</Route>

      {/* Inventory */}
      <Route path="/erp/inventory">{() => <G component={InventoryList} resource="inventory" />}</Route>
      <Route path="/erp/inventory/warehouses">{() => <G component={WarehouseList} resource="inventory" />}</Route>
      <Route path="/erp/inventory/warehouse-transfers">{() => <G component={WarehouseTransfers} resource="inventory" />}</Route>
      <Route path="/erp/inventory/stock-adjustments">{() => <G component={StockAdjustments} resource="inventory" />}</Route>
      <Route path="/erp/inventory/cycle-count">{() => <G component={CycleCount} resource="inventory" />}</Route>
      <Route path="/erp/inventory/reorder-alerts">{() => <G component={ReorderAlerts} resource="inventory" />}</Route>

      {/* Products */}
      <Route path="/erp/products">{() => <G component={ProductList} resource="products" />}</Route>
      <Route path="/erp/products/prices">{() => <G component={PriceList} resource="products" />}</Route>
      <Route path="/erp/products/dilution">{() => <G component={DilutionCalc} resource="products" />}</Route>
      <Route path="/erp/products/:id">{() => <G component={ProductDetail} resource="products" />}</Route>

      {/* Customers & Suppliers */}
      <Route path="/erp/customers">{() => <G component={CustomerList} resource="customers" />}</Route>
      <Route path="/erp/customers/:id">{() => <G component={CustomerDetail} resource="customers" />}</Route>
      <Route path="/erp/suppliers">{() => <G component={SupplierList} resource="procurement" />}</Route>
      <Route path="/erp/suppliers/:id">{() => <G component={SupplierDetail} resource="procurement" />}</Route>

      {/* Procurement */}
      <Route path="/erp/procurement/purchase-orders">{() => <G component={PurchaseOrderList} resource="procurement" />}</Route>
      <Route path="/erp/procurement/purchase-orders/:id">{() => <G component={PurchaseOrderDetail} resource="procurement" />}</Route>
      <Route path="/erp/procurement/goods-receipts">{() => <G component={GoodsReceiptList} resource="procurement" />}</Route>
      <Route path="/erp/procurement/goods-receipts/:id">{() => <G component={GoodsReceiptDetail} resource="procurement" />}</Route>
      <Route path="/erp/procurement/supplier-invoices">{() => <G component={SupplierInvoiceList} resource="procurement" />}</Route>
      <Route path="/erp/procurement/supplier-invoices/:id">{() => <G component={SupplierInvoiceDetail} resource="procurement" />}</Route>
      <Route path="/erp/procurement/shipments">{() => <G component={ShipmentRegistry} resource="procurement" />}</Route>
      <Route path="/erp/procurement/landed-costs">{() => <G component={LandedCostList} resource="procurement" />}</Route>
      <Route path="/erp/procurement/landed-costs/:id">{() => <G component={LandedCostDetail} resource="procurement" />}</Route>

      {/* Sales */}
      <Route path="/erp/sales/discount-policies">{() => <G component={DiscountPolicies} resource="sales" />}</Route>
      <Route path="/erp/sales/quotations">{() => <G component={QuotationList} resource="sales" />}</Route>
      <Route path="/erp/sales/quotations/:id">{() => <G component={QuotationDetail} resource="sales" />}</Route>
      <Route path="/erp/sales/orders">{() => <G component={SalesOrderList} resource="sales" />}</Route>
      <Route path="/erp/sales/orders/:id">{() => <G component={SalesOrderDetail} resource="sales" />}</Route>
      <Route path="/erp/sales/invoices">{() => <G component={SalesInvoiceList} resource="sales" />}</Route>
      <Route path="/erp/sales/invoices/:id">{() => <G component={SalesInvoiceDetail} resource="sales" />}</Route>
      <Route path="/erp/sales/delivery-notes">{() => <G component={DeliveryNoteList} resource="sales" />}</Route>
      <Route path="/erp/sales/delivery-notes/:id">{() => <G component={DeliveryNoteDetail} resource="sales" />}</Route>
      <Route path="/erp/sales/payments">{() => <G component={PaymentSubmissionList} resource="sales" />}</Route>
      <Route path="/erp/finance/payments/:id">{() => <G component={PaymentSubmissionDetail} resource="finance" />}</Route>
      <Route path="/erp/sales/targets">{() => <G component={SalesTargets} resource="sales" />}</Route>
      <Route path="/erp/sales/returns">{() => <G component={SalesReturnList} resource="sales" />}</Route>
      <Route path="/erp/sales/returns/:id">{() => <G component={SalesReturnDetail} resource="sales" />}</Route>

      {/* Commission Engine */}
      <Route path="/erp/commission/rules">{() => <G component={CommissionRules} resource="sales" />}</Route>
      <Route path="/erp/commission/periods">{() => <G component={CommissionPeriods} resource="sales" />}</Route>
      <Route path="/erp/commission/earnings/:periodId">{() => <G component={CommissionEarnings} resource="sales" />}</Route>

      {/* Commission Engine */}
      <Route path="/erp/commission/rules">{() => <G component={CommissionRules} resource="sales" />}</Route>
      <Route path="/erp/commission/periods">{() => <G component={CommissionPeriods} resource="sales" />}</Route>
      <Route path="/erp/commission/earnings/:periodId">{() => <G component={CommissionEarnings} resource="sales" />}</Route>

      {/* Finance */}
      <Route path="/erp/finance/expenses">{() => <G component={ExpenseList} resource="finance" />}</Route>
      <Route path="/erp/finance/expenses/:id">{() => <G component={ExpenseDetail} resource="finance" />}</Route>
      <Route path="/erp/finance/credit-notes">{() => <G component={CreditNoteList} resource="finance" />}</Route>
      <Route path="/erp/finance/credit-notes/:id">{() => <G component={CreditNoteDetail} resource="finance" />}</Route>
      <Route path="/erp/finance/journals">{() => <G component={JournalList} resource="finance" />}</Route>
      <Route path="/erp/finance/chart-of-accounts">{() => <G component={ChartOfAccounts} resource="finance" />}</Route>

      {/* Financial Reports */}
      <Route path="/erp/reports/executive">{() => <G component={ExecutiveDashboard} resource="reports" />}</Route>
      <Route path="/erp/reports/trial-balance">{() => <G component={TrialBalance} resource="reports" />}</Route>
      <Route path="/erp/reports/profit-loss">{() => <G component={ProfitLoss} resource="reports" />}</Route>
      <Route path="/erp/reports/balance-sheet">{() => <G component={BalanceSheet} resource="reports" />}</Route>
      <Route path="/erp/reports/cash-flow">{() => <G component={CashFlow} resource="reports" />}</Route>
      <Route path="/erp/reports/ar-aging">{() => <G component={ARAgingReport} resource="reports" />}</Route>
      <Route path="/erp/reports/ap-aging">{() => <G component={APAgingReport} resource="reports" />}</Route>
      <Route path="/erp/reports/general-ledger">{() => <G component={GeneralLedger} resource="reports" />}</Route>
      <Route path="/erp/reports/bank-reconciliation">{() => <G component={BankReconciliation} resource="reports" />}</Route>

      {/* Field Sales */}
      <Route path="/erp/field-sales">{() => <G component={FieldSalesDashboard} resource="field_sales" />}</Route>
      <Route path="/erp/field-sales/reps">{() => <G component={SalesRepList} resource="field_sales" />}</Route>
      <Route path="/erp/field-sales/visits">{() => <G component={CustomerVisits} resource="field_sales" />}</Route>
      <Route path="/erp/field-sales/daily-closing">{() => <G component={DailyClosing} resource="field_sales" />}</Route>
      <Route path="/erp/field-sales/territories">{() => <G component={TerritoryManager} resource="field_sales" />}</Route>
      <Route path="/erp/field-sales/commissions">{() => <G component={CommissionPolicies} resource="field_sales" />}</Route>
      <Route path="/erp/field-sales/my-workspace">{() => <G component={RepWorkspace} resource="field_sales" />}</Route>
      <Route path="/erp/field-sales/my-invoice">{() => <G component={RepMobileInvoice} resource="field_sales" />}</Route>
      <Route path="/erp/field-sales/my-stock">{() => <G component={RepStockView} resource="field_sales" />}</Route>
      <Route path="/erp/field-sales/stock-transfers">{() => <G component={StockTransferManager} resource="field_sales" />}</Route>

      {/* HR */}
      <Route path="/erp/hr">{() => <G component={HRDashboard} resource="employees" />}</Route>
      <Route path="/erp/hr/employees">{() => <G component={EmployeeHRList} resource="employees" />}</Route>
      <Route path="/erp/hr/leaves">{() => <G component={LeaveManagement} resource="employees" />}</Route>
      <Route path="/erp/hr/payroll">{() => <G component={PayrollRuns} resource="employees" />}</Route>

      {/* Fixed Assets */}
      <Route path="/erp/assets">{() => <G component={AssetDashboard} resource="finance" />}</Route>
      <Route path="/erp/assets/list">{() => <G component={AssetList} resource="finance" />}</Route>
      <Route path="/erp/assets/list/:id">{() => <G component={AssetDetail} resource="finance" />}</Route>
      <Route path="/erp/assets/depreciation">{() => <G component={AssetDepreciation} resource="finance" />}</Route>
      <Route path="/erp/assets/disposals">{() => <G component={AssetDisposals} resource="finance" />}</Route>

      {/* Budgets & Cost Control */}
      <Route path="/erp/budgets">{() => <G component={BudgetDashboard} resource="finance" />}</Route>
      <Route path="/erp/budgets/list">{() => <G component={BudgetList} resource="finance" />}</Route>
      <Route path="/erp/budgets/editor">{() => <G component={BudgetEditor} resource="finance" action="create" />}</Route>
      <Route path="/erp/budgets/editor/:id">{() => <G component={BudgetEditor} resource="finance" />}</Route>
      <Route path="/erp/budgets/cost-centers">{() => <G component={CostCenterList} resource="finance" />}</Route>

      {/* Website Management */}
      <Route path="/erp/website/catalog">{() => <G component={WebsiteCatalog} resource="website" />}</Route>
      <Route path="/erp/website/clients">{() => <G component={WebsiteClients} resource="website" />}</Route>


      {/* Website Requests */}
      <Route path="/erp/requests/products">{() => <G component={ProductRequests} resource="website" />}</Route>
      <Route path="/erp/requests/messages">{() => <G component={ContactMessages} resource="website" />}</Route>

      {/* Approvals */}
      <Route path="/erp/approvals">{() => <G component={ApprovalsPage} resource="finance" />}</Route>

      {/* Settings */}
      <Route path="/erp/settings">{() => <G component={CompanySettings} resource="settings" />}</Route>
      <Route path="/erp/employees">{() => <G component={EmployeeList} resource="employees" />}</Route>
      <Route path="/erp/settings/permissions">{() => <G component={PermissionMatrix} resource="settings" />}</Route>
      <Route path="/erp/settings/approval-limits">{() => <G component={ApprovalLimits} resource="settings" />}</Route>

      <Route>
        <div className="min-h-screen flex items-center justify-center text-gray-400 text-sm">
          Page not found
        </div>
      </Route>
    </Switch>
  );
}

export function ErpApp() {
  return (
    <LangProvider>
      <AuthProvider>
        <Switch>
          <Route path="/erp/login" component={ErpLogin} />
          {/* Auth routes must be outside GuardedRoutes — user may not have an active session */}
          <Route path="/erp/auth/accept" component={ErpInviteAccept} />
          <Route path="/erp/auth/reset-password" component={ErpResetPassword} />
          <Route path="/erp(.*)" component={ProtectedErpRoutes} />
        </Switch>
      </AuthProvider>
    </LangProvider>
  );
}
