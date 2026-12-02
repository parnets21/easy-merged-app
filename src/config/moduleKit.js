// src/config/moduleKit.js
// Shared helpers for the module registry (formatting, badges, lookups, totals).
export const TONE = {
  good: '#059669', warn: '#D97706', bad: '#DC2626', info: '#2563EB', neutral: '#64748B',
};

const GOOD = ['Approved', 'Active', 'Paid', 'paid', 'Done', 'Completed', 'Present', 'Accepted', 'accepted', 'Settled', 'Delivered', 'Closed', 'Received', 'Fully Received', 'Verified', 'Signed', 'converted', 'Returned', 'Cost Recovered'];
const BAD  = ['Rejected', 'Cancelled', 'Missed', 'Absent', 'Inactive', 'cancelled', 'expired', 'overdue', 'Overdue', 'Terminated', 'Damaged', 'Due'];
const WARN = ['Pending', 'Pending Approval', 'Late', 'Half Day', 'Notice', 'Partial', 'Partially Received', 'Partially Paid', 'partially_paid', 'Unpaid', 'sent', 'Sent', 'Sent to Seller', 'Processed', 'Issued', 'Partially Returned', 'Awaiting Approval', 'Cost Pending', 'Draft', 'draft'];

export const toneOf = (s) => {
  if (GOOD.includes(s)) return TONE.good;
  if (BAD.includes(s)) return TONE.bad;
  if (WARN.includes(s)) return TONE.warn;
  return TONE.neutral;
};

export const fmtDate = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
export const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const idOf = (v) => (v && typeof v === 'object' ? v._id : v);
export const nm = (v, k = 'name') => (v && typeof v === 'object' ? v[k] : v) || '';
export const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const badge = (key = 'status') => (it) => (it[key] ? { text: String(it[key]).replace(/_/g, ' '), color: toneOf(it[key]) } : null);
export const opts = (...a) => a.map(v => ({ value: v, label: v }));
export const UNIT_OPTS = opts('Box', 'Pcs', 'Sqft', 'Sqm', 'Kg', 'Nos');
export const GST_OPTS = [0, 5, 12, 18, 28].map(v => ({ value: String(v), label: `${v}%` }));

// A status-change button: PATCH `path` with { status, remarks? }.
export const statusAction = (label, status, from, { perm = 'approve', danger = false, prompt = null, path, method = 'PATCH', each, stay } = {}) => ({
  label, perm, danger, prompt, each, stay,
  when: (it) => (Array.isArray(from) ? from.includes(it.status) : from === undefined ? true : it.status === from),
  method, path,
  body: (it, input) => ({ status, ...(input ? { remarks: input } : {}) }),
});

// Product picker used inside item rows. `rate` = which product field fills the rate input.
export const productItemLookup = (rateFrom, extraFill = {}) => ({
  key: 'product_id', label: 'Product', type: 'lookup',
  lookup: {
    path: '/products', params: { limit: 300 }, labelKey: 'product_name',
    label: (p) => `${p.name}${p.code ? ` (${p.code})` : ''}`,
    sub: (p) => [p.brand_name, p.size, p.finish].filter(Boolean).join(' · '),
    fill: {
      product_name: 'name', unit: (p) => p.unit || '', gst_percent: (p) => (p.gst_percent ?? 18),
      ...(rateFrom ? { rate: (p) => num(p[rateFrom]) || num(p.selling_price) || num(p.mrp) || '' } : {}),
      ...extraFill,
    },
  },
});

// Employee picker (same list the web HR pages use).
export const EMP_LOOKUP = { path: '/employees', params: { limit: 300 }, label: (e) => `${e.name}${e.emp_code ? ` (${e.emp_code})` : ''}`, sub: (e) => [e.designation, e.department].filter(Boolean).join(' · ') };

// Line math shared by purchase orders / invoices / quotations (same formula as the web).
export function lineAmounts(row, { qty = 'qty', rate = 'rate', disc = 'disc', gst = 'gst_percent' } = {}) {
  const base = num(row[qty]) * num(row[rate]) * (1 - num(row[disc]) / 100);
  const gstAmt = base * (row[gst] === undefined || row[gst] === '' ? 18 : num(row[gst])) / 100;
  return { taxable: r2(base), gst: r2(gstAmt), total: r2(base + gstAmt) };
}
export function sumLines(items = [], keys) {
  return items.reduce((t, r) => {
    const a = lineAmounts(r, keys);
    return { taxable: t.taxable + a.taxable, gst: t.gst + a.gst, total: t.total + a.total };
  }, { taxable: 0, gst: 0, total: 0 });
}
