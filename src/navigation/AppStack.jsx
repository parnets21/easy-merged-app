// src/navigation/AppStack.jsx
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { theme } from '../utils/theme';
import BottomTabNavigator from './BottomTabNavigator';
import AccessDenied from '../components/AccessDenied';
import usePermissions from '../hooks/usePermissions';

/**
 * guard(moduleKey, Component)
 * Wraps a screen so a role without access to `moduleKey` sees AccessDenied
 * instead of the real screen — closes the gap where tabs/quick-actions are
 * hidden but the screen is still reachable via navigation.
 */
function guard(moduleKey, Component) {
  return function GuardedScreen(props) {
    const { can } = usePermissions();
    if (moduleKey && !can(moduleKey)) return <AccessDenied {...props} />;
    return <Component {...props} />;
  };
}

// ── Enquiry ──────────────────────────────────────────────────
import EnquiryDetailScreen      from '../screens/enquiry/EnquiryDetailScreen';
import CreateEnquiryScreen      from '../screens/enquiry/CreateEnquiryScreen';
import NewProductEnquiryScreen   from '../screens/enquiry/NewProductEnquiryScreen';
import ShowroomEnquiriesScreen   from '../screens/enquiry/ShowroomEnquiriesScreen';
// -- Web-parity Products section (Product Management, Partner Products, Recycle Bin) --
import ProductManagementScreen  from '../screens/product/ProductManagementScreen';
import ProductViewScreen        from '../screens/product/ProductViewScreen';
import ProductRecycleBinScreen  from '../screens/product/ProductRecycleBinScreen';

// Same screen, two web modes: Product List and Partner Products.
function PartnerProductsScreen(props) {
  return <ProductManagementScreen {...props} route={{ ...props.route, params: { ...(props.route?.params || {}), mode: 'external' } }} />;
}
function ProductListWebScreen(props) {
  return <ProductManagementScreen {...props} route={{ ...props.route, params: { ...(props.route?.params || {}), mode: 'admin' } }} />;
}

// ── Orders ───────────────────────────────────────────────────
import OrderListScreen          from '../screens/order/OrderListScreen';
import OrderDetailScreen        from '../screens/order/OrderDetailScreen';
import OrderStatusUpdateScreen  from '../screens/order/OrderStatusUpdateScreen';
import OrderEntryScreen         from '../screens/order/OrderEntryScreen';

// ── Products — View + Add ────────────────────────────────────
import AddProductScreen         from '../screens/product/AddProductScreen';
import CategoryBrandManagerScreen from '../screens/product/CategoryBrandManagerScreen';

// ── Purchase (Buy items) ─────────────────────────────────────


// ── Invoices (generated after admin approves an order) ───────

// ── Dispatch ─────────────────────────────────────────────────
import DispatchEntryScreen      from '../screens/dispatch/DispatchEntryScreen';
import DispatchTrackingScreen   from '../screens/dispatch/DispatchTrackingScreen';

// ── Customers ────────────────────────────────────────────────
import CustomerListScreen       from '../screens/customer/CustomerListScreen';
import CustomerProfileScreen    from '../screens/customer/CustomerProfileScreen';
import CustomerHistoryScreen    from '../screens/customer/CustomerHistoryScreen';
import AddCustomerScreen        from '../screens/customer/AddCustomerScreen';

// ── Leads & Follow-ups ───────────────────────────────────────
import LeadListScreen           from '../screens/lead/LeadListScreen';

// ── Sales ────────────────────────────────────────────────────
import SalesEntryScreen         from '../screens/sales/SalesEntryScreen';
import SalesListScreen          from '../screens/sales/SalesListScreen';
import SalesReportScreen        from '../screens/sales/SalesReportScreen';

// ── Payments ─────────────────────────────────────────────────
import PaymentReceivableScreen  from '../screens/payment/PaymentReceivableScreen';
import PaymentPayableScreen     from '../screens/payment/PaymentPayableScreen';
import PaymentEntryScreen       from '../screens/payment/PaymentEntryScreen';
import PaymentVerificationScreen from '../screens/payment/PaymentVerificationScreen';

// ── Accounts ─────────────────────────────────────────────────
import CustomerLedgerScreen    from '../screens/accounts/CustomerLedgerScreen';
import AccountsScreen          from '../screens/accounts/AccountsScreen';

// ── Finance ──────────────────────────────────────────────────
import PLDashboardScreen        from '../screens/profitloss/PLDashboardScreen';
import ExpenseEntryScreen       from '../screens/expense/ExpenseEntryScreen';
import ExpenseListScreen        from '../screens/expense/ExpenseListScreen';
import ExpenseReportScreen      from '../screens/expense/ExpenseReportScreen';

// ── Inventory ────────────────────────────────────────────────
import InventoryScreen          from '../screens/inventory/InventoryScreen';
import StockAdjustScreen        from '../screens/inventory/StockAdjustScreen';
import StockTransferScreen      from '../screens/inventory/StockTransferScreen';
import WarehouseListScreen      from '../screens/inventory/WarehouseListScreen';

// ── Notifications & Reports ───────────────────────────────────
import NotificationListScreen   from '../screens/notifications/NotificationListScreen';
import AnalyticsDashboardScreen from '../screens/reports/AnalyticsDashboardScreen';
import ReportCenterScreen       from '../screens/reports/ReportCenterScreen';

// ── Staff ─────────────────────────────────────────────────────
import StaffListScreen          from '../screens/staff/StaffListScreen';
import AddStaffScreen           from '../screens/staff/AddStaffScreen';

// ── Profile / Settings ────────────────────────────────────────
import ProfileScreen            from '../screens/settings/ProfileScreen';
import SubscriptionPlanScreen   from '../screens/settings/SubscriptionPlanScreen';
import DocumentListScreen       from '../screens/settings/DocumentListScreen';

// ── Web-parity generic modules (suppliers, GRN, HR, ...) ──
import ModuleListScreen       from '../screens/modules/ModuleListScreen';
import ModuleDetailScreen     from '../screens/modules/ModuleDetailScreen';
import ModuleFormScreen       from '../screens/modules/ModuleFormScreen';
import RolePermissionsScreen from '../screens/modules/RolePermissionsScreen';
import GRNFormScreen               from '../screens/purchase/GRNFormScreen';
import MarketplacePOFormScreen     from '../screens/purchase/MarketplacePOFormScreen';
import MarketplacePODecisionScreen from '../screens/purchase/MarketplacePODecisionScreen';
import PayrollScreen               from '../screens/hr/PayrollScreen';
import HrDashboardScreen          from '../screens/hr/HrDashboardScreen';
import HrSettingsScreen           from '../screens/hr/HrSettingsScreen';
import EmployeeDocumentsScreen    from '../screens/hr/EmployeeDocumentsScreen';
import OnboardingDetailScreen     from '../screens/hr/OnboardingDetailScreen';
import InvoiceDocumentScreen      from '../screens/invoice/InvoiceDocumentScreen';
import PurchaseLedgerScreen       from '../screens/tools/PurchaseLedgerScreen';
import PurchaseSheetFormScreen    from '../screens/tools/PurchaseSheetFormScreen';

// Old route names -> web-parity module screens
const moduleRoute = (moduleId, Comp) => function ModuleRoute(props) {
  return <Comp {...props} route={{ ...props.route, params: { ...(props.route?.params || {}), moduleId } }} />;
};
const PurchaseEntryRoute = moduleRoute('purchases', ModuleFormScreen);
const PurchaseListRoute  = moduleRoute('purchases', ModuleListScreen);
const InvoiceListRoute   = moduleRoute('invoices', ModuleListScreen);

// ── Tools ─────────────────────────────────────────────────────
import StoneCalculationScreen   from '../screens/tools/StoneCalculationScreen';
import SampleBillScreen         from '../screens/inventory/SampleBillScreen';
import SalesSheetFormScreen     from '../screens/tools/SalesSheetFormScreen';
import SalesSheetViewScreen     from '../screens/tools/SalesSheetViewScreen';

const Stack = createNativeStackNavigator();

const H = {
  headerStyle:      { backgroundColor: theme.colors.primary },
  headerTintColor:  '#fff',
  headerTitleStyle: { fontWeight: '700' },
  headerShown:      true,
};

export default function AppStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MainTabs" component={BottomTabNavigator} />

      {/* ── Enquiry ── */}
      <Stack.Screen name="EnquiryDetail"     component={guard('enquiries', EnquiryDetailScreen)}     options={{ headerShown: false }} />
      {/* A company can also RAISE a broadcast enquiry (same as the web). */}
      <Stack.Screen name="CreateEnquiry"     component={guard('enquiries', CreateEnquiryScreen)}     options={{ headerShown: false }} />

      {/* ── Orders ── */}
      <Stack.Screen name="OrderList"         component={guard('orders', OrderListScreen)}         options={{ headerShown: false }} />
      <Stack.Screen name="OrderEntry"        component={guard('orders', OrderEntryScreen)}        options={{ headerShown: false }} />
      <Stack.Screen name="OrderDetail"       component={guard('orders', OrderDetailScreen)}       options={{ ...H, title: 'Order Detail' }} />
      <Stack.Screen name="OrderStatusUpdate" component={guard('orders', OrderStatusUpdateScreen)} options={{ ...H, title: 'Update Status' }} />

      {/* ── Products ── */}
      <Stack.Screen name="AddProduct"    component={guard('products', AddProductScreen)}    options={{ headerShown: false }} />
      <Stack.Screen name="CategoryBrandManager" component={guard('products', CategoryBrandManagerScreen)} options={{ headerShown: false }} />
      {/* Web parity: Products > Product List / Partner Products / Recycle Bin */}
      <Stack.Screen name="ProductManagement" component={guard('products', ProductListWebScreen)}   options={{ headerShown: false }} />
      <Stack.Screen name="PartnerProducts"    component={guard('products', PartnerProductsScreen)}  options={{ headerShown: false }} />
      <Stack.Screen name="ProductView"        component={guard('products', ProductViewScreen)}      options={{ headerShown: false }} />
      <Stack.Screen name="ProductRecycleBin"  component={guard('products', ProductRecycleBinScreen)} options={{ headerShown: false }} />
      {/* Web parity: Marketplace > Enquiry Management > New Enquiry / Showroom workflow */}
      <Stack.Screen name="NewProductEnquiry"  component={guard('enquiries', NewProductEnquiryScreen)}   options={{ headerShown: false }} />
      <Stack.Screen name="ShowroomEnquiries"  component={guard('enquiries', ShowroomEnquiriesScreen)}   options={{ headerShown: false }} />

      {/* ── Purchase (Buy) ── */}
      {/* Old routes now open the web-parity Purchase Management module */}
      <Stack.Screen name="PurchaseEntry" component={guard('purchases', PurchaseEntryRoute)} options={{ headerShown: false }} />
      <Stack.Screen name="PurchaseList"  component={guard('purchases', PurchaseListRoute)}  options={{ headerShown: false }} />


      {/* ── Invoices ── */}
      <Stack.Screen name="InvoiceList"   component={guard('invoices', InvoiceListRoute)}   options={{ headerShown: false }} />
      <Stack.Screen name="InvoiceDetail" component={guard('invoices', InvoiceDocumentScreen)} options={{ headerShown: false }} />

      {/* ── Dispatch ── */}
      <Stack.Screen name="DispatchEntry"     component={guard('dispatches', DispatchEntryScreen)}     options={{ ...H, title: 'New Dispatch' }} />
      <Stack.Screen name="DispatchTracking"  component={guard('dispatches', DispatchTrackingScreen)}  options={{ ...H, title: 'Dispatch Tracking' }} />

      {/* ── Customers ── */}
      <Stack.Screen name="CustomerList"      component={guard('customers', CustomerListScreen)}      options={{ ...H, title: 'Customers' }} />
      <Stack.Screen name="AddCustomer"       component={guard('customers', AddCustomerScreen)}       options={{ headerShown: false }} />
      <Stack.Screen name="CustomerProfile"   component={guard('customers', CustomerProfileScreen)}   options={{ ...H, title: 'Customer Profile' }} />
      <Stack.Screen name="CustomerHistory"   component={guard('customers', CustomerHistoryScreen)}   options={{ ...H, title: 'History' }} />

      {/* ── Leads & Follow-ups ── */}
      <Stack.Screen name="LeadList"          component={guard('leads', LeadListScreen)}              options={{ headerShown: false }} />

      {/* ── Sales ── */}
      <Stack.Screen name="SalesEntry"        component={guard('sales', SalesEntryScreen)}        options={{ ...H, title: 'New Sale' }} />
      <Stack.Screen name="SalesList"         component={guard('sales', SalesListScreen)}         options={{ ...H, title: 'Sales' }} />
      <Stack.Screen name="SalesReport"       component={guard('sales', SalesReportScreen)}       options={{ ...H, title: 'Sales Report' }} />

      {/* ── Payments ── */}
      <Stack.Screen name="PaymentReceivable" component={guard('payments', PaymentReceivableScreen)} options={{ ...H, title: 'Payment Receivable' }} />
      <Stack.Screen name="PaymentPayable"    component={guard('payments', PaymentPayableScreen)}    options={{ ...H, title: 'Payment Payable' }} />
      <Stack.Screen name="PaymentVerification" component={guard('payments', PaymentVerificationScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="PaymentEntry"      component={guard('payments', PaymentEntryScreen)}      options={{ ...H, title: 'Payment Entry' }} />

      {/* ── Accounts ── */}
      <Stack.Screen name="Accounts"       component={guard('accounts', AccountsScreen)}       options={{ ...H, title: 'Accounts' }} />
      <Stack.Screen name="CustomerLedger" component={guard('accounts', CustomerLedgerScreen)} options={{ ...H, title: 'Customer Ledger' }} />

      {/* ── Finance ── */}
      <Stack.Screen name="PLDashboard"       component={guard('profit_loss', PLDashboardScreen)}   options={{ ...H, title: 'Profit & Loss' }} />
      <Stack.Screen name="ExpenseEntry"      component={guard('expenses', ExpenseEntryScreen)}     options={{ ...H, title: 'New Expense' }} />
      <Stack.Screen name="ExpenseList"       component={guard('expenses', ExpenseListScreen)}      options={{ ...H, title: 'Expenses' }} />
      <Stack.Screen name="ExpenseReport"     component={guard('expenses', ExpenseReportScreen)}    options={{ ...H, title: 'Expense Report' }} />

      {/* ── Inventory ── */}
      <Stack.Screen name="Inventory"     component={guard('inventory', InventoryScreen)}   options={{ ...H, title: 'Stock Management' }} />
      <Stack.Screen name="StockAdjust"   component={guard('inventory', StockAdjustScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="StockTransfer" component={guard('stock_transfer', StockTransferScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="SampleBill"    component={guard('inventory', SampleBillScreen)}  options={{ headerShown: false }} />
      <Stack.Screen name="WarehouseList" component={guard('warehouses', WarehouseListScreen)}     options={{ headerShown: false }} />

      {/* ── Notifications & Reports ── */}
      <Stack.Screen name="NotificationList"   component={NotificationListScreen}   options={{ ...H, title: 'Notifications' }} />
      <Stack.Screen name="ReportCenter"       component={guard('reports', ReportCenterScreen)}       options={{ headerShown: false }} />
      <Stack.Screen name="AnalyticsDashboard" component={guard('reports', AnalyticsDashboardScreen)} options={{ ...H, title: 'Analytics' }} />

      {/* ── Staff ── */}
      <Stack.Screen name="StaffList" component={guard('staff', StaffListScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="AddStaff"  component={guard('staff', AddStaffScreen)}  options={{ headerShown: false }} />

      {/* ── Profile / Settings ── */}
      <Stack.Screen name="DocumentList"     component={DocumentListScreen}     options={{ headerShown: false }} />
      <Stack.Screen name="Profile"          component={ProfileScreen}          options={{ ...H, title: 'My Profile' }} />
      <Stack.Screen name="SubscriptionPlan" component={SubscriptionPlanScreen} options={{ ...H, title: 'Subscription' }} />

      {/* ── Web-parity modules ── */}
      <Stack.Screen name="ModuleList"   component={ModuleListScreen}   options={{ headerShown: false }} />
      <Stack.Screen name="ModuleDetail" component={ModuleDetailScreen} options={{ headerShown: false }} />
      <Stack.Screen name="ModuleForm"   component={ModuleFormScreen}   options={{ headerShown: false }} />
      <Stack.Screen name="RolePermissions" component={RolePermissionsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="GRNForm" component={guard('purchases', GRNFormScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="MarketplacePOForm" component={guard('purchases', MarketplacePOFormScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="MarketplacePODecision" component={guard('purchases', MarketplacePODecisionScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="Payroll" component={guard('employees', PayrollScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="HrDashboard" component={guard('employees', HrDashboardScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="HrSettings" component={guard('hr_settings', HrSettingsScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="EmployeeDocuments" component={guard('employee_master', EmployeeDocumentsScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="OnboardingDetail" component={guard('onboarding', OnboardingDetailScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="InvoiceDocument" component={guard('invoices', InvoiceDocumentScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="PurchaseLedger" component={guard('stone_calc', PurchaseLedgerScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="PurchaseSheetForm" component={guard('stone_calc', PurchaseSheetFormScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="SalesSheetForm" component={guard('stone_calc', SalesSheetFormScreen)} options={{ headerShown: false }} />
      <Stack.Screen name="SalesSheetView" component={guard('stone_calc', SalesSheetViewScreen)} options={{ headerShown: false }} />
      {/* ── Tools ── */}
      <Stack.Screen name="StoneCalculation" component={StoneCalculationScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
}
