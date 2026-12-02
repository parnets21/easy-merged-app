/**
 * Form / workflow tests for the purchase, finance and HR screens. The real
 * screens are rendered; only the HTTP client, auth hook and native modules are
 * mocked. Each test drives the UI and checks the API request that is made.
 */
import React from 'react';
import { Alert, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)), setItem: jest.fn(() => Promise.resolve()), removeItem: jest.fn(() => Promise.resolve()),
}));
jest.mock('react-native-html-to-pdf', () => ({ convert: jest.fn(() => Promise.resolve({ filePath: '/tmp/x.pdf' })) }));
jest.mock('react-native-share', () => ({ open: jest.fn(() => Promise.resolve()) }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: () => {} }));
let mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C1', name: 'Owner' };
jest.mock('../src/hooks/useAuth', () => () => ({ user: mockUser }));
const mockApi = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
jest.mock('../src/services/api', () => ({ __esModule: true, default: mockApi, BASE_URL: 'https://x.test/api' }));
jest.setTimeout(30000);

const { setLivePermissions, clearLivePermissions } = require('../src/utils/permissions');
const { MODULES } = require('../src/config/modules');
const { groupBillsForTest } = { groupBillsForTest: (rows) => MODULES.purchases.list.group(rows) };

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const textOf = (n) => (typeof n === 'string' ? n : (!n || !n.children ? '' : n.children.map(textOf).join('')));
const allText = (r) => textOf({ children: [].concat(r.toJSON() || []) });
const mounted = [];
const mount = (el) => { const r = ReactTestRenderer.create(el); mounted.push(r); return r; };
afterEach(async () => { await act(async () => { while (mounted.length) mounted.pop().unmount(); }); });
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn(), addListener: jest.fn(() => () => {}), canGoBack: () => true });

function press(root, label) {
  const texts = root.root.findAll(n => n.type === 'Text' && textOf(n) === label);
  if (!texts.length) throw new Error(`No text "${label}"`);
  let n = texts[0];
  while (n && typeof n.props.onPress !== 'function') n = n.parent;
  if (!n) throw new Error(`"${label}" is not pressable`);
  return act(async () => { await n.props.onPress(); });
}
const inputs = (r) => r.root.findAllByType(TextInput);
const type = (r, idx, value) => act(async () => { inputs(r)[idx].props.onChangeText(value); });

beforeEach(() => {
  jest.clearAllMocks();
  clearLivePermissions();
  mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C1', name: 'Owner' };
  jest.spyOn(Alert, 'alert').mockImplementation((t, m, buttons) => { const b = (buttons || []).find(x => x.text === 'OK'); if (b && b.onPress) b.onPress(); });
  mockApi.get.mockImplementation((path) => {
    if (path === '/suppliers') return Promise.resolve({ data: [{ _id: 's1', name: 'Shree Supplier', mobile: '9999999999' }] });
    if (path === '/products') return Promise.resolve({ data: { products: [{ _id: 'p1', name: 'Floor Tile', code: 'FT1', unit: 'Box', gst_percent: 18, purchase_price: 500, selling_price: 700 }] } });
    return Promise.resolve({ data: {} });
  });
  mockApi.post.mockResolvedValue({ data: { _id: 'new1', po_number: 'PO-0001', status: 'Draft' } });
  mockApi.patch.mockResolvedValue({ data: { _id: 'new1', status: 'Pending Approval' } });
  mockApi.put.mockResolvedValue({ data: { _id: 'new1' } });
});

describe('module registry rules', () => {
  it('groups purchase rows by bill_code into one bill', () => {
    const bills = groupBillsForTest([
      { _id: 'a', bill_code: 'BILL-1', supplier_name: 'S', product_name: 'T1', qty: 2, rate: 10, total_amount: 23.6, amount_paid: 0, status: 'Pending' },
      { _id: 'b', bill_code: 'BILL-1', supplier_name: 'S', product_name: 'T2', qty: 1, rate: 5, total_amount: 5.9, amount_paid: 10, status: 'Pending' },
    ]);
    expect(bills).toHaveLength(1);
    expect(bills[0].items).toHaveLength(2);
    expect(bills[0].total_amount).toBe(29.5);
    expect(bills[0].balance).toBe(19.5);
    expect(bills[0]._rows.map(r => r._id)).toEqual(['a', 'b']);
  });

  it('invoice totals follow the web formula (discount, GST, charges, round off)', () => {
    const out = MODULES.invoices.transform({
      customer_name: 'Asha', freight_charges: 100, discount_amount: 50, round_off: '-0.5',
      items: [{ product_name: 'Tile', qty: 10, rate: 100, disc: 10, gst_percent: 18 }],
    }, { round_off: '-0.5' });
    // taxable 900, gst 162, +100 freight -50 discount -0.5 round off
    expect(out.subtotal).toBe(900);
    expect(out.gst_amount).toBe(162);
    expect(out.grand_total).toBe(1111.5);
    expect(out.items[0]).toMatchObject({ taxable_amount: 900, gst_amount: 162, total: 1062 });
  });

  it('sample issue sends product ids only and marks the recipient kind', () => {
    const out = MODULES.sampleIssue.transform({ issued_to: 'Asha', customer_id: 'c1', items: [{ product_id: 'p1', product_name: 'X', qty: 2 }] });
    expect(out.recipient_kind).toBe('Customer');
    expect(out.items[0]).toEqual({ product_id: 'p1', qty: 2 });
  });
});

describe('Purchase Order form', () => {
  const Form = require('../src/screens/modules/ModuleFormScreen').default;

  it('validates, saves a draft and opens the detail screen', async () => {
    const navigation = nav();
    let r;
    await act(async () => { r = mount(<Form navigation={navigation} route={{ params: { moduleId: 'purchaseOrders' } }} />); });
    // nothing filled → validation blocks the request
    await press(r, 'Save as Draft');
    expect(mockApi.post).not.toHaveBeenCalled();

    // pick the supplier from the searchable list
    await press(r, 'Select Supplier');
    await flush();
    await press(r, 'Shree Supplier');
    // pick the product: fills name, unit, GST and purchase rate
    await press(r, 'Select Product');
    await flush();
    await press(r, 'Floor Tile (FT1)');
    const qtyIdx = inputs(r).findIndex(i => i.props.value === '500') - 1;      // quantity sits before rate
    await type(r, qtyIdx, '4');
    expect(allText(r)).toContain('Grand total');
    await press(r, 'Save as Draft');

    expect(mockApi.post).toHaveBeenCalledTimes(1);
    const [path, body] = mockApi.post.mock.calls[0];
    expect(path).toBe('/purchase-orders');
    expect(body.supplier_id).toBe('s1');
    expect(body.supplier_name).toBe('Shree Supplier');
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ product_id: 'p1', product_name: 'Floor Tile', quantity: 4, rate: 500, unit: 'Box' });
    expect(navigation.replace).toHaveBeenCalledWith('ModuleDetail', expect.objectContaining({ moduleId: 'purchaseOrders' }));
  });

  it('"Save & Submit for Approval" also moves the PO to Pending Approval', async () => {
    const navigation = nav();
    let r;
    await act(async () => { r = mount(<Form navigation={navigation} route={{ params: { moduleId: 'purchaseOrders' } }} />); });
    await press(r, 'Select Supplier'); await flush(); await press(r, 'Shree Supplier');
    await press(r, 'Select Product'); await flush(); await press(r, 'Floor Tile (FT1)');
    await type(r, inputs(r).findIndex(i => i.props.value === '500') - 1, '2');
    await press(r, 'Save & Submit for Approval');
    expect(mockApi.post).toHaveBeenCalledWith('/purchase-orders', expect.any(Object));
    expect(mockApi.patch).toHaveBeenCalledWith('/purchase-orders/new1/status', { status: 'Pending Approval' });
  });
});

describe('GRN form (internal purchase order)', () => {
  const GRN = require('../src/screens/purchase/GRNFormScreen').default;
  const PO = { _id: 'po1', po_number: 'PO-0007', po_type: 'Internal', supplier_id: 's1', supplier_name: 'Shree Supplier', status: 'Approved', items: [{ product_id: 'p1', product_name: 'Floor Tile', quantity: 10, unit: 'Box' }] };

  it('pre-fills lines from the PO, auto-calculates short qty and submits for approval', async () => {
    mockApi.get.mockImplementation((path) => {
      if (path === '/purchase-orders') return Promise.resolve({ data: { purchase_orders: [PO] } });
      return Promise.resolve({ data: path === '/products' ? { products: [] } : [] });
    });
    const navigation = nav();
    let r;
    await act(async () => { r = mount(<GRN navigation={navigation} route={{ params: { poId: 'po1' } }} />); });
    await flush();
    expect(allText(r)).toContain('Floor Tile');
    expect(allText(r)).toContain('Ordered 10 Box');

    // received qty input is the first line input (after the header fields)
    const idx = inputs(r).findIndex(i => i.props.keyboardType === 'decimal-pad');
    await type(r, idx, '6');
    expect(inputs(r)[idx + 1].props.value).toBe('4');          // short = ordered − received
    await press(r, 'Save & Submit for Approval');

    expect(mockApi.post).toHaveBeenCalledTimes(1);
    const [path, body] = mockApi.post.mock.calls[0];
    expect(path).toBe('/grns');
    expect(body).toMatchObject({ po_id: 'po1', status: 'Pending' });
    expect(body.items[0]).toMatchObject({ product_id: 'p1', received_qty: 6, short_qty: 4, ordered_qty: 10 });
  });

  it('refuses to save when nothing is received', async () => {
    mockApi.get.mockImplementation((path) => (path === '/purchase-orders'
      ? Promise.resolve({ data: { purchase_orders: [PO] } }) : Promise.resolve({ data: [] })));
    let r;
    await act(async () => { r = mount(<GRN navigation={nav()} route={{ params: { poId: 'po1' } }} />); });
    await flush();
    await press(r, 'Save as Draft');
    expect(mockApi.post).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('Please check', expect.stringContaining('received quantity'));
  });
});

describe('Tax invoice / purchase sheet helpers', () => {
  it('builds the printable tax invoice HTML from the backend document', () => {
    const { buildTaxInvoiceHtml } = require('../src/utils/taxInvoiceHtml');
    const html = buildTaxInvoiceHtml({
      title: 'Tax Invoice', intra: true, header: { invoice_no: 'INV-0009', date: '2026-01-05' }, seller: { name: 'Seller Co', gstin: '27AAAAA0000A1Z5' },
      consignee: { name: 'Buyer' }, buyer: { name: 'Buyer' },
      items: [{ sl: 1, description: 'Floor Tile', hsn: '6907', qty_text: '10 Box', rate: 100, rate_incl: 118, per: 'Box', amount: 1000 }],
      tax_lines: [{ label: 'CGST', amount: 90 }, { label: 'SGST', amount: 90 }], total_qty: '10 Box', total: 1180, total_words: 'INR One Thousand One Hundred Eighty Only',
      hsn_summary: [{ hsn: '6907', taxable: 1000, cgst_rate: 9, cgst: 90, sgst_rate: 9, sgst: 90, total_tax: 180 }],
      hsn_totals: { taxable: 1000, cgst: 90, sgst: 90, total_tax: 180 }, tax_words: 'INR One Hundred Eighty Only', declaration: 'Declaration', signatory_for: 'Seller Co', footer: 'Computer generated',
    });
    expect(html).toContain('INV-0009');
    expect(html).toContain('Floor Tile');
    expect(html).toContain('1,180.00');
    expect(html).toContain('INR One Thousand One Hundred Eighty Only');
  });

  it('computes a purchase sheet exactly like the web (area × pieces × rate + GST + charges)', () => {
    const { calcPurchase } = require('../src/utils/purchaseCalc');
    const c = calcPurchase({
      inputUnit: 'feet', outputUnit: 'feet', gstAmount: '100', loadingCharge: '50', transportCharge: '25',
      rows: [{ length: '10', width: '2', pieces: '2', purchaseRate: '30' }],
    });
    expect(c.totalArea).toBe(40);
    expect(c.subTotal).toBe(1200);
    expect(c.additional).toBe(75);
    expect(c.finalTotal).toBe(1375);
  });
});

describe('Marketplace PO form', () => {
  const Form = require('../src/screens/purchase/MarketplacePOFormScreen').default;
  const ENQ = [{ _id: 'e1', enq_code: 'ENQ-1', product_name: 'Granite', qty: 5, unit: 'Box', status: 'Replied', buyer_company_id: 'C1', company_id: { _id: 'S9', name: 'Seller Nine' } }];
  const PREVIEW = { buyer: { name: 'Me' }, seller: { name: 'Seller Nine' }, lines: [{ enquiry_id: 'e1', rate: 100, gst_percent: 18, gst_amount: 90, amount: 590 }], total_qty: 5, subtotal: 500, discount_total: 0, gst_total: 90, freight_charges: 0, other_charges: 0, grand_total: 590 };

  it('lists sellers with ready enquiries, previews on the server and creates the PO', async () => {
    mockApi.get.mockImplementation((path) => (path === '/enquiries' ? Promise.resolve({ data: { enquiries: ENQ } }) : Promise.resolve({ data: {} })));
    mockApi.post.mockImplementation((path) => (path.endsWith('/preview')
      ? Promise.resolve({ data: PREVIEW }) : Promise.resolve({ message: 'PO created', data: { _id: 'mp1', po_number: 'PO-0002' } })));
    const navigation = nav();
    let r;
    await act(async () => { r = mount(<Form navigation={navigation} route={{ params: {} }} />); });
    await flush();
    expect(allText(r)).toContain('Seller Nine');
    await press(r, 'Seller Nine');
    await act(async () => { await new Promise(res => setTimeout(res, 600)); });
    await flush();
    expect(mockApi.post).toHaveBeenCalledWith('/purchase-orders/marketplace/preview', expect.objectContaining({ enquiry_ids: ['e1'] }));
    expect(allText(r)).toContain('₹590.00');
    await press(r, 'Create & send to seller');
    expect(mockApi.post).toHaveBeenCalledWith('/purchase-orders/marketplace', expect.objectContaining({ enquiry_ids: ['e1'], send_now: true }));
    expect(navigation.replace).toHaveBeenCalledWith('ModuleDetail', expect.objectContaining({ moduleId: 'marketplacePOs' }));
  });
});

describe('Payroll screen', () => {
  const Payroll = require('../src/screens/hr/PayrollScreen').default;
  it('lists the month, generates payroll on the server and pays a record', async () => {
    setLivePermissions({ employees: { view: true, create: true, edit: true } });
    const rec = { _id: 'r1', employee_id: { _id: 'e1', name: 'Ravi', emp_code: 'E1' }, month: new Date().getMonth() + 1, year: new Date().getFullYear(), net_salary: 21000, gross_salary: 25000, status: 'Processed', paid_days: 26, working_days: 26 };
    mockApi.get.mockImplementation((path) => (path === '/employees/salary/records' ? Promise.resolve({ data: { salaries: [rec] } }) : Promise.resolve({ data: { employees: [] } })));
    let r;
    await act(async () => { r = mount(<Payroll navigation={nav()} route={{ params: {} }} />); });
    await flush();
    expect(allText(r)).toContain('Ravi');
    await press(r, 'Generate payroll');
    await flush();
    await press(r, 'Generate all');
    expect(mockApi.post).toHaveBeenCalledWith('/employees/salary/records/generate', expect.objectContaining({ month: rec.month, year: rec.year }));
    await press(r, 'Ravi');
    await press(r, 'Mark Paid');
    await press(r, 'Confirm Payment');
    expect(mockApi.patch).toHaveBeenCalledWith('/employees/salary/records/r1/pay', expect.objectContaining({ payment_mode: 'Bank' }));
  });
});
