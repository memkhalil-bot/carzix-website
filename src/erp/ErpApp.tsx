import { Switch, Route, Redirect } from 'wouter';
import { LangProvider } from './contexts/LangContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErpLogin } from './pages/Login';
import { ErpDashboard } from './pages/Dashboard';
import { InventoryList } from './pages/inventory/InventoryList';
import { CompanySettings } from './pages/settings/CompanySettings';
import { EmployeeList } from './pages/settings/Employees';
import { ProductList } from './pages/products/ProductList';
import { PriceList } from './pages/products/PriceList';
import { DilutionCalc } from './pages/products/DilutionCalc';
import { CustomerList } from './pages/customers/CustomerList';
import { SupplierList } from './pages/suppliers/SupplierList';
import { PurchaseOrderList } from './pages/procurement/PurchaseOrderList';
import { GoodsReceiptList } from './pages/procurement/GoodsReceiptList';
import { SupplierInvoiceList } from './pages/procurement/SupplierInvoiceList';
import { LandedCostList } from './pages/procurement/LandedCostList';
import { QuotationList } from './pages/sales/QuotationList';
import { SalesOrderList } from './pages/sales/SalesOrderList';
import { SalesInvoiceList } from './pages/sales/SalesInvoiceList';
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
import { ExecutiveDashboard } from './pages/reports/ExecutiveDashboard';
import { TrialBalance } from './pages/reports/TrialBalance';
import { ProfitLoss } from './pages/reports/ProfitLoss';
import { BalanceSheet } from './pages/reports/BalanceSheet';
import { CashFlow } from './pages/reports/CashFlow';
import { ARAgingReport } from './pages/reports/ARAgingReport';
import { APAgingReport } from './pages/reports/APAgingReport';
import { GeneralLedger } from './pages/reports/GeneralLedger';
import { BankReconciliation } from './pages/reports/BankReconciliation';
import { SalesReturnList } from './pages/sales/SalesReturnList';

function GuardedRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950">
        <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) return <Redirect to="/erp/login" />;

  return (
    <Switch>
      {/* Dashboard */}
      <Route path="/erp" component={ErpDashboard} />
      <Route path="/erp/reports/dashboard" component={ExecutiveDashboard} />

      {/* Inventory */}
      <Route path="/erp/inventory" component={InventoryList} />

      {/* Products */}
      <Route path="/erp/products" component={ProductList} />
      <Route path="/erp/products/prices" component={PriceList} />
      <Route path="/erp/products/dilution" component={DilutionCalc} />

      {/* Customers & Suppliers */}
      <Route path="/erp/customers" component={CustomerList} />
      <Route path="/erp/suppliers" component={SupplierList} />

      {/* Procurement */}
      <Route path="/erp/procurement/purchase-orders" component={PurchaseOrderList} />
      <Route path="/erp/procurement/goods-receipts" component={GoodsReceiptList} />
      <Route path="/erp/procurement/supplier-invoices" component={SupplierInvoiceList} />
      <Route path="/erp/procurement/landed-costs" component={LandedCostList} />

      {/* Sales */}
      <Route path="/erp/sales/quotations" component={QuotationList} />
      <Route path="/erp/sales/orders" component={SalesOrderList} />
      <Route path="/erp/sales/invoices" component={SalesInvoiceList} />
      <Route path="/erp/sales/delivery-notes" component={DeliveryNoteList} />
      <Route path="/erp/sales/payments" component={PaymentSubmissionList} />
      <Route path="/erp/sales/targets" component={SalesTargets} />
      <Route path="/erp/sales/returns" component={SalesReturnList} />

      {/* Finance */}
      <Route path="/erp/finance/expenses" component={ExpenseList} />
      <Route path="/erp/finance/credit-notes" component={CreditNoteList} />
      <Route path="/erp/finance/journals" component={JournalList} />
      <Route path="/erp/finance/chart-of-accounts" component={ChartOfAccounts} />

      {/* Financial Reports */}
      <Route path="/erp/reports/trial-balance" component={TrialBalance} />
      <Route path="/erp/reports/profit-loss" component={ProfitLoss} />
      <Route path="/erp/reports/balance-sheet" component={BalanceSheet} />
      <Route path="/erp/reports/cash-flow" component={CashFlow} />
      <Route path="/erp/reports/ar-aging" component={ARAgingReport} />
      <Route path="/erp/reports/ap-aging" component={APAgingReport} />
      <Route path="/erp/reports/general-ledger" component={GeneralLedger} />
      <Route path="/erp/reports/bank-reconciliation" component={BankReconciliation} />

      {/* Website Requests */}
      <Route path="/erp/requests/products" component={ProductRequests} />
      <Route path="/erp/requests/messages" component={ContactMessages} />

      {/* Settings */}
      <Route path="/erp/settings" component={CompanySettings} />
      <Route path="/erp/employees" component={EmployeeList} />
      <Route path="/erp/settings/permissions" component={PermissionMatrix} />
      <Route path="/erp/settings/approval-limits" component={ApprovalLimits} />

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
          <Route path="/erp(.*)" component={GuardedRoutes} />
        </Switch>
      </AuthProvider>
    </LangProvider>
  );
}
