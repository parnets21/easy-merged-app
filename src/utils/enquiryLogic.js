// src/utils/enquiryLogic.js
//
// Pure Enquiry Management rules, ported from the web app
// (EzyEnquiryCrm-frontend: pages/EnquiryManagement.jsx,
//  components/PriceNegotiation.jsx, pages/ShowroomEnquiries.jsx)
// so mobile follows the same workflow and permissions.

const same = (a, b) => !!a && !!b && String(a) === String(b);

/** Web status flow: one step forward, or Cancelled. */
export const WEB_NEXT_STATUSES = {
  New: ['Viewed', 'Cancelled'],
  Viewed: ['Replied', 'Cancelled'],
  Replied: ['Confirmed', 'Cancelled'],
  Confirmed: [],
  Cancelled: [],
};

export const WHOLESALER_ROLES = ['Wholesaler', 'Manager', 'Company Owner', 'Super Admin', 'Sales Executive'];
export const PRICE_APPROVER_ROLES = ['Company Owner', 'Manager', 'Super Admin'];

/** A "product enquiry" is one raised through New Enquiry (has a buyer company). */
export const isProductEnquiry = (e) => !!e?.buyer_company_id;

const ownerCompanyOf = (e) => String(e?.company_id?._id || e?.company_id || '');

/** This company is the buyer (raised it) and not also the seller. */
export function isBuyerRow(e, user) {
  const me = user?.company_id ? String(user.company_id) : '';
  return !!e?.buyer_company_id && !!me && same(e.buyer_company_id, me) && ownerCompanyOf(e) !== me;
}

export const PRICE_STATUS_META = {
  pending: { label: 'Waiting for approval', color: '#C2410C', bg: '#FFF7ED' },
  approved: { label: 'Approved', color: '#047857', bg: '#ECFDF5' },
  rejected: { label: 'Not approved', color: '#B91C1C', bg: '#FEF2F2' },
};

/** Who may suggest / decide a price on this enquiry (web PriceNegotiation). */
export function priceNegotiationState(e, user) {
  if (!isProductEnquiry(e)) return { isProduct: false };
  const me = String(user?.company_id || '');
  const isBuyer = same(e.buyer_company_id, me) && ownerCompanyOf(e) !== me;
  const isSeller = ownerCompanyOf(e) === me;
  const canDecide = isSeller && PRICE_APPROVER_ROLES.includes(user?.role) && e.price_status === 'pending';
  const canSuggest = isBuyer && !e.order_id && e.price_status !== 'pending';
  return {
    isProduct: true, isBuyer, isSeller, canDecide, canSuggest,
    meta: PRICE_STATUS_META[e.price_status] || null,
  };
}

/** Web "Create PO" button condition for the buyer. */
export function canCreatePurchaseOrder(e, user) {
  return isBuyerRow(e, user)
    && !(e.order_id || e.orderId)
    && e.price_status !== 'pending'
    && (['Replied', 'Negotiation', 'Confirmed'].includes(e.status) || e.price_status === 'approved');
}

/** Rate shown in the "Create PO" confirmation (approved > offered > list). */
export function purchaseOrderRate(e) {
  return Number(e?.approved_price || e?.offered_price || e?.list_price || 0);
}

/** Wholesaler can convert a Confirmed enquiry that has no order yet. */
export function canConvertToOrder(e, user) {
  return WHOLESALER_ROLES.includes(user?.role) && e?.status === 'Confirmed' && !(e.order_id || e.orderId);
}

/** Next statuses the web offers for the current one. */
export function nextStatuses(status) {
  return WEB_NEXT_STATUSES[status] || [];
}

// ── Edit enquiry: spec fields live inside `remarks` ─────────────────────────
// The Enquiry schema has no columns for category/size/etc., so the backend
// composes them into `remarks` as "Label: value" text. Edit parses them back.
const SPEC_LABEL_TO_KEY = {
  Category: 'category', Brand: 'brand', Size: 'size', Finish: 'finish',
  Colour: 'color', Color: 'color', Material: 'material', Surface: 'surface',
  Grade: 'grade', Thickness: 'thickness', 'Tile Type': 'tile_type',
  Details: 'details', Notes: 'remarks',
};
const SPEC_LABELS = Object.keys(SPEC_LABEL_TO_KEY)
  .sort((a, b) => b.length - a.length)
  .map((l) => l.replace(' ', '\\s+'))
  .join('|');

/**
 * Parse "Category: x  Size: y ..." back into fields. Returns null for free-form
 * text so the caller can keep it verbatim. Each value ends where the next label
 * begins.
 */
export function parseSpecRemarks(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const re = new RegExp(`\\b(${SPEC_LABELS})\\s*:\\s*`, 'g');
  const matches = [];
  let m = re.exec(text);
  while (m !== null) {
    matches.push({ label: m[1].replace(/\s+/g, ' '), start: m.index, valueStart: m.index + m[0].length });
    m = re.exec(text);
  }
  if (!matches.length) return null;
  const out = {};
  let matched = false;
  matches.forEach((cur, i) => {
    const next = matches[i + 1];
    const value = text.slice(cur.valueStart, next ? next.start : text.length).trim();
    const key = SPEC_LABEL_TO_KEY[cur.label];
    if (key !== undefined && !out[key]) { out[key] = value; matched = true; }
  });
  return matched ? out : null;
}

export const EMPTY_ENQUIRY_FORM = {
  retailer: '', mobile: '', email: '', product: '', category: '', brand: '', size: '', finish: '',
  color: '', material: '', surface: '', grade: '', thickness: '', tile_type: '', details: '',
  qty: '', unit: 'Sq Ft', location: '', remarks: '',
};

/** Prefill the edit form from an existing enquiry (web openEdit). */
export function enquiryToForm(e = {}) {
  const raw = e.remarks || '';
  const parsed = parseSpecRemarks(raw);
  return {
    ...EMPTY_ENQUIRY_FORM,
    retailer: e.retailer_name || e.retailer || '',
    mobile: e.retailer_mobile || e.mobile || '',
    email: e.retailer_email || e.email || '',
    product: e.product_name || e.product || '',
    qty: String(e.qty || ''),
    unit: e.unit || 'Sq Ft',
    location: e.location || '',
    ...(parsed || {}),
    remarks: parsed ? (parsed.remarks || '') : raw,
  };
}

/** Validate the edit form (web handleNewEnquiry with isEditing). */
export function validateEnquiryForm(form = {}) {
  const errs = {};
  if (!String(form.retailer || '').trim()) errs.retailer = 'Retailer name required';
  if (!/^\d{10}$/.test(String(form.mobile || '').trim())) errs.mobile = 'Valid 10-digit mobile required';
  if (!String(form.product || '').trim()) errs.product = 'Enter the product name';
  if (!form.qty || Number.isNaN(Number(form.qty)) || Number(form.qty) < 1) errs.qty = 'Valid quantity required';
  return errs;
}

/** PATCH body for an edited enquiry (web handleNewEnquiry, edit branch). */
export function enquiryUpdatePayload(form = {}) {
  return {
    retailer_name: String(form.retailer || '').trim(),
    retailer_mobile: String(form.mobile || '').trim(),
    retailer_email: String(form.email || '').trim(),
    product_name: String(form.product || '').trim(),
    category: form.category || '', brand: form.brand || '', size: form.size || '',
    finish: form.finish || '', colour: form.color || '', material: form.material || '',
    surface: form.surface || '', grade: form.grade || '', thickness: form.thickness || '',
    tile_type: form.tile_type || '', details: form.details || '',
    qty: Number(form.qty), unit: form.unit,
    location: String(form.location || '').trim(), remarks: String(form.remarks || '').trim(),
  };
}

// ── New Product Enquiry (hold flow) ─────────────────────────────────────────

/** Products currently held by this user. */
export const heldByMe = (products = []) => products.filter((p) => p.hold?.status === 'mine');

/** Validate and shape the submit payload; returns { error } or { payload }. */
export function buildProductEnquiryPayload(held = [], lines = {}, remarks = '') {
  if (!held.length) return { error: 'Select at least one product.' };
  const lineOf = (p) => lines[p._id] || { qty: '', unit: p.unit || 'Sq Ft' };
  const missing = held.find((p) => !(Number(lineOf(p).qty) > 0));
  if (missing) return { error: `Enter the quantity for ${missing.name}.` };
  return {
    payload: {
      items: held.map((p) => {
        const l = lineOf(p);
        return {
          hold_id: p.hold.hold_id,
          qty: Number(l.qty),
          unit: l.unit,
          ...(Number(l.suggested_price) > 0 ? { suggested_price: Number(l.suggested_price) } : {}),
        };
      }),
      remarks,
    },
  };
}

/** mm:ss left until a hold expires. */
export function holdCountdown(expiresAt, now = Date.now()) {
  if (!expiresAt) return { left: 0, text: '60:00' };
  const left = Math.max(0, new Date(expiresAt).getTime() - now);
  const m = Math.floor(left / 60000);
  const s = Math.floor((left % 60000) / 1000);
  return { left, text: `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` };
}

// ── Showroom enquiries ──────────────────────────────────────────────────────

export const SHOWROOM_APPROVER_ROLES = ['Super Admin', 'Company Owner', 'Accountant'];
export const canApproveShowroom = (user) => SHOWROOM_APPROVER_ROLES.includes(user?.role);

export const showroomStatusLabel = (q = {}) => (q.invoice_no || q.status === 'converted'
  ? 'Bill Generated'
  : q.status === 'accepted' ? 'Approved'
    : q.status === 'sent' ? 'Sent for Approval' : 'Draft');

export const newShowroomItem = () => ({
  product_id: '', product_name: '', product_code: '', unit: 'Sq Ft', qty: 1, rate: 0,
  gst_percent: 0, size: '', finish: '', hsn_code: '', source: 'manual',
});

/** Per-line and grand totals (no discount), as the web compose form. */
export function showroomTotals(items = []) {
  const lines = items.map((item) => {
    const base = Math.max(0, Number(item.qty) || 0) * Math.max(0, Number(item.rate) || 0);
    const tax = base * Math.max(0, Number(item.gst_percent) || 0) / 100;
    return { base, tax, total: base + tax };
  });
  const subtotal = lines.reduce((s, l) => s + l.base, 0);
  const gst = lines.reduce((s, l) => s + l.tax, 0);
  return { lines, subtotal, gst, grand: subtotal + gst };
}

/** Totals after an approver's discount (web `approve` / review preview). */
export function showroomDiscountTotals(quotation = {}, discountInput = 0) {
  const subtotal = Number(quotation.subtotal || 0);
  const amountOff = Math.min(Math.max(0, Number(discountInput) || 0), subtotal);
  const ratio = subtotal ? (subtotal - amountOff) / subtotal : 1;
  const gst = (quotation.items || []).reduce(
    (sum, i) => sum + Number(i.qty || 0) * Number(i.rate || 0) * ratio * Number(i.gst_percent || 0) / 100, 0);
  return { amountOff, gst, grand: Math.max(0, subtotal - amountOff) + gst, ratio };
}

/** Invoice line items for "Generate Bill" from an approved showroom enquiry. */
export function showroomInvoiceItems(quotation = {}) {
  const amountOff = Number(quotation.discount_amount || 0);
  const subtotal = Number(quotation.subtotal || 0);
  const ratio = subtotal ? (subtotal - amountOff) / subtotal : 1;
  return (quotation.items || []).map((item) => {
    const taxable = Number(item.qty || 0) * Number(item.rate || 0) * ratio;
    const gstAmount = taxable * Number(item.gst_percent || 0) / 100;
    return {
      product_id: item.product_id || null, product_name: item.product_name,
      product_code: item.product_code || '', unit: item.unit || 'Sq Ft', size: item.size || '',
      finish: item.finish || '', hsn_code: item.hsn_code || '',
      qty: Number(item.qty || 0), rate: Number(item.rate || 0), gst_percent: Number(item.gst_percent || 0),
      disc: amountOff && subtotal ? (amountOff / subtotal) * 100 : 0,
      taxable_amount: taxable, gst_amount: gstAmount, total: taxable + gstAmount,
    };
  });
}

/** Validate the compose form like the web; returns an error string or ''. */
export function validateShowroomDraft(customer = {}, items = []) {
  if (!String(customer.name || '').trim()) return 'Enter the customer name first.';
  if (!items.length || items.some((i) => !String(i.product_name || '').trim() || Number(i.qty) <= 0)) {
    return 'Add at least one item with a name and valid quantity.';
  }
  return '';
}
