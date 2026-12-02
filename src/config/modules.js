// src/config/modules.js
//
// Registry for the module screens (list → detail → form). Each entry mirrors a
// page of the web application and calls the SAME REST endpoints with the SAME
// payloads, so mobile and web share one workflow and one set of rules.
//
//   id        route param / registry key
//   perm      backend module key (role-permissions) used for access + actions
//   list      { path(user), defaultParams?, statusParam?, group?, tabs? }
//   statuses  filter chips (sent as the `status` query param)
//   fields    form definition (types: text, number, multiline, date, select,
//             boolean, lookup, items, email)
//   create / update / remove    endpoints (createRoute / editRoute = custom screens)
//   actions   buttons on the detail screen
//   readOnly  no create / edit
//
import {
  TONE, toneOf, fmtDate, inr, idOf, nm, num, r2, badge, opts, UNIT_OPTS, GST_OPTS,
  productItemLookup, lineAmounts, sumLines,
} from './moduleKit';
import { PURCHASE_MODULES } from './modulesPurchase';
import { HR_MODULES } from './modulesHr';

export { TONE, toneOf, fmtDate, inr, idOf };

// ── Company ────────────────────────────────────────────────────────────────
const branches = {
  id: 'branches', title: 'Branches', icon: 'source-branch', perm: 'branch',
  list: { path: (u) => `/companies/${u.company_id}/branches`, search: 'search' },
  statuses: ['Active', 'Inactive'],
  titleOf: (b) => b.name, subtitleOf: (b) => [b.code, b.city, b.state].filter(Boolean).join(' · '), badgeOf: badge('status'),
  fields: [
    { key: 'name', label: 'Branch Name', required: true },
    { key: 'city', label: 'City', required: true },
    { key: 'state', label: 'State' },
    { key: 'address', label: 'Address' },
    { key: 'manager', label: 'Manager' },
    { key: 'phone', label: 'Phone', keyboard: 'phone-pad' },
    { key: 'email', label: 'Email', keyboard: 'email-address', type: 'email' },
    { key: 'type', label: 'Type', type: 'select', options: opts('Head Office', 'Branch', 'Showroom', 'Warehouse') },
    { key: 'status', label: 'Status', type: 'select', options: opts('Active', 'Inactive'), default: 'Active' },
  ],
  create: { path: (u) => `/companies/${u.company_id}/branches` },
  update: { method: 'PUT', path: (u, it) => `/companies/${u.company_id}/branches/${it._id}` },
  remove: { path: (u, it) => `/companies/${u.company_id}/branches/${it._id}` },
};

const users = {
  id: 'users', title: 'User Management', icon: 'account-key-outline', perm: 'users',
  list: { path: () => '/users' },
  titleOf: (x) => x.name, subtitleOf: (x) => [x.role, x.mobile, x.email].filter(Boolean).join(' · '),
  badgeOf: (x) => ({ text: x.is_active === false ? 'Inactive' : 'Active', color: x.is_active === false ? TONE.bad : TONE.good }),
  fields: [
    { key: 'name', label: 'Full Name', required: true },
    { key: 'email', label: 'Email', required: true, keyboard: 'email-address', type: 'email', createOnly: true },
    { key: 'mobile', label: 'Mobile', required: true, keyboard: 'phone-pad', pattern: /^\d{10}$/, patternMessage: 'Mobile must be 10 digits' },
    { key: 'password', label: 'Password (min 8 chars)', required: true, secure: true, createOnly: true, pattern: /^.{8,}$/, patternMessage: 'Password must be at least 8 characters' },
    { key: 'role', label: 'Role', type: 'select', required: true, options: opts('Manager', 'Accountant', 'Sales Executive', 'Warehouse Staff'), default: 'Manager' },
    { key: 'is_active', label: 'Active', type: 'boolean', editOnly: true, default: true },
  ],
  create: { path: () => '/users' },
  update: { method: 'PUT', path: (u, it) => `/users/${it._id}` },
  remove: { path: (u, it) => `/users/${it._id}`, when: (it, u) => String(it._id) !== String(u?._id) },
  actions: [{
    label: 'Reset Password', perm: 'reset_password', method: 'PATCH', path: (u, it) => `/users/${it._id}/reset-password`,
    prompt: { label: 'New password (min 8 characters)', required: true, secure: true },
    body: (it, input) => ({ new_password: input }),
  }],
};

// ── CRM ────────────────────────────────────────────────────────────────────
const followups = {
  id: 'followups', title: 'Follow-ups', icon: 'calendar-check-outline', perm: 'followups',
  list: { path: () => '/followups' },
  statuses: ['Pending', 'Done', 'Missed'],
  titleOf: (f) => nm(f.lead_id) || nm(f.customer_id) || 'Follow-up',
  subtitleOf: (f) => [fmtDate(f.followup_date), f.notes].filter(Boolean).join(' · '), badgeOf: badge('status'),
  fields: [
    { key: 'followup_date', label: 'Follow-up Date', type: 'date', required: true, default: 'today' },
    { key: 'lead_id', label: 'Lead', type: 'lookup', lookup: { path: '/leads', label: (l) => l.name || l.company_name || l.mobile, sub: (l) => l.mobile || '' } },
    { key: 'customer_id', label: 'Customer', type: 'lookup', lookup: { path: '/customers', label: (c) => c.name, sub: (c) => c.mobile || '' } },
    { key: 'notes', label: 'Notes', type: 'multiline' },
    { key: 'status', label: 'Status', type: 'select', options: opts('Pending', 'Done', 'Missed'), default: 'Pending', editOnly: true },
  ],
  validate: (v) => (!v.lead_id?.id && !v.customer_id?.id ? { lead_id: 'Choose a lead or a customer for this follow-up.' } : {}),
  create: { path: () => '/followups' },
  update: { method: 'PUT', path: (u, it) => `/followups/${it._id}` },
  remove: { path: (u, it) => `/followups/${it._id}` },
  actions: [{
    label: 'Mark Done', perm: 'complete', method: 'PUT', path: (u, it) => `/followups/${it._id}`,
    when: (it) => it.status === 'Pending', body: () => ({ status: 'Done', done_at: new Date().toISOString() }),
  }],
};

// ── Finance: quotations ────────────────────────────────────────────────────
const QUOTE_KEYS = { qty: 'qty', rate: 'rate', disc: 'disc', gst: 'gst_percent' };
const quotationRow = (r) => {
  const a = lineAmounts(r, QUOTE_KEYS);
  return { ...r, taxable_amount: a.taxable, gst_amount: a.gst, total: a.total };
};
const quotations = {
  id: 'quotations', title: 'Quotation Manager', icon: 'file-sign', perm: 'quotations',
  list: { path: () => '/quotations', search: 'search' },
  statuses: ['draft', 'sent', 'accepted', 'converted', 'expired', 'cancelled'],
  titleOf: (q) => q.quotation_no || 'Quotation', subtitleOf: (q) => [q.customer_name, fmtDate(q.quotation_date), q.grand_total != null ? inr(q.grand_total) : ''].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  detailPath: (u, it) => `/quotations/${it._id}`,
  fields: [
    { key: 'customer_id', label: 'Customer', type: 'lookup', lookup: { path: '/customers', label: (c) => c.name, sub: (c) => c.mobile || '', fill: { customer_name: 'name', customer_phone: 'mobile', customer_email: 'email' } } },
    { key: 'customer_name', label: 'Customer Name', required: true },
    { key: 'customer_phone', label: 'Customer Phone', keyboard: 'phone-pad' },
    { key: 'customer_email', label: 'Customer Email', keyboard: 'email-address', type: 'email' },
    { key: 'quotation_date', label: 'Quotation Date', type: 'date', default: 'today' },
    { key: 'valid_until', label: 'Valid Until', type: 'date', default: '+15d' },
    { key: 'freight_charges', label: 'Freight Charges (₹)', type: 'number' },
    { key: 'other_charges', label: 'Other Charges (₹)', type: 'number' },
    { key: 'remarks', label: 'Remarks', type: 'multiline' },
    { key: 'items', label: 'Items', type: 'items', required: true,
      rowTotal: (r) => `Line total: ${inr(lineAmounts(r, QUOTE_KEYS).total)}`,
      item: [
        productItemLookup('dealer_price', {
          product_code: 'code', hsn_code: 'hsn_code', brand_name: 'brand_name', category_name: 'category_name', size: 'size', finish: 'finish',
          mrp: 'mrp', retail_price: 'retail_price', dealer_price: 'dealer_price', purchase_price: 'purchase_price',
        }),
        { key: 'product_name', label: 'Product Name', required: true },
        { key: 'qty', label: 'Qty', type: 'number', required: true, default: '1', min: 0.001 },
        { key: 'unit', label: 'Unit', type: 'select', options: UNIT_OPTS, default: 'Box' },
        { key: 'rate', label: 'Rate (₹)', type: 'number', required: true },
        { key: 'disc', label: 'Discount %', type: 'number', max: 100 },
        { key: 'gst_percent', label: 'GST %', type: 'select', options: GST_OPTS, default: '18' },
      ] },
  ],
  totals: (v) => {
    const t = sumLines((v.items || []).filter(r => num(r.qty) > 0), QUOTE_KEYS);
    const extra = num(v.freight_charges) + num(v.other_charges);
    return [['Subtotal', inr(t.taxable)], ['GST', inr(t.gst)], ['Freight + other', inr(extra)], ['Grand total', inr(t.taxable + t.gst + extra)]];
  },
  // Same totals the web form computes before saving.
  transform: (p) => {
    const items = (p.items || []).map(quotationRow);
    const subtotal = items.reduce((a, i) => a + i.taxable_amount, 0);
    const gst = items.reduce((a, i) => a + i.gst_amount, 0);
    const extra = num(p.freight_charges) + num(p.other_charges);
    return { ...p, items, subtotal: r2(subtotal), gst_amount: r2(gst), grand_total: r2(subtotal + gst + extra) };
  },
  create: { path: () => '/quotations' },
  update: { method: 'PUT', path: (u, it) => `/quotations/${it._id}`, when: (it) => ['draft', 'sent'].includes(it.status) },
  remove: { path: (u, it) => `/quotations/${it._id}`, when: (it) => ['draft', 'cancelled'].includes(it.status) },
  actions: [
    { label: 'Mark Sent', perm: 'send', method: 'PATCH', path: (u, it) => `/quotations/${it._id}/status`, when: (it) => it.status === 'draft', body: () => ({ status: 'sent' }) },
    { label: 'Accept', perm: 'approve', method: 'PATCH', path: (u, it) => `/quotations/${it._id}/status`, when: (it) => ['draft', 'sent'].includes(it.status), body: () => ({ status: 'accepted' }) },
    { label: 'Cancel', perm: 'cancel', danger: true, method: 'PATCH', path: (u, it) => `/quotations/${it._id}/status`, when: (it) => ['draft', 'sent', 'accepted'].includes(it.status), body: () => ({ status: 'cancelled' }) },
  ],
};

// ── Finance: invoices (web Invoice Management) ─────────────────────────────
const INV_KEYS = { qty: 'qty', rate: 'rate', disc: 'disc', gst: 'gst_percent' };
const invoiceTotals = (v) => {
  const rows = (v.items || []).filter(r => num(r.qty) > 0);
  const t = sumLines(rows, INV_KEYS);
  const freight = num(v.freight_charges); const other = num(v.other_charges);
  const discount = num(v.discount_amount); const round = num(v.round_off);
  return { taxable: t.taxable, gst: t.gst, grand: t.taxable + t.gst + freight + other - discount + round, freight, other, discount, round };
};
const invoices = {
  id: 'invoices', title: 'Invoice Management', icon: 'file-document-outline', perm: 'invoices',
  list: { path: () => '/invoices', search: 'search' },
  statuses: ['draft', 'sent', 'paid', 'partially_paid', 'overdue', 'cancelled'],
  titleOf: (i) => i.invoice_no || 'Invoice',
  subtitleOf: (i) => [i.customer_name, fmtDate(i.invoice_date || i.created_at), i.grand_total != null ? inr(i.grand_total) : '', i.balance_due > 0 ? `Due ${inr(i.balance_due)}` : ''].filter(Boolean).join(' · '),
  badgeOf: (i) => {
    const t = i.status === 'cancelled' ? 'cancelled' : (i.payment_status || i.status);
    return t ? { text: String(t).replace(/_/g, ' '), color: toneOf(t) } : null;
  },
  detailPath: (u, it) => `/invoices/${it._id}`,
  fields: [
    { key: 'customer_id', label: 'Customer', type: 'lookup', lookup: { path: '/customers', label: (c) => c.name, sub: (c) => c.mobile || '', fill: { customer_name: 'name', customer_phone: 'mobile', customer_email: 'email', billing_address: 'address', gstin: 'gst_number' } } },
    { key: 'customer_name', label: 'Customer Name', required: true },
    { key: 'customer_phone', label: 'Customer Phone', keyboard: 'phone-pad' },
    { key: 'customer_email', label: 'Customer Email', keyboard: 'email-address', type: 'email' },
    { key: 'gstin', label: 'Customer GSTIN', upper: true },
    { key: 'billing_address', label: 'Billing Address', type: 'multiline' },
    { key: 'shipping_address', label: 'Shipping Address', type: 'multiline' },
    { key: 'invoice_no', label: 'Invoice No. (auto if blank)', createOnly: true },
    { key: 'invoice_date', label: 'Invoice Date', type: 'date', required: true, default: 'today' },
    { key: 'due_date', label: 'Due Date', type: 'date', default: '+30d' },
    { key: 'items', label: 'Items', type: 'items', required: true,
      rowTotal: (r) => `Line total: ${inr(lineAmounts(r, INV_KEYS).total)}`,
      item: [
        productItemLookup('selling_price', {
          product_code: 'code', hsn_code: 'hsn_code', brand_name: 'brand_name', category_name: 'category_name', size: 'size', finish: 'finish',
          mrp: 'mrp', retail_price: 'retail_price', dealer_price: 'dealer_price', purchase_price: 'purchase_price',
        }),
        { key: 'product_name', label: 'Item Name', required: true },
        { key: 'hsn_code', label: 'HSN' },
        { key: 'qty', label: 'Qty', type: 'number', required: true, default: '1', min: 0.001 },
        { key: 'unit', label: 'Unit', type: 'select', options: UNIT_OPTS, default: 'Pcs' },
        { key: 'rate', label: 'Price (₹)', type: 'number', required: true },
        { key: 'disc', label: 'Discount %', type: 'number', max: 100 },
        { key: 'gst_percent', label: 'GST %', type: 'select', options: GST_OPTS, default: '18' },
      ] },
    { key: 'freight_charges', label: 'Freight Charges (₹)', type: 'number' },
    { key: 'other_charges', label: 'Other Charges (₹)', type: 'number' },
    { key: 'discount_amount', label: 'Invoice Discount (₹)', type: 'number' },
    { key: 'round_off', label: 'Round Off (₹, +/-)', keyboard: 'numbers-and-punctuation' },
    { key: 'remarks', label: 'Remarks', type: 'multiline' },
    { key: 'terms', label: 'Terms', type: 'multiline', default: 'Payment due within 30 days. GST as applicable.' },
  ],
  validate: (v) => {
    const e = {};
    if (v.round_off !== '' && v.round_off !== undefined && Number.isNaN(Number(v.round_off))) e.round_off = 'Enter a valid number';
    if (!(v.items || []).some(r => r.product_name || r.product_id)) e.items = 'Add at least one product';
    const t = invoiceTotals(v);
    if (t.grand < 0) e.discount_amount = 'Discount cannot be more than the invoice total';
    return e;
  },
  totals: (v) => {
    const t = invoiceTotals(v);
    return [['Taxable amount', inr(t.taxable)], ['GST', inr(t.gst)], ['Freight + other', inr(t.freight + t.other)], ['Discount', inr(t.discount)], ['Round off', inr(t.round)], ['Grand total', inr(t.grand)]];
  },
  transform: (p, v) => {
    const items = (p.items || []).map(quotationRow);
    const t = invoiceTotals({ ...p, items });
    const out = { ...p, items, subtotal: r2(t.taxable), gst_amount: r2(t.gst), grand_total: r2(t.grand), round_off: num(v.round_off) };
    if (!out.invoice_no) delete out.invoice_no;
    return out;
  },
  create: { path: () => '/invoices' },
  update: { method: 'PUT', path: (u, it) => `/invoices/${it._id}`, when: (it) => !['paid', 'cancelled'].includes(it.status) && !(num(it.paid_amount) > 0) },
  remove: { path: (u, it) => `/invoices/${it._id}`, when: (it) => ['draft', 'cancelled'].includes(it.status) },
  detailLinks: [{ label: 'Tax Invoice · Print / PDF', screen: 'InvoiceDocument', params: (it) => ({ invoiceId: it._id }) }],
  actions: [
    { label: 'Mark Sent', perm: 'send', method: 'PATCH', path: (u, it) => `/invoices/${it._id}/status`, when: (it) => it.status === 'draft', body: () => ({ status: 'sent' }) },
    {
      label: 'Record Payment', perm: 'payment', method: 'POST', path: (u, it) => `/invoices/${it._id}/payment`,
      when: (it) => !['cancelled'].includes(it.status) && num(it.balance_due ?? (num(it.grand_total) - num(it.paid_amount))) > 0,
      prompt: { label: 'Amount received (₹)', required: true, keyboard: 'decimal-pad' },
      body: (it, input) => ({ amount: Number(input), payment_mode: 'Cash', payment_date: new Date().toISOString().slice(0, 10) }),
    },
    { label: 'Cancel Invoice', perm: 'cancel', danger: true, method: 'PATCH', path: (u, it) => `/invoices/${it._id}/status`, when: (it) => !['cancelled', 'paid'].includes(it.status), body: () => ({ status: 'cancelled' }), confirm: 'Cancel this invoice?' },
  ],
};

// ── System ─────────────────────────────────────────────────────────────────
const auditLog = {
  id: 'auditLog', title: 'Activity History', icon: 'history', perm: 'audit', readOnly: true,
  list: { path: () => '/audit-logs', defaultParams: () => ({ limit: 100 }) },
  titleOf: (a) => a.action || 'Activity', subtitleOf: (a) => [a.module, a.user_name || nm(a.user_id), fmtDate(a.created_at)].filter(Boolean).join(' · '),
  badgeOf: (a) => (a.status_code ? { text: String(a.status_code), color: a.status_code >= 400 ? TONE.bad : TONE.good } : null),
};

export const MODULES = {
  branches, users, followups, quotations, invoices, auditLog,
  ...PURCHASE_MODULES,
  ...HR_MODULES,
};

// Sections shown in the "More" menu — mirrors the web sidebar.
// `screen` entries open a native screen; `module` entries open the module screens.
export const MENU = [
  { title: 'Company', items: [
    { label: 'Branch Management', icon: 'source-branch', color: '#2563EB', module: 'branches', perm: 'branch' },
    { label: 'User Management', icon: 'account-key-outline', color: '#7C3AED', module: 'users', perm: 'users' },
    { label: 'Roles & Permissions', icon: 'shield-lock-outline', color: '#DC2626', screen: 'RolePermissions', perm: 'users', action: 'manage_permissions' },
    { label: 'Staff App Management', icon: 'cellphone-account', color: '#0891B2', screen: 'StaffList', perm: 'staff' },
  ] },
  { title: 'Products', items: [
    { label: 'Product List', icon: 'package-variant-closed', color: '#2563EB', screen: 'ProductManagement', perm: 'products' },
    { label: 'Partner Products', icon: 'store-outline', color: '#7C3AED', screen: 'PartnerProducts', perm: 'products' },
    { label: 'Categories & Brands', icon: 'shape-outline', color: '#D97706', screen: 'CategoryBrandManager', perm: 'products' },
    { label: 'Recycle Bin', icon: 'delete-restore', color: '#DC2626', screen: 'ProductRecycleBin', perm: 'products', action: 'view_deleted' },
  ] },
  { title: 'Purchase', items: [
    { label: 'Supplier Management', icon: 'truck-outline', color: '#0891B2', module: 'suppliers', perm: 'suppliers' },
    { label: 'Purchase Requisition', icon: 'clipboard-list-outline', color: '#D97706', module: 'requisitions', perm: 'purchases' },
    { label: 'Purchase Orders', icon: 'file-document-multiple-outline', color: '#2563EB', module: 'purchaseOrders', perm: 'purchases' },
    { label: 'Marketplace POs', icon: 'storefront-outline', color: '#7C3AED', module: 'marketplacePOs', perm: 'purchases' },
    { label: 'Purchase Management', icon: 'cart-outline', color: '#059669', module: 'purchases', perm: 'purchases' },
    { label: 'Goods Receipt (GRN)', icon: 'package-down', color: '#0891B2', module: 'grns', perm: 'purchases' },
    { label: 'Quality Inspection', icon: 'clipboard-check-outline', color: '#059669', module: 'qualityInspections', perm: 'purchases' },
    { label: 'Purchase Invoices', icon: 'receipt-text-outline', color: '#D97706', module: 'purchaseInvoices', perm: 'purchases' },
    { label: 'Purchase Returns', icon: 'undo-variant', color: '#DC2626', module: 'purchaseReturns', perm: 'purchases' },
    { label: 'Purchase Ledger', icon: 'book-open-page-variant-outline', color: '#2563EB', screen: 'PurchaseLedger', perm: 'stone_calc' },
  ] },
  { title: 'Purchase Reports', items: [
    { label: 'Purchase Register', icon: 'chart-box-outline', color: '#2563EB', module: 'prRegister', perm: 'purchase_reports' },
    { label: 'Supplier-wise', icon: 'chart-box-outline', color: '#7C3AED', module: 'prSupplier', perm: 'purchase_reports' },
    { label: 'Product-wise', icon: 'chart-box-outline', color: '#0891B2', module: 'prProduct', perm: 'purchase_reports' },
    { label: 'Pending POs', icon: 'chart-box-outline', color: '#D97706', module: 'prPending', perm: 'purchase_reports' },
    { label: 'GRN Report', icon: 'chart-box-outline', color: '#059669', module: 'prGrn', perm: 'purchase_reports' },
    { label: 'Returns Report', icon: 'chart-box-outline', color: '#DC2626', module: 'prReturns', perm: 'purchase_reports' },
    { label: 'Supplier Outstanding', icon: 'chart-box-outline', color: '#B45309', module: 'prOutstanding', perm: 'purchase_reports' },
  ] },
  { title: 'Inventory', items: [
    { label: 'Inventory', icon: 'warehouse', color: '#2563EB', screen: 'Inventory', perm: 'inventory' },
    { label: 'Warehouses', icon: 'home-group', color: '#7C3AED', screen: 'WarehouseList', perm: 'warehouses' },
    { label: 'Stock Transfer', icon: 'swap-horizontal', color: '#0891B2', screen: 'StockTransfer', perm: 'stock_transfer' },
    { label: 'Stock In / Out', icon: 'plus-minus-variant', color: '#059669', screen: 'StockAdjust', perm: 'inventory' },
    { label: 'Sample Management', icon: 'palette-swatch-outline', color: '#D97706', module: 'samples', perm: 'inventory' },
    { label: 'Damaged Stock', icon: 'alert-octagon-outline', color: '#DC2626', module: 'damages', perm: 'damage_breakage' },
  ] },
  { title: 'Marketplace', items: [
    { label: 'Enquiries', icon: 'message-text-outline', color: '#FD5C02', screen: 'Enquiries', perm: 'enquiries' },
    { label: 'New Product Enquiry', icon: 'message-plus-outline', color: '#FD5C02', screen: 'NewProductEnquiry', perm: 'enquiries' },
    { label: 'Showroom Enquiries', icon: 'storefront-outline', color: '#0891B2', screen: 'ShowroomEnquiries', perm: 'enquiries' },
    { label: 'Orders', icon: 'clipboard-text-outline', color: '#2563EB', screen: 'OrderList', perm: 'orders' },
    { label: 'Dispatch', icon: 'truck-delivery-outline', color: '#0891B2', screen: 'DispatchTracking', perm: 'dispatches' },
  ] },
  { title: 'CRM', items: [
    { label: 'Customers', icon: 'account-group-outline', color: '#7C3AED', screen: 'CustomerList', perm: 'customers' },
    { label: 'Leads', icon: 'account-search-outline', color: '#2563EB', screen: 'LeadList', perm: 'leads' },
    { label: 'Follow-ups', icon: 'calendar-check-outline', color: '#D97706', module: 'followups', perm: 'followups' },
  ] },
  { title: 'Finance', items: [
    { label: 'Quotation Manager', icon: 'file-sign', color: '#2563EB', module: 'quotations', perm: 'quotations' },
    { label: 'Invoice Management', icon: 'file-document-outline', color: '#FD5C02', module: 'invoices', perm: 'invoices' },
    { label: 'Sales Entry', icon: 'pencil-plus-outline', color: '#059669', screen: 'SalesEntry', perm: 'sales' },
    { label: 'Sales List', icon: 'format-list-bulleted', color: '#01152D', screen: 'SalesList', perm: 'sales' },
    { label: 'Sales Report', icon: 'chart-bar', color: '#2563EB', screen: 'SalesReport', perm: 'sales' },
    { label: 'Expenses', icon: 'receipt-text-outline', color: '#DC2626', screen: 'ExpenseList', perm: 'expenses' },
    { label: 'Expense Report', icon: 'chart-line', color: '#7C3AED', screen: 'ExpenseReport', perm: 'expenses' },
    { label: 'Payment Receivable', icon: 'cash-plus', color: '#059669', screen: 'PaymentReceivable', perm: 'payments' },
    { label: 'Payment Payable', icon: 'cash-minus', color: '#DC2626', screen: 'PaymentPayable', perm: 'payments' },
    { label: 'Payment Verification', icon: 'shield-check-outline', color: '#2563EB', screen: 'PaymentVerification', perm: 'payments' },
    { label: 'Accounts', icon: 'book-account-outline', color: '#0891B2', screen: 'Accounts', perm: 'accounts' },
    { label: 'Profit & Loss', icon: 'trending-up', color: '#059669', screen: 'PLDashboard', perm: 'profit_loss' },
  ] },
  { title: 'HR', items: [
    { label: 'HR Dashboard', icon: 'view-dashboard-outline', color: '#F26522', screen: 'HrDashboard', perm: 'employees' },
    { label: 'Departments', icon: 'domain', color: '#2563EB', module: 'departments', perm: 'employee_master' },
    { label: 'Designations', icon: 'badge-account-horizontal-outline', color: '#7C3AED', module: 'designations', perm: 'employee_master' },
    { label: 'Employees', icon: 'account-tie-outline', color: '#0891B2', module: 'employees', perm: 'employees' },
    { label: 'Attendance', icon: 'calendar-clock-outline', color: '#059669', module: 'attendance', perm: 'employees' },
    { label: 'Salary / Payroll', icon: 'cash-multiple', color: '#D97706', screen: 'Payroll', perm: 'employees' },
    { label: 'Leave Management', icon: 'beach', color: '#2563EB', module: 'leaves', perm: 'leave' },
    { label: 'Leave Types', icon: 'shape-outline', color: '#7C3AED', module: 'leaveTypes', perm: 'leave' },
    { label: 'Onboarding', icon: 'account-plus-outline', color: '#059669', module: 'onboarding', perm: 'onboarding' },
    { label: 'Exit Management', icon: 'exit-run', color: '#DC2626', module: 'exits', perm: 'exit_mgmt' },
    { label: 'HR & Payroll Settings', icon: 'cog-outline', color: '#64748B', screen: 'HrSettings', perm: 'hr_settings' },
    { label: 'Employee Document Vault', icon: 'folder-account-outline', color: '#0891B2', screen: 'EmployeeDocuments', perm: 'employee_master' },
  ] },
  { title: 'My Space', items: [
    { label: 'My Profile', icon: 'account-circle-outline', color: '#01152D', screen: 'Profile' },
    { label: 'My Leave', icon: 'beach', color: '#2563EB', module: 'myLeave', perm: 'employees' },
    { label: 'My Attendance', icon: 'calendar-account-outline', color: '#059669', module: 'myAttendance', perm: 'employees' },
    { label: 'My Payslips', icon: 'cash-check', color: '#D97706', module: 'myPayslips', perm: 'employees' },
  ] },
  { title: 'Reports & Analytics', items: [
    { label: 'Dashboard Analytics', icon: 'chart-arc', color: '#7C3AED', screen: 'AnalyticsDashboard', perm: 'reports' },
    { label: 'Report Center', icon: 'file-chart-outline', color: '#2563EB', screen: 'ReportCenter', perm: 'reports' },
  ] },
  { title: 'System', items: [
    { label: 'Notifications', icon: 'bell-outline', color: '#FD5C02', screen: 'NotificationList' },
    { label: 'Document Management', icon: 'folder-outline', color: '#0891B2', screen: 'DocumentList', perm: 'documents' },
    { label: 'Subscription', icon: 'star-circle-outline', color: '#D97706', screen: 'SubscriptionPlan', perm: 'subscriptions' },
    { label: 'Activity History', icon: 'history', color: '#64748B', module: 'auditLog', perm: 'audit' },
  ] },
  { title: 'Tools', items: [
    { label: 'Stone Calculator', icon: 'calculator-variant-outline', color: '#2563EB', screen: 'StoneCalculation', perm: 'stone_calc' },
  ] },
];
