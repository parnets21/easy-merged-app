import {
  WEB_NEXT_STATUSES, nextStatuses, priceNegotiationState, canCreatePurchaseOrder, purchaseOrderRate,
  canConvertToOrder, isProductEnquiry, parseSpecRemarks, enquiryToForm, validateEnquiryForm,
  enquiryUpdatePayload, buildProductEnquiryPayload, heldByMe, holdCountdown, canApproveShowroom,
  showroomStatusLabel, showroomTotals, showroomDiscountTotals, showroomInvoiceItems, validateShowroomDraft,
} from '../src/utils/enquiryLogic';

const BUYER = { company_id: 'B', role: 'Company Owner' };
const SELLER_OWNER = { company_id: 'S', role: 'Company Owner' };
const SELLER_EXEC = { company_id: 'S', role: 'Sales Executive' };
const enq = (over = {}) => ({ _id: 'e1', buyer_company_id: 'B', company_id: { _id: 'S' }, status: 'New', ...over });

describe('status flow', () => {
  it('moves one step forward or to Cancelled, like the web', () => {
    expect(nextStatuses('New')).toEqual(['Viewed', 'Cancelled']);
    expect(nextStatuses('Viewed')).toEqual(['Replied', 'Cancelled']);
    expect(nextStatuses('Replied')).toEqual(['Confirmed', 'Cancelled']);
    expect(nextStatuses('Confirmed')).toEqual([]);
    expect(nextStatuses('Cancelled')).toEqual([]);
    expect(nextStatuses('nope')).toEqual([]);
    expect(WEB_NEXT_STATUSES.New).not.toContain('Confirmed'); // no skipping ahead
  });
});

describe('price negotiation', () => {
  it('only product enquiries (with a buyer company) negotiate', () => {
    expect(isProductEnquiry({})).toBe(false);
    expect(priceNegotiationState({}, BUYER).isProduct).toBe(false);
  });

  it('buyer may suggest until a PO exists or while a request is pending', () => {
    expect(priceNegotiationState(enq(), BUYER)).toMatchObject({ isBuyer: true, canSuggest: true, canDecide: false });
    expect(priceNegotiationState(enq({ price_status: 'pending' }), BUYER).canSuggest).toBe(false);
    expect(priceNegotiationState(enq({ order_id: 'o1' }), BUYER).canSuggest).toBe(false);
    expect(priceNegotiationState(enq({ price_status: 'rejected' }), BUYER).canSuggest).toBe(true);
  });

  it('only a seller Owner/Manager can decide, and only a pending price', () => {
    const pending = enq({ price_status: 'pending' });
    expect(priceNegotiationState(pending, SELLER_OWNER)).toMatchObject({ isSeller: true, canDecide: true });
    expect(priceNegotiationState(pending, { ...SELLER_OWNER, role: 'Manager' }).canDecide).toBe(true);
    expect(priceNegotiationState(pending, SELLER_EXEC).canDecide).toBe(false); // sees prices, cannot decide
    expect(priceNegotiationState(enq({ price_status: 'approved' }), SELLER_OWNER).canDecide).toBe(false);
  });

  it('exposes a label for each price status', () => {
    expect(priceNegotiationState(enq({ price_status: 'pending' }), BUYER).meta.label).toBe('Waiting for approval');
    expect(priceNegotiationState(enq({ price_status: 'approved' }), BUYER).meta.label).toBe('Approved');
    expect(priceNegotiationState(enq({ price_status: 'rejected' }), BUYER).meta.label).toBe('Not approved');
  });
});

describe('Create PO / Convert to Order eligibility', () => {
  it('buyer can create a PO once the seller replied or price approved, and price is not pending', () => {
    expect(canCreatePurchaseOrder(enq({ status: 'Replied' }), BUYER)).toBe(true);
    expect(canCreatePurchaseOrder(enq({ status: 'New', price_status: 'approved' }), BUYER)).toBe(true);
    expect(canCreatePurchaseOrder(enq({ status: 'New' }), BUYER)).toBe(false);
    expect(canCreatePurchaseOrder(enq({ status: 'Replied', price_status: 'pending' }), BUYER)).toBe(false);
    expect(canCreatePurchaseOrder(enq({ status: 'Replied', order_id: 'o1' }), BUYER)).toBe(false);
    expect(canCreatePurchaseOrder(enq({ status: 'Replied' }), SELLER_OWNER)).toBe(false); // seller is not the buyer
  });

  it('PO rate prefers approved, then offered, then list price', () => {
    expect(purchaseOrderRate({ approved_price: 5, offered_price: 6, list_price: 7 })).toBe(5);
    expect(purchaseOrderRate({ offered_price: 6, list_price: 7 })).toBe(6);
    expect(purchaseOrderRate({ list_price: 7 })).toBe(7);
    expect(purchaseOrderRate({})).toBe(0);
  });

  it('wholesaler roles convert a Confirmed enquiry with no order', () => {
    expect(canConvertToOrder({ status: 'Confirmed' }, { role: 'Manager' })).toBe(true);
    expect(canConvertToOrder({ status: 'Confirmed', order_id: 'o' }, { role: 'Manager' })).toBe(false);
    expect(canConvertToOrder({ status: 'Replied' }, { role: 'Manager' })).toBe(false);
    expect(canConvertToOrder({ status: 'Confirmed' }, { role: 'Retailer' })).toBe(false);
  });
});

describe('edit enquiry', () => {
  it('parses spec lines out of remarks and stops each value at the next label', () => {
    const out = parseSpecRemarks('Category: Floor Tile\nBrand: Kajaria\nSize: 600x600\nNotes: urgent order');
    expect(out).toEqual({ category: 'Floor Tile', brand: 'Kajaria', size: '600x600', remarks: 'urgent order' });
  });

  it('handles single-line text and multi-word labels', () => {
    expect(parseSpecRemarks('Tile Type: Vitrified Finish: Glossy')).toEqual({ tile_type: 'Vitrified', finish: 'Glossy' });
  });

  it('returns null for free-form text', () => {
    expect(parseSpecRemarks('please call me')).toBeNull();
    expect(parseSpecRemarks('')).toBeNull();
  });

  it('prefills the form, keeping free-form remarks verbatim', () => {
    const f = enquiryToForm({ retailer_name: 'Ravi', retailer_mobile: '9999999999', product_name: 'Tile', qty: 5, remarks: 'call me' });
    expect(f).toMatchObject({ retailer: 'Ravi', mobile: '9999999999', product: 'Tile', qty: '5', remarks: 'call me', unit: 'Sq Ft' });
    const g = enquiryToForm({ remarks: 'Size: 60x60 Notes: hi' });
    expect(g).toMatchObject({ size: '60x60', remarks: 'hi' });
  });

  it('validates like the web edit form', () => {
    expect(validateEnquiryForm({ retailer: '', mobile: '123', product: '', qty: '0' })).toEqual({
      retailer: 'Retailer name required', mobile: 'Valid 10-digit mobile required',
      product: 'Enter the product name', qty: 'Valid quantity required',
    });
    expect(validateEnquiryForm({ retailer: 'a', mobile: '9999999999', product: 'p', qty: '2' })).toEqual({});
  });

  it('builds the PATCH body with numeric qty and trimmed fields', () => {
    const body = enquiryUpdatePayload({ retailer: ' A ', mobile: '9999999999', email: '', product: ' P ', qty: '3', unit: 'Boxes', color: 'Ivory', location: ' X ', remarks: '' });
    expect(body).toMatchObject({ retailer_name: 'A', product_name: 'P', qty: 3, colour: 'Ivory', location: 'X' });
  });
});

describe('new product enquiry (hold flow)', () => {
  const held = [
    { _id: 'p1', name: 'Tile A', unit: 'Box', hold: { status: 'mine', hold_id: 'h1' } },
    { _id: 'p2', name: 'Tile B', hold: { status: 'mine', hold_id: 'h2' } },
  ];

  it('keeps only products held by this user', () => {
    expect(heldByMe([...held, { _id: 'p3', hold: { status: 'held' } }, { _id: 'p4' }])).toHaveLength(2);
  });

  it('requires at least one product and a quantity for every one', () => {
    expect(buildProductEnquiryPayload([], {}, '').error).toMatch(/at least one/i);
    expect(buildProductEnquiryPayload(held, { p1: { qty: '5', unit: 'Box' } }, '').error).toBe('Enter the quantity for Tile B.');
  });

  it('builds items with optional suggested price', () => {
    const { payload } = buildProductEnquiryPayload(
      held, { p1: { qty: '5', unit: 'Box', suggested_price: '40' }, p2: { qty: '2', unit: 'Sq Ft' } }, 'urgent');
    expect(payload).toEqual({
      items: [
        { hold_id: 'h1', qty: 5, unit: 'Box', suggested_price: 40 },
        { hold_id: 'h2', qty: 2, unit: 'Sq Ft' },
      ],
      remarks: 'urgent',
    });
  });

  it('counts down to the hold expiry', () => {
    const now = Date.parse('2026-01-01T10:00:00Z');
    expect(holdCountdown('2026-01-01T10:59:30Z', now).text).toBe('59:30');
    expect(holdCountdown('2026-01-01T09:00:00Z', now)).toEqual({ left: 0, text: '00:00' });
    expect(holdCountdown(null).text).toBe('60:00');
  });
});

describe('showroom enquiries', () => {
  it('only Super Admin, Company Owner and Accountant approve', () => {
    expect(canApproveShowroom({ role: 'Accountant' })).toBe(true);
    expect(canApproveShowroom({ role: 'Sales Executive' })).toBe(false);
  });

  it('labels the status like the web', () => {
    expect(showroomStatusLabel({ status: 'draft' })).toBe('Draft');
    expect(showroomStatusLabel({ status: 'sent' })).toBe('Sent for Approval');
    expect(showroomStatusLabel({ status: 'accepted' })).toBe('Approved');
    expect(showroomStatusLabel({ status: 'accepted', invoice_no: 'INV1' })).toBe('Bill Generated');
    expect(showroomStatusLabel({ status: 'converted' })).toBe('Bill Generated');
  });

  it('totals lines with GST', () => {
    const t = showroomTotals([{ qty: 2, rate: 100, gst_percent: 18 }, { qty: 1, rate: 50, gst_percent: 0 }]);
    expect(t.subtotal).toBe(250);
    expect(t.gst).toBeCloseTo(36);
    expect(t.grand).toBeCloseTo(286);
    expect(t.lines[0].total).toBeCloseTo(236);
  });

  it('reduces GST proportionally after an approver discount, capped at the subtotal', () => {
    const q = { subtotal: 200, items: [{ qty: 2, rate: 100, gst_percent: 18 }] };
    const t = showroomDiscountTotals(q, 100);
    expect(t.amountOff).toBe(100);
    expect(t.gst).toBeCloseTo(18);
    expect(t.grand).toBeCloseTo(118);
    expect(showroomDiscountTotals(q, 9999).amountOff).toBe(200);
    expect(showroomDiscountTotals(q, -5).amountOff).toBe(0);
  });

  it('builds invoice lines from the approved discount', () => {
    const q = { subtotal: 200, discount_amount: 100, items: [{ product_name: 'T', qty: 2, rate: 100, gst_percent: 18 }] };
    const [line] = showroomInvoiceItems(q);
    expect(line.taxable_amount).toBeCloseTo(100);
    expect(line.gst_amount).toBeCloseTo(18);
    expect(line.total).toBeCloseTo(118);
    expect(line.disc).toBeCloseTo(50);
  });

  it('validates the draft', () => {
    expect(validateShowroomDraft({ name: '' }, [])).toBe('Enter the customer name first.');
    expect(validateShowroomDraft({ name: 'A' }, [])).toMatch(/at least one item/);
    expect(validateShowroomDraft({ name: 'A' }, [{ product_name: '', qty: 1 }])).toMatch(/at least one item/);
    expect(validateShowroomDraft({ name: 'A' }, [{ product_name: 'x', qty: 0 }])).toMatch(/at least one item/);
    expect(validateShowroomDraft({ name: 'A' }, [{ product_name: 'x', qty: 2 }])).toBe('');
  });
});
