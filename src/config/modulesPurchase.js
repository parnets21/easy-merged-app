// src/config/modulesPurchase.js
// Purchase & Inventory modules (same endpoints / payloads as the web pages).
import {
  TONE, toneOf, fmtDate, inr, nm, num, r2, badge, opts, UNIT_OPTS, GST_OPTS, statusAction,
  productItemLookup, lineAmounts, sumLines,
} from './moduleKit';
import { call } from '../services/moduleService';

const SUPPLIER_LOOKUP = { path: '/suppliers', labelKey: 'supplier_name', label: (s) => s.name, sub: (s) => [s.mobile, s.city].filter(Boolean).join(' · '), fill: { supplier_name: 'name' } };
const WAREHOUSE_LOOKUP = { path: '/warehouses', labelKey: 'warehouse_name', label: (w) => w.name, sub: (w) => w.city || '', fill: { warehouse_name: 'name' } };
const APPROVERS = ['Company Owner', 'Manager', 'Super Admin'];
const isApprover = (u) => APPROVERS.includes(u?.role);

const suppliers = {
  id: 'suppliers', title: 'Suppliers', icon: 'truck-outline', perm: 'suppliers',
  list: { path: () => '/suppliers', search: 'search' },
  titleOf: (s) => s.name, subtitleOf: (s) => [s.mobile, s.city, s.gst_number].filter(Boolean).join(' · '),
  badgeOf: (s) => (s.outstanding > 0 ? { text: `Due ${inr(s.outstanding)}`, color: TONE.warn } : null),
  detailPath: (u, it) => `/suppliers/${it._id}`,
  fields: [
    { key: 'name', label: 'Supplier Name', required: true },
    { key: 'mobile', label: 'Mobile', keyboard: 'phone-pad', pattern: /^\d{10}$/, patternMessage: 'Mobile must be 10 digits' },
    { key: 'email', label: 'Email', keyboard: 'email-address', type: 'email' },
    { key: 'gst_number', label: 'GST Number', upper: true },
    { key: 'address', label: 'Address' },
    { key: 'city', label: 'City' },
    { key: 'state', label: 'State' },
    { key: 'credit_days', label: 'Credit Days', type: 'number', default: '30' },
    { key: 'is_active', label: 'Active', type: 'boolean', editOnly: true, default: true },
  ],
  create: { path: () => '/suppliers' },
  update: { method: 'PUT', path: (u, it) => `/suppliers/${it._id}` },
  remove: { path: (u, it) => `/suppliers/${it._id}` },
};

const requisitions = {
  id: 'requisitions', title: 'Purchase Requisitions', icon: 'clipboard-list-outline', perm: 'purchases',
  list: { path: () => '/purchase-requisitions', search: 'search' },
  statuses: ['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Converted to PO', 'Cancelled'],
  titleOf: (r) => r.requisition_no || 'Requisition', subtitleOf: (r) => [r.supplier_name, r.priority, fmtDate(r.required_date)].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  detailPath: (u, it) => `/purchase-requisitions/${it._id}`,
  fields: [
    { key: 'supplier_id', label: 'Supplier', type: 'lookup', lookup: SUPPLIER_LOOKUP },
    { key: 'warehouse_id', label: 'Warehouse', type: 'lookup', lookup: WAREHOUSE_LOOKUP },
    { key: 'required_date', label: 'Required Date', type: 'date' },
    { key: 'priority', label: 'Priority', type: 'select', options: opts('Low', 'Medium', 'High', 'Urgent'), default: 'Medium' },
    { key: 'reason', label: 'Reason' },
    { key: 'remarks', label: 'Remarks', type: 'multiline' },
    { key: 'items', label: 'Items', type: 'items', required: true, item: [
      productItemLookup(null, { gst_percent: () => '' }),
      { key: 'product_name', label: 'Product Name', required: true },
      { key: 'quantity', label: 'Quantity', type: 'number', required: true },
      { key: 'unit', label: 'Unit', type: 'select', options: UNIT_OPTS, default: 'Box' },
      { key: 'remarks', label: 'Remarks' },
    ] },
  ],
  create: { path: () => '/purchase-requisitions' },
  update: { method: 'PUT', path: (u, it) => `/purchase-requisitions/${it._id}`, when: (it) => it.status === 'Draft' },
  remove: { path: (u, it) => `/purchase-requisitions/${it._id}`, when: (it) => ['Draft', 'Rejected', 'Cancelled'].includes(it.status) },
  submitModes: [
    { label: 'Save as Draft' },
    { label: 'Save & Submit for Approval', after: (doc) => call('PATCH', `/purchase-requisitions/${doc._id}/status`, { status: 'Pending Approval' }) },
  ],
  actions: [
    statusAction('Submit for Approval', 'Pending Approval', 'Draft', { perm: 'edit', path: (u, it) => `/purchase-requisitions/${it._id}/status` }),
    statusAction('Approve', 'Approved', 'Pending Approval', { path: (u, it) => `/purchase-requisitions/${it._id}/status`, prompt: { label: 'Remarks (optional)' } }),
    statusAction('Reject', 'Rejected', 'Pending Approval', { danger: true, path: (u, it) => `/purchase-requisitions/${it._id}/status`, prompt: { label: 'Reason for rejection', required: true } }),
    statusAction('Cancel', 'Cancelled', ['Draft', 'Pending Approval', 'Approved'], { perm: 'cancel', danger: true, path: (u, it) => `/purchase-requisitions/${it._id}/status` }),
    { label: 'Convert to Purchase Order', perm: 'create', method: 'POST', path: (u, it) => `/purchase-requisitions/${it._id}/convert-to-po`, when: (it) => it.status === 'Approved' },
  ],
};

// ── Purchase Orders (internal supplier POs) ─────────────────────────────────
const poItemTotals = (values) => {
  const rows = (values.items || []).filter(r => num(r.quantity) > 0 || r.product_name);
  const t = sumLines(rows, { qty: 'quantity', rate: 'rate', disc: 'discount', gst: 'gst_percent' });
  const freight = num(values.freight_charges); const other = num(values.other_charges);
  return [
    ['Subtotal (after discount)', inr(t.taxable)],
    ['GST', inr(t.gst)],
    ['Freight + other', inr(freight + other)],
    ['Grand total', inr(t.taxable + t.gst + freight + other)],
  ];
};

const purchaseOrders = {
  id: 'purchaseOrders', title: 'Purchase Orders', icon: 'file-document-multiple-outline', perm: 'purchases',
  list: { path: () => '/purchase-orders', search: 'search' },
  statuses: ['Draft', 'Pending Approval', 'Approved', 'Sent', 'Partially Received', 'Fully Received', 'Cancelled', 'Closed'],
  titleOf: (p) => p.po_number || 'Purchase Order',
  subtitleOf: (p) => [p.supplier_name, fmtDate(p.date || p.created_at), p.grand_total != null ? inr(p.grand_total) : ''].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  detailPath: (u, it) => `/purchase-orders/${it._id}`,
  formTitle: 'Purchase Order',
  fields: [
    { key: 'supplier_id', label: 'Supplier', type: 'lookup', required: true, lookup: SUPPLIER_LOOKUP },
    { key: 'warehouse_id', label: 'Deliver to Warehouse', type: 'lookup', lookup: WAREHOUSE_LOOKUP },
    { key: 'date', label: 'PO Date', type: 'date', default: 'today' },
    { key: 'expected_delivery_date', label: 'Expected Delivery', type: 'date' },
    { key: 'payment_terms', label: 'Payment Terms', default: 'Net 30' },
    { key: 'freight_charges', label: 'Freight Charges (₹)', type: 'number' },
    { key: 'other_charges', label: 'Other Charges (₹)', type: 'number' },
    { key: 'remarks', label: 'Remarks', type: 'multiline' },
    { key: 'items', label: 'Items', type: 'items', required: true,
      rowTotal: (r) => `Line total: ${inr(lineAmounts(r, { qty: 'quantity', rate: 'rate', disc: 'discount', gst: 'gst_percent' }).total)}`,
      item: [
        productItemLookup('purchase_price'),
        { key: 'product_name', label: 'Product Name', required: true },
        { key: 'quantity', label: 'Quantity', type: 'number', required: true, min: 0.001 },
        { key: 'unit', label: 'Unit', type: 'select', options: UNIT_OPTS, default: 'Box' },
        { key: 'rate', label: 'Rate (₹)', type: 'number', required: true },
        { key: 'discount', label: 'Discount %', type: 'number', max: 100 },
        { key: 'gst_percent', label: 'GST %', type: 'select', options: GST_OPTS, default: '18' },
      ] },
  ],
  totals: poItemTotals,
  validate: (v) => {
    const e = {};
    if (v.supplier_id && !v.supplier_id.id) e.supplier_id = 'Select a supplier';
    return e;
  },
  create: { path: () => '/purchase-orders' },
  update: { method: 'PUT', path: (u, it) => `/purchase-orders/${it._id}`, when: (it) => ['Draft', 'Pending Approval'].includes(it.status) },
  remove: { path: (u, it) => `/purchase-orders/${it._id}`, when: (it) => ['Draft', 'Cancelled'].includes(it.status) },
  submitModes: [
    { label: 'Save as Draft' },
    { label: 'Save & Submit for Approval', after: (doc) => call('PATCH', `/purchase-orders/${doc._id}/status`, { status: 'Pending Approval' }) },
  ],
  actions: [
    statusAction('Submit for Approval', 'Pending Approval', 'Draft', { perm: 'edit', path: (u, it) => `/purchase-orders/${it._id}/status` }),
    statusAction('Approve', 'Approved', 'Pending Approval', { path: (u, it) => `/purchase-orders/${it._id}/status`, prompt: { label: 'Remarks (optional)' } }),
    { label: 'Send to Supplier', perm: 'edit', method: 'PATCH', path: (u, it) => `/purchase-orders/${it._id}/send`, when: (it) => it.status === 'Approved' },
    statusAction('Close', 'Closed', ['Sent', 'Approved', 'Partially Received', 'Fully Received'], { perm: 'complete', path: (u, it) => `/purchase-orders/${it._id}/status` }),
    statusAction('Cancel', 'Cancelled', ['Draft', 'Pending Approval', 'Approved', 'Sent'], { perm: 'cancel', danger: true, path: (u, it) => `/purchase-orders/${it._id}/status` }),
  ],
  detailLinks: [{
    label: 'Receive Goods (create GRN)', screen: 'GRNForm', params: (it) => ({ poId: it._id }),
    when: (it) => ['Approved', 'Sent', 'Partially Received'].includes(it.status),
  }],
};

// ── Marketplace POs (buyer side + incoming for the seller) ─────────────────
const mpActions = {
  edit: (po, u) => ['Draft', 'Pending Approval'].includes(po.status) && (isApprover(u) || String(po.created_by) === String(u?._id)),
  send: (po, u) => isApprover(u) && ['Draft', 'Pending Approval'].includes(po.status),
  reject: (po, u) => isApprover(u) && po.status === 'Pending Approval',
  cancel: (po, u) => ['Draft', 'Pending Approval', 'Sent to Seller'].includes(po.status) && (isApprover(u) || (String(po.created_by) === String(u?._id) && po.status !== 'Sent to Seller')),
  receive: (po) => ['Accepted', 'Processing', 'Partially Dispatched', 'Dispatched'].includes(po.status),
};

const marketplaceIncoming = {
  id: 'marketplaceIncoming', title: 'Incoming Purchase Order', icon: 'inbox-arrow-down-outline', perm: 'purchases', readOnly: true,
  list: { path: () => '/purchase-orders/incoming', search: 'search' },
  titleOf: (p) => p.po_number || 'Purchase Order', subtitleOf: (p) => [nm(p.buyer) || p.buyer_name, fmtDate(p.date || p.created_at), p.grand_total != null ? inr(p.grand_total) : ''].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  detailPath: (u, it) => `/purchase-orders/incoming/${it._id}`,
  detailLinks: [{ label: 'Accept / Reject', screen: 'MarketplacePODecision', params: (it) => ({ poId: it._id }), when: (it, u) => isApprover(u) && it.status === 'Sent to Seller' }],
};

const marketplacePOs = {
  id: 'marketplacePOs', title: 'Marketplace Purchase Orders', icon: 'storefront-outline', perm: 'purchases',
  list: {
    path: () => '/purchase-orders/marketplace', search: 'search',
    tabs: [
      { label: 'My POs', path: () => '/purchase-orders/marketplace' },
      { label: 'Incoming', path: () => '/purchase-orders/incoming', moduleId: 'marketplaceIncoming', canCreate: false },
    ],
  },
  statuses: ['Draft', 'Pending Approval', 'Sent to Seller', 'Accepted', 'Rejected', 'Processing', 'Partially Dispatched', 'Dispatched', 'Completed', 'Cancelled'],
  titleOf: (p) => p.po_number || 'Marketplace PO',
  subtitleOf: (p) => [nm(p.seller) || p.seller_name || nm(p.buyer), fmtDate(p.date || p.created_at), p.grand_total != null ? inr(p.grand_total) : ''].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  detailPath: (u, it) => `/purchase-orders/marketplace/${it._id}`,
  create: { path: () => '/purchase-orders/marketplace' }, createRoute: 'MarketplacePOForm', createLabel: 'New PO',
  update: { when: (it, u) => mpActions.edit(it, u) }, editRoute: 'MarketplacePOForm',
  actions: [
    { label: 'Send to Seller', perm: 'edit', method: 'PATCH', path: (u, it) => `/purchase-orders/marketplace/${it._id}/send-to-seller`, when: (it, u) => mpActions.send(it, u), body: () => ({ remarks: '' }) },
    { label: 'Reject PO', perm: 'approve', danger: true, method: 'PATCH', path: (u, it) => `/purchase-orders/marketplace/${it._id}/reject`, when: (it, u) => mpActions.reject(it, u), prompt: { label: 'Reason', required: true }, body: (it, input) => ({ reason: input }) },
    { label: 'Cancel PO', perm: 'cancel', danger: true, method: 'PATCH', path: (u, it) => `/purchase-orders/marketplace/${it._id}/cancel`, when: (it, u) => mpActions.cancel(it, u), prompt: { label: 'Reason (optional)' }, body: (it, input) => ({ reason: input || '' }) },
  ],
  detailLinks: [{ label: 'Receive Goods (create GRN)', screen: 'GRNForm', params: (it) => ({ poId: it._id }), when: (it) => mpActions.receive(it) }],
};

// ── GRN ─────────────────────────────────────────────────────────────────────
const grns = {
  id: 'grns', title: 'Goods Receipt (GRN)', icon: 'package-down', perm: 'purchases',
  list: { path: () => '/grns', search: 'search' },
  statuses: ['Draft', 'Pending', 'Approved', 'Cancelled'],
  titleOf: (g) => g.grn_number || 'GRN', subtitleOf: (g) => [g.supplier_name, g.po_number, fmtDate(g.grn_date)].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  detailPath: (u, it) => `/grns/${it._id}`,
  create: { path: () => '/grns' }, createRoute: 'GRNForm', createLabel: 'New GRN',
  update: { when: (it) => ['Draft', 'Pending'].includes(it.status) }, editRoute: 'GRNForm',
  actions: [
    { label: 'Submit for Approval', perm: 'edit', method: 'PUT', path: (u, it) => `/grns/${it._id}`, when: (it) => it.status === 'Draft', body: () => ({ status: 'Pending' }) },
    { label: 'Approve & Receive Stock', perm: 'approve', method: 'PATCH', path: (u, it) => `/grns/${it._id}/approve`, when: (it) => ['Pending', 'Draft'].includes(it.status), prompt: { label: 'Remarks (optional)' }, body: (it, input) => ({ remarks: input || '' }) },
    { label: 'Cancel', perm: 'cancel', danger: true, method: 'PATCH', path: (u, it) => `/grns/${it._id}/cancel`, when: (it) => ['Draft', 'Pending'].includes(it.status), prompt: { label: 'Reason', required: true }, body: (it, input) => ({ reason: input }) },
  ],
  remove: { path: (u, it) => `/grns/${it._id}`, when: (it) => ['Draft', 'Cancelled'].includes(it.status) },
};

const qualityInspections = {
  id: 'qualityInspections', title: 'Quality Inspection', icon: 'clipboard-check-outline', perm: 'purchases',
  list: { path: () => '/quality-inspections', search: 'search' },
  statuses: ['Pending', 'Approved', 'Rejected'],
  titleOf: (q) => q.qc_number || 'Inspection', subtitleOf: (q) => [q.grn_number, q.supplier_name, fmtDate(q.inspection_date)].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  detailPath: (u, it) => `/quality-inspections/${it._id}`,
  fields: [
    { key: 'grn_id', label: 'GRN', type: 'lookup', lookup: { path: '/grns', label: (g) => `${g.grn_number} · ${g.supplier_name || ''}`, fill: { grn_number: 'grn_number', supplier_name: 'supplier_name' } } },
    { key: 'inspection_date', label: 'Inspection Date', type: 'date', default: 'today' },
    { key: 'inspected_by', label: 'Inspected By' },
    { key: 'remarks', label: 'Remarks', type: 'multiline' },
    { key: 'items', label: 'Items', type: 'items', required: true, item: [
      { key: 'product_name', label: 'Product', required: true },
      { key: 'received_qty', label: 'Received Qty', type: 'number' },
      { key: 'first_quality', label: 'First Quality', type: 'number' },
      { key: 'second_quality', label: 'Second Quality', type: 'number' },
      { key: 'damaged', label: 'Damaged', type: 'number' },
      { key: 'rejected', label: 'Rejected', type: 'number' },
    ] },
  ],
  validate: (v) => {
    const e = {};
    (v.items || []).forEach((r, i) => {
      const received = num(r.received_qty);
      const split = num(r.first_quality) + num(r.second_quality) + num(r.damaged) + num(r.rejected);
      if (received > 0 && split > received) e.items = `Item ${i + 1}: quality split (${split}) is more than the received quantity (${received}).`;
    });
    return e;
  },
  create: { path: () => '/quality-inspections' },
  update: { method: 'PUT', path: (u, it) => `/quality-inspections/${it._id}`, when: (it) => it.status === 'Pending' },
  remove: { path: (u, it) => `/quality-inspections/${it._id}`, when: (it) => it.status !== 'Approved' },
  actions: [
    { label: 'Approve', perm: 'approve', method: 'PATCH', path: (u, it) => `/quality-inspections/${it._id}/approve`, when: (it) => it.status === 'Pending', prompt: { label: 'Remarks (optional)' }, body: (it, input) => ({ remarks: input || '' }) },
    { label: 'Reject', perm: 'approve', danger: true, method: 'PATCH', path: (u, it) => `/quality-inspections/${it._id}/reject`, when: (it) => it.status === 'Pending', prompt: { label: 'Reason for rejection', required: true }, body: (it, input) => ({ reason: input }) },
  ],
};

// ── Purchase Management (web: /purchases) — one bill = rows sharing bill_code ──
const groupBills = (rows) => {
  const map = new Map();
  rows.forEach((r) => {
    const key = r.bill_code || r._id;
    if (!map.has(key)) {
      map.set(key, {
        _id: key, bill_code: r.bill_code || '', supplier_name: r.supplier_name, supplier_id: r.supplier_id,
        warehouse_id: r.warehouse_id, warehouse_name: r.warehouse_name, invoice_number: r.invoice_number, delivery_number: r.delivery_number,
        purchase_date: r.purchase_date || r.created_at, due_date: r.due_date, status: r.status,
        payment_status: r.payment_status, notes: r.notes, total_amount: 0, amount_paid: 0, items: [], _rows: [],
      });
    }
    const g = map.get(key);
    g.total_amount += num(r.total_amount); g.amount_paid += num(r.amount_paid);
    g.items.push({ product_name: r.product_name, product_code: r.product_code, qty: r.qty, unit: r.unit, rate: r.rate, gst_percent: r.gst_percent, total_amount: r.total_amount, status: r.status });
    g._rows.push(r);   // the saved line itself: its _id / product_id / stock flag are needed to edit the bill
  });
  return [...map.values()].map(g => ({ ...g, total_amount: r2(g.total_amount), amount_paid: r2(g.amount_paid), balance: r2(g.total_amount - g.amount_paid) }));
};

// Same maths as the backend (purchaseController): GST is rounded to a whole rupee per line.
export const purchaseLine = (r) => {
  const amount = num(r.qty) * num(r.rate);
  const gst = Math.round(amount * (r.gst_percent === undefined || r.gst_percent === '' ? 18 : num(r.gst_percent)) / 100);
  return { amount, gst, total: amount + gst };
};
export const purchaseBillTotals = (items = []) => items.filter(r => num(r.qty) > 0 && num(r.rate) > 0)
  .reduce((t, r) => { const l = purchaseLine(r); return { taxable: t.taxable + l.amount, gst: t.gst + l.gst, total: t.total + l.total }; }, { taxable: 0, gst: 0, total: 0 });
const purchaseTotals = (values) => {
  const t = purchaseBillTotals(values.items);
  return [['Taxable amount', inr(t.taxable)], ['GST', inr(t.gst)], ['Bill total', inr(t.total)]];
};

// ── Editing a saved bill ──────────────────────────────────────────────────────
// The backend stores one Purchase row per product and edits them one at a time
// (PUT /purchases/:id), exactly as the web does. The backend refuses to edit a purchase once its goods
// were received (Received / Completed / Cancelled), so the stock, payable and ledger entries always
// describe the same quantity; the app applies the same rule so the button is not shown for those bills.
const PURCHASE_EDIT_ROLES = ['Company Owner', 'Manager', 'Accountant', 'Super Admin'];   // = procureRoles on PUT /purchases/:id
const PURCHASE_EDITABLE_STATUSES = ['Pending', 'Approved'];                                  // = EDITABLE_STATUSES in purchaseController
export const isPurchaseBillEditable = (bill, user) => {
  const rows = bill?._rows || [];
  return PURCHASE_EDIT_ROLES.includes(user?.role) && rows.length > 0
    && rows.every(r => PURCHASE_EDITABLE_STATUSES.includes(r.status) && !r.stock_in_done);
};
const day = (v) => (v ? String(v).slice(0, 10) : '');
/** Edit-form seed: header fields of the bill + one item per saved line (carrying the line id). */
export const purchaseEditSeed = (bill) => ({
  ...bill,
  purchase_date: day(bill.purchase_date), due_date: day(bill.due_date),
  items: (bill._rows || []).map(r => ({
    row_id: r._id, product_id: r.product_id, product_name: r.product_name, product_code: r.product_code,
    qty: r.qty, unit: r.unit, rate: r.rate, gst_percent: r.gst_percent ?? 18,
  })),
});
/** PUT body of one saved line: shared bill header + that line's own fields. */
export const purchaseLinePayload = (header, line) => ({
  supplier_id: header.supplier_id, supplier_name: header.supplier_name,
  warehouse_id: header.warehouse_id, warehouse_name: header.warehouse_name,
  invoice_number: header.invoice_number, delivery_number: header.delivery_number,
  purchase_date: header.purchase_date, due_date: header.due_date, notes: header.notes,
  product_id: line.product_id, product_code: line.product_code, product_name: line.product_name,
  qty: num(line.qty), unit: line.unit, rate: num(line.rate), gst_percent: num(line.gst_percent === undefined || line.gst_percent === '' ? 18 : line.gst_percent),
});
/** Save every line of the bill; if one fails the lines already saved are put back. */
export async function savePurchaseBill(bill, payload) {
  const saved = [];
  const header = {
    ...payload,
    supplier_name: payload.supplier_name || bill.supplier_name,
    // the backend only clears these when it receives an empty value
    warehouse_id: payload.warehouse_id || '',
    warehouse_name: payload.warehouse_id ? (payload.warehouse_name || bill.warehouse_name || '') : '',
    due_date: payload.due_date || '',
  };
  try {
    for (const line of payload.items || []) {
      const original = (bill._rows || []).find(r => String(r._id) === String(line.row_id));
      if (!original) throw new Error('A line of this bill could not be matched. Close the form and open the bill again.');
      const res = await call('PUT', `/purchases/${original._id}`, purchaseLinePayload(header, line));
      saved.push({ original, row: res?.data ?? res });
    }
  } catch (e) {
    for (const { original } of saved) {
      await call('PUT', `/purchases/${original._id}`, purchaseLinePayload(bill, original)).catch(() => {});
    }
    throw e;
  }
  const rows = (bill._rows || []).map(r => saved.find(s => String(s.original._id) === String(r._id))?.row || r);
  return groupBills(rows)[0];
}
const purchases = {
  id: 'purchases', title: 'Purchase Management', icon: 'cart-outline', perm: 'purchases',
  list: { path: () => '/purchases', search: 'search', group: groupBills },
  statuses: ['Pending', 'Approved', 'Received', 'Completed', 'Cancelled'],
  titleOf: (p) => p.bill_code || 'Purchase', subtitleOf: (p) => [p.supplier_name, fmtDate(p.purchase_date), inr(p.total_amount)].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  fields: [
    { key: 'supplier_id', label: 'Supplier', type: 'lookup', required: true, lookup: SUPPLIER_LOOKUP },
    { key: 'warehouse_id', label: 'Warehouse', type: 'lookup', lookup: WAREHOUSE_LOOKUP },
    { key: 'invoice_number', label: 'Supplier Invoice No.' },
    { key: 'delivery_number', label: 'Delivery / LR No.' },
    { key: 'purchase_date', label: 'Purchase Date', type: 'date', default: 'today' },
    { key: 'due_date', label: 'Payment Due Date', type: 'date', default: '+30d' },
    { key: 'notes', label: 'Notes', type: 'multiline' },
    { key: 'auto_receive', label: 'Receive stock immediately', type: 'boolean', createOnly: true },
    { key: 'items', label: 'Items', type: 'items', required: true, fixedRowsOnEdit: true,
      rowTotal: (r) => `Line total: ${inr(purchaseLine(r).total)}`,
      item: [
        productItemLookup('purchase_price', { product_code: 'code' }),
        { key: 'product_name', label: 'Product Name', required: true },
        { key: 'qty', label: 'Quantity', type: 'number', required: true, min: 0.001 },
        { key: 'unit', label: 'Unit', type: 'select', options: UNIT_OPTS, default: 'Box' },
        { key: 'rate', label: 'Rate (₹)', type: 'number', required: true },
        { key: 'gst_percent', label: 'GST %', type: 'select', options: GST_OPTS, default: '18' },
      ] },
  ],
  totals: purchaseTotals,
  create: { path: () => '/purchases' }, noDetail: true,
  // Edit a saved bill (Pending only): one PUT /purchases/:id per line, like the web.
  update: { run: (u, bill, payload) => savePurchaseBill(bill, payload), when: isPurchaseBillEditable },
  editSeed: purchaseEditSeed,
  actions: [
    { ...statusAction('Approve', 'Approved', 'Pending', { path: (u, r) => `/purchases/${r._id}/status`, each: (it) => it._rows }) },
    { ...statusAction('Mark Received (stock in)', 'Received', 'Approved', { perm: 'stock_in', path: (u, r) => `/purchases/${r._id}/status`, each: (it) => it._rows }) },
    { ...statusAction('Complete', 'Completed', 'Received', { perm: 'complete', path: (u, r) => `/purchases/${r._id}/status`, each: (it) => it._rows }) },
    { ...statusAction('Cancel', 'Cancelled', ['Pending', 'Approved'], { perm: 'cancel', danger: true, path: (u, r) => `/purchases/${r._id}/status`, each: (it) => it._rows }) },
    {
      label: 'Record Payment', perm: 'edit', method: 'PATCH', when: (it) => !!it.bill_code && it.status !== 'Cancelled',
      path: (u, it) => `/purchase-invoices/${encodeURIComponent(it.bill_code)}/payment`,
      prompt: { label: 'Total amount paid so far (₹)', required: true, keyboard: 'decimal-pad' },
      body: (it, input) => ({ amount_paid: Number(input) }),
    },
  ],
};

const purchaseInvoices = {
  id: 'purchaseInvoices', title: 'Purchase Invoices', icon: 'receipt-text-outline', perm: 'purchases',
  list: { path: () => '/purchase-invoices', search: 'search' },
  titleOf: (p) => p.bill_code || p.bill_no || p.invoice_no || 'Bill', subtitleOf: (p) => [p.supplier_name, fmtDate(p.purchase_date || p.created_at), p.total_amount != null ? inr(p.total_amount) : ''].filter(Boolean).join(' · '),
  badgeOf: (p) => (p.payment_status ? { text: p.payment_status, color: toneOf(p.payment_status) } : badge('status')(p)), readOnly: true,
  actions: [{
    label: 'Record Payment', perm: 'edit', method: 'PATCH', when: (it) => !!(it.bill_code || it.bill_no),
    path: (u, it) => `/purchase-invoices/${encodeURIComponent(it.bill_code || it.bill_no)}/payment`,
    prompt: { label: 'Total amount paid so far (₹)', required: true, keyboard: 'decimal-pad' },
    body: (it, input) => ({ amount_paid: Number(input) }),
  }],
};

const purchaseReturns = {
  id: 'purchaseReturns', title: 'Purchase Returns', icon: 'undo-variant', perm: 'purchases',
  list: { path: () => '/purchase-returns', search: 'search' },
  statuses: ['Draft', 'Pending', 'Approved', 'Completed', 'Cancelled'],
  titleOf: (r) => r.return_no || 'Return', subtitleOf: (r) => [r.supplier_name, fmtDate(r.return_date), r.total_return_value != null ? inr(r.total_return_value) : ''].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  detailPath: (u, it) => `/purchase-returns/${it._id}`,
  fields: [
    { key: 'supplier_id', label: 'Supplier', type: 'lookup', required: true, lookup: SUPPLIER_LOOKUP },
    { key: 'warehouse_id', label: 'Warehouse', type: 'lookup', lookup: WAREHOUSE_LOOKUP },
    { key: 'po_number', label: 'PO Number' },
    { key: 'grn_number', label: 'GRN Number' },
    { key: 'return_date', label: 'Return Date', type: 'date', default: 'today' },
    { key: 'reason', label: 'Reason' },
    { key: 'remarks', label: 'Remarks', type: 'multiline' },
    { key: 'items', label: 'Items', type: 'items', required: true,
      rowTotal: (r) => `Amount: ${inr(num(r.return_qty) * num(r.rate))}`,
      item: [
        productItemLookup('purchase_price', { gst_percent: () => '' }),
        { key: 'product_name', label: 'Product', required: true },
        { key: 'return_qty', label: 'Return Qty', type: 'number', required: true, min: 0.001 },
        { key: 'unit', label: 'Unit', type: 'select', options: UNIT_OPTS, default: 'Box' },
        { key: 'rate', label: 'Rate (₹)', type: 'number' },
        { key: 'batch_no', label: 'Batch No' },
        { key: 'reason', label: 'Reason' },
      ] },
  ],
  totals: (v) => [['Total return value', inr((v.items || []).reduce((a, r) => a + num(r.return_qty) * num(r.rate), 0))]],
  create: { path: () => '/purchase-returns' },
  update: { method: 'PUT', path: (u, it) => `/purchase-returns/${it._id}`, when: (it) => it.status === 'Draft' },
  remove: { path: (u, it) => `/purchase-returns/${it._id}`, when: (it) => ['Draft', 'Cancelled'].includes(it.status) },
  actions: [
    statusAction('Submit', 'Pending', 'Draft', { perm: 'edit', path: (u, it) => `/purchase-returns/${it._id}/status` }),
    statusAction('Approve (reduces stock)', 'Approved', 'Pending', { path: (u, it) => `/purchase-returns/${it._id}/status`, prompt: { label: 'Remarks (optional)' } }),
    statusAction('Mark Completed', 'Completed', 'Approved', { perm: 'complete', path: (u, it) => `/purchase-returns/${it._id}/status` }),
    statusAction('Cancel', 'Cancelled', ['Draft', 'Pending'], { perm: 'cancel', danger: true, path: (u, it) => `/purchase-returns/${it._id}/status` }),
  ],
};

// Purchase reports: one read-only list per report, same endpoints as the web.
const report = (id, title, path) => ({
  id, title, icon: 'chart-box-outline', perm: 'purchase_reports', readOnly: true,
  list: { path: () => `/purchase-reports/${path}`, defaultParams: () => ({}) },
  titleOf: (r) => r.supplier_name || r.product_name || r.po_number || r.grn_number || r.return_no || r.bill_code || r.name || title,
  subtitleOf: (r) => [r.total_amount != null ? inr(r.total_amount) : '', r.outstanding != null ? `Due ${inr(r.outstanding)}` : '', r.count != null ? `${r.count} records` : ''].filter(Boolean).join(' · '),
  badgeOf: (r) => (r.status ? { text: r.status, color: toneOf(r.status) } : null),
});

// ── Samples ─────────────────────────────────────────────────────────────────
const SAMPLE_STATUSES = ['Issued', 'Partially Returned', 'Returned', 'Damaged', 'Closed', 'Awaiting Approval', 'Approved', 'Rejected'];
const settleBody = (key) => (it, input, extra) => ({ items: extra.items, remarks: input || '', ...(key === 'refund' ? { refund_deposit: it.accounting === 'Deposit Held' } : { forfeit_deposit: false }) });
const outstandingQty = (i) => num(i.qty) - num(i.returned_qty) - num(i.damaged_qty);

const samples = {
  id: 'samples', title: 'Sample Management', icon: 'palette-swatch-outline', perm: 'inventory',
  list: { path: () => '/inventory/samples', search: 'search' },
  statuses: SAMPLE_STATUSES,
  titleOf: (s) => s.sample_no || 'Sample',
  subtitleOf: (s) => [s.direction === 'Inward' ? `From ${s.supplier_name || '—'}` : `To ${s.issued_to || '—'}`, fmtDate(s.issued_date || s.received_date || s.created_at)].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  detailPath: (u, it) => `/inventory/samples/${it._id}`,
  createOptions: [
    { label: 'Issue Sample (to customer / dealer)', moduleId: 'sampleIssue' },
    { label: 'Supplier Sample (received)', moduleId: 'sampleSupplier' },
  ],
  createLabel: 'New Sample',
  create: { path: () => '/inventory/samples' },
  // Print Bill: issued samples -> backend Sample Bill; supplier samples -> receipt of the stored sample.
  detailLinks: [{ label: 'Print Bill', screen: 'SampleBill', params: (it) => ({ sampleId: it._id }), when: (it) => !!it._id && it.status !== 'Rejected' }],
  actions: [
    { label: 'Return Items', perm: 'edit', method: 'POST', path: (u, it) => `/inventory/samples/${it._id}/return`, when: (it) => it.direction === 'Outward' && (it.items || []).some(i => outstandingQty(i) > 0), settle: { verb: 'return' }, body: settleBody('refund') },
    { label: 'Mark Damaged / Lost', perm: 'edit', danger: true, method: 'POST', path: (u, it) => `/inventory/samples/${it._id}/damage`, when: (it) => it.direction === 'Outward' && (it.items || []).some(i => outstandingQty(i) > 0), settle: { verb: 'mark damaged' }, body: settleBody('forfeit') },
    { label: 'Approve', perm: 'edit', method: 'POST', path: (u, it) => `/inventory/samples/${it._id}/approve`, when: (it) => it.direction === 'Inward' && it.status === 'Awaiting Approval', prompt: { label: 'Remarks (optional)' }, body: (it, input) => ({ remarks: input || '' }) },
    { label: 'Reject', perm: 'edit', danger: true, method: 'POST', path: (u, it) => `/inventory/samples/${it._id}/reject`, when: (it) => it.direction === 'Inward' && it.status === 'Awaiting Approval', prompt: { label: 'Reason', required: true }, body: (it, input) => ({ remarks: input }) },
    { label: 'Mark Cost Recovered', perm: 'edit', method: 'POST', path: (u, it) => `/inventory/samples/${it._id}/recover`, when: (it) => it.direction === 'Inward' && it.accounting === 'Cost Pending', prompt: { label: 'Note (optional)' }, body: (it, input) => ({ note: input || '' }) },
  ],
};

const sampleIssue = {
  id: 'sampleIssue', title: 'Issue Sample', formTitle: 'Sample', icon: 'palette-swatch-outline', perm: 'inventory', detailModule: 'samples',
  list: samples.list, titleOf: samples.titleOf, createLabel: 'Issue Sample',
  fields: [
    { key: 'customer_id', label: 'Customer (optional)', type: 'lookup', lookup: { path: '/customers', label: (c) => c.name, sub: (c) => c.mobile || '', fill: { issued_to: 'name', contact_number: 'mobile' } } },
    { key: 'issued_to', label: 'Issued To (company / person)', required: true },
    { key: 'issued_to_type', label: 'Issued To Type', type: 'select', options: opts('Dealer', 'Architect', 'Contractor', 'Customer', 'Builder', 'Interior Designer', 'Company', 'Other'), default: 'Customer' },
    { key: 'contact_number', label: 'Contact Number', keyboard: 'phone-pad', pattern: /^[0-9+\-\s]{6,15}$/, patternMessage: 'Contact number is not valid' },
    { key: 'expected_return_date', label: 'Expected Return Date', type: 'date' },
    { key: 'deposit_amount', label: 'Deposit Amount (₹)', type: 'number' },
    { key: 'deposit_collected', label: 'Deposit collected', type: 'boolean' },
    { key: 'remarks', label: 'Remarks', type: 'multiline' },
    { key: 'items', label: 'Sample Items', type: 'items', required: true, item: [
      { key: 'product_id', label: 'Product', type: 'lookup', required: true, lookup: { path: '/products', params: { limit: 300 }, labelKey: 'product_name', label: (p) => `${p.name}${p.code ? ` (${p.code})` : ''}`, sub: (p) => [p.brand_name, p.size].filter(Boolean).join(' · '), fill: { product_name: 'name' } } },
      { key: 'qty', label: 'Quantity', type: 'number', required: true, min: 0.001 },
      { key: 'qty_unit', label: 'Sent In', type: 'select', options: opts('Boxes', 'Pieces'), default: 'Boxes' },
      { key: 'oc_number', label: 'OC Number' },
      { key: 'price_per_piece', label: 'Price per Piece (₹)', type: 'number' },
      { key: 'warehouse_id', label: 'Warehouse', type: 'lookup', lookup: { path: '/warehouses', label: (w) => w.name, labelKey: 'warehouse_name' } },
      { key: 'shade', label: 'Shade' },
      { key: 'batch_no', label: 'Batch No' },
    ] },
  ],
  transform: (p) => ({
    ...p,
    recipient_kind: p.customer_id ? 'Customer' : 'Other',
    // product_name is only for typed items; catalogue items send product_id only
    items: (p.items || []).map(({ product_name, ...rest }) => rest),
  }),
  create: { path: () => '/inventory/samples' },
};

const sampleSupplier = {
  id: 'sampleSupplier', title: 'Supplier Sample', formTitle: 'Supplier Sample', icon: 'palette-swatch-outline', perm: 'inventory', detailModule: 'samples',
  list: samples.list, titleOf: samples.titleOf, createLabel: 'Record Supplier Sample',
  fields: [
    { key: 'supplier_id', label: 'Supplier', type: 'lookup', lookup: { path: '/suppliers', label: (s) => s.name, fill: { supplier_name: 'name', contact_number: 'mobile' } } },
    { key: 'supplier_name', label: 'Supplier Name', required: true },
    { key: 'contact_number', label: 'Contact Number', keyboard: 'phone-pad' },
    { key: 'received_date', label: 'Received Date', type: 'date', default: 'today' },
    { key: 'remarks', label: 'Remarks', type: 'multiline' },
    { key: 'items', label: 'Products', type: 'items', required: true, item: [
      { key: 'product_id', label: 'Catalogue Product (optional)', type: 'lookup', lookup: { path: '/products', params: { limit: 300 }, labelKey: 'product_name', label: (p) => p.name, fill: { product_name: 'name', unit: (p) => p.unit || '' } } },
      { key: 'product_name', label: 'Product Name', required: true },
      { key: 'qty', label: 'Quantity', type: 'number', required: true, min: 0.001 },
      { key: 'cost', label: 'Cost (₹)', type: 'number' },
      { key: 'unit', label: 'Unit' },
    ] },
  ],
  create: { path: () => '/inventory/samples/supplier' },
};

const damages = {
  id: 'damages', title: 'Damaged Stock', icon: 'alert-octagon-outline', perm: 'damage_breakage',
  list: { path: () => '/inventory/damages', search: 'search' },
  statuses: ['Pending', 'Approved', 'Rejected'],
  titleOf: (d) => d.product_name || d.damage_no || 'Damage', subtitleOf: (d) => [d.damage_no, `${d.quantity || 0} ${d.unit || ''}`, d.warehouse_name, fmtDate(d.damage_date)].filter(Boolean).join(' · '),
  badgeOf: badge('status'),
  detailPath: (u, it) => `/inventory/damages/${it._id}`,
  fields: [
    { key: 'product_id', label: 'Product', type: 'lookup', required: true, lookup: { path: '/products', params: { limit: 300 }, label: (p) => `${p.name}${p.code ? ` (${p.code})` : ''}`, fill: { product_name: 'name', unit: 'unit' } } },
    { key: 'warehouse_id', label: 'Warehouse', type: 'lookup', required: true, lookup: WAREHOUSE_LOOKUP },
    { key: 'damage_date', label: 'Damage Date', type: 'date', default: 'today' },
    { key: 'quantity', label: 'Quantity', type: 'number', required: true, min: 0.001 },
    { key: 'unit', label: 'Unit', type: 'select', options: UNIT_OPTS, default: 'Box' },
    { key: 'damage_reason', label: 'Reason' },
    { key: 'batch_no', label: 'Batch No' },
    { key: 'lot_no', label: 'Lot No' },
    { key: 'reported_by', label: 'Reported By' },
    { key: 'remarks', label: 'Remarks', type: 'multiline' },
  ],
  create: { path: () => '/inventory/damages' },
  update: { method: 'PUT', path: (u, it) => `/inventory/damages/${it._id}`, when: (it) => it.status === 'Pending' },
  remove: { path: (u, it) => `/inventory/damages/${it._id}`, when: (it) => it.status === 'Pending' },
  actions: [
    { label: 'Approve (deducts stock)', perm: 'approve', method: 'PATCH', path: (u, it) => `/inventory/damages/${it._id}/approve`, when: (it) => it.status === 'Pending', prompt: { label: 'Remarks (optional)' }, body: (it, input) => ({ remarks: input || '' }) },
  ],
};

export const PURCHASE_MODULES = {
  suppliers, requisitions, purchaseOrders, marketplaceIncoming, marketplacePOs, grns, qualityInspections,
  purchases, purchaseInvoices, purchaseReturns, samples, sampleIssue, sampleSupplier, damages,
  prRegister: report('prRegister', 'Purchase Register', 'register'),
  prSupplier: report('prSupplier', 'Supplier-wise Purchases', 'supplier-wise'),
  prProduct: report('prProduct', 'Product-wise Purchases', 'product-wise'),
  prPending: report('prPending', 'Pending POs', 'pending-pos'),
  prGrn: report('prGrn', 'GRN Report', 'grn'),
  prReturns: report('prReturns', 'Purchase Returns Report', 'returns'),
  prOutstanding: report('prOutstanding', 'Supplier Outstanding', 'outstanding'),
};
