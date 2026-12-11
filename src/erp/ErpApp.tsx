import { Switch, Route, Redirect } from 'wouter';
import { LangProvider } from './contexts/LangContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErpLogin } from './pages/Login';
import { ErpDashboard } from './pages/Dashboard';
import { InventoryList } from './pages/inventory/InventoryList';
import { CompanySettings } from './pages/settings/CompanySettings';
import { EmployeeList } from './pages/settings/Employees';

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
      <Route path="/erp" component={ErpDashboard} />
      <Route path="/erp/inventory" component={InventoryList} />
      <Route path="/erp/settings" component={CompanySettings} />
      <Route path="/erp/employees" component={EmployeeList} />
      {/* Phase 3: products, sales, procurement, finance, customers, requests, reports */}
      <Route>
        <div className="min-h-screen flex items-center justify-center text-gray-400 text-sm">
          Module coming in Phase 3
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
          <Route path="/erp*" component={GuardedRoutes} />
        </Switch>
      </AuthProvider>
    </LangProvider>
  );
}
