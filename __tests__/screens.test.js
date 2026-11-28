/**
 * Screen-level tests for the web-parity Products and Enquiry Management screens.
 * Real screen code is rendered; only the HTTP client, auth hook and native
 * modules are mocked. Each test drives buttons and checks the API call made.
 */
import React from 'react';
import { Alert, Share } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';

// ── Native / external mocks ─────────────────────────────────────────────────
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('react-native-vector-icons/Ionicons', () => 'Ionicons');
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return {
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    SafeAreaView: View,
    SafeAreaProvider: View,
  };
});
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(), types: { allFiles: '*/*' }, isErrorWithCode: () => false, errorCodes: {},
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)), setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

let mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'S', name: 'Owner' };
jest.mock('../src/hooks/useAuth', () => () => ({ user: mockUser }));

const mockApi = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn(), upload: jest.fn() };
jest.mock('../src/services/api', () => ({ __esModule: true, default: mockApi, BASE_URL: 'https://x.test/api' }));

const { setLivePermissions, clearLivePermissions } = require('../src/utils/permissions');

jest.setTimeout(30000); // full screen renders; slower when suites run in parallel

// ── helpers ─────────────────────────────────────────────────────────────────
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const textOf = (node) => {
  if (typeof node === 'string') return node;
  if (!node || !node.children) return '';
  return node.children.map(textOf).join('');
};
const allText = (root) => textOf(root.toJSON ? { children: [].concat(root.toJSON() || []) } : root);
/** Find the nearest pressable ancestor of the Text whose content equals `label`. */
function press(root, label) {
  const texts = root.root.findAll(n => n.type === 'Text' && textOf(n) === label);
  if (!texts.length) throw new Error(`No text "${label}"`);
  let n = texts[0];
  while (n && typeof n.props.onPress !== 'function') n = n.parent;
  if (!n) throw new Error(`"${label}" is not pressable`);
  return act(async () => { await n.props.onPress(); });
}
const mounted = [];
const mount = (el) => { const r = ReactTestRenderer.create(el); mounted.push(r); return r; };
afterEach(async () => {
  await act(async () => { while (mounted.length) mounted.pop().unmount(); });
  jest.useRealTimers();
});
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => {}), canGoBack: () => true });

const PRODUCTS = [
  { _id: 'p1', name: 'Admin Tile', code: 'A1', created_by_type: 'Admin', is_active: true, size: '600x600', brand_id: { _id: 'b1', name: 'Kajaria' }, mrp: 100, unit: 'Box' },
  { _id: 'p2', name: 'Old Tile', code: 'A2', created_by_type: 'Admin', is_active: false },
  { _id: 'p3', name: 'Wholesaler Tile', code: 'W1', created_by_type: 'Wholesaler', is_active: true, company_id: { _id: 'co9', name: 'Shree Tiles', company_code: 'ST-9' } },
];

beforeEach(() => {
  jest.clearAllMocks();
  clearLivePermissions();
  mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'S', name: 'Owner' };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockApi.get.mockImplementation((path) => {
    if (path === '/products') return Promise.resolve({ data: { products: PRODUCTS } });
    if (path === '/products/for-select') return Promise.resolve({ data: { products: [{ _id: 'g1', name: 'Granted Tile', code: 'G1', is_platform_product: true }] } });
    if (path === '/products/recycle-bin') return Promise.resolve({ data: [{ _id: 'd1', name: 'Deleted Tile', code: 'D1', deleted_at: '2026-01-01' }] });
    return Promise.resolve({ data: {} });
  });
  mockApi.put.mockResolvedValue({ data: {} });
  mockApi.post.mockResolvedValue({ data: {} });
  mockApi.patch.mockResolvedValue({ data: {} });
  mockApi.delete.mockResolvedValue({ data: {} });
});

// ═══ Products ═══════════════════════════════════════════════════════════════
describe('ProductManagementScreen', () => {
  const ProductManagementScreen = require('../src/screens/product/ProductManagementScreen').default;
  const render = async (mode) => {
    let r;
    await act(async () => {
      r = mount(<ProductManagementScreen navigation={nav()} route={{ params: { mode } }} />);
    });
    await flush();
    return r;
  };

  it('Product List: loads GET /products, shows only non-partner products and the stats', async () => {
    const r = await render('admin');
    expect(mockApi.get).toHaveBeenCalledWith('/products', { params: { limit: 1000 } });
    const t = allText(r);
    expect(t).toContain('Product Management');
    expect(t).toContain('Admin Tile');
    expect(t).toContain('Old Tile');
    expect(t).not.toContain('Wholesaler Tile');
    expect(t).toMatch(/2Total1Active1Discontinued/);
  });

  it('Partner Products: shows wholesaler/retailer products plus granted ones, read-only', async () => {
    const r = await render('external');
    expect(mockApi.get).toHaveBeenCalledWith('/products/for-select', { params: { include_shared: 'true', limit: 1000 } });
    const t = allText(r);
    expect(t).toContain('Partner Products');
    expect(t).toContain('Wholesaler Tile');
    expect(t).toContain('Shree Tiles');
    expect(t).toContain('Granted Tile');
    expect(t).not.toContain('Admin Tile');
    expect(t).not.toContain('Edit');          // read-only
    expect(t).not.toMatch(/Discontinue(?!d)/);
  });

  it('Discontinue calls PUT /products/:id with is_active false', async () => {
    const r = await render('admin');
    await press(r, 'Discontinue');
    expect(mockApi.put).toHaveBeenCalledWith('/products/p1', { is_active: false });
    expect(allText(r)).toMatch(/2Total0Active2Discontinued/);
  });

  it('Continue reactivates a discontinued product', async () => {
    const r = await render('admin');
    await press(r, 'Continue');
    expect(mockApi.put).toHaveBeenCalledWith('/products/p2', { is_active: true });
  });

  it('Active stat tile filters the list', async () => {
    const r = await render('admin');
    await press(r, 'Active');
    const t = allText(r);
    expect(t).toContain('Admin Tile');
    expect(t).not.toContain('Old Tile');
  });

  it('view-only role sees no Edit / Discontinue / Sheet buttons', async () => {
    setLivePermissions({ products: { view: true, create: false, edit: false, delete: false, export: false, view_deleted: false } });
    const r = await render('admin');
    const t = allText(r);
    expect(t).toContain('Admin Tile');
    expect(t).not.toContain('Edit');
    expect(t).not.toMatch(/Discontinue(?!d)/);
    expect(t).not.toContain('Sheet');
  });

  it('Sheet shares the product details', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({});
    const r = await render('admin');
    await press(r, 'Sheet');
    expect(share).toHaveBeenCalled();
    expect(share.mock.calls[0][0].message).toContain('Code: A1');
  });
});

describe('ProductRecycleBinScreen', () => {
  const Screen = require('../src/screens/product/ProductRecycleBinScreen').default;
  it('lists deleted products and restores one', async () => {
    jest.useFakeTimers();
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} />); });
    await act(async () => { jest.advanceTimersByTime(400); });
    jest.useRealTimers();
    await flush();
    expect(mockApi.get).toHaveBeenCalledWith('/products/recycle-bin', { params: {} });
    expect(allText(r)).toContain('Deleted Tile');
    await press(r, 'Restore');
    expect(mockApi.post).toHaveBeenCalledWith('/products/d1/restore', {});
    expect(allText(r)).not.toContain('Deleted Tile');
  });

  it('is blocked without view_deleted permission', async () => {
    setLivePermissions({ products: { view: true, view_deleted: false } });
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} />); });
    expect(allText(r)).toContain('Access restricted');
  });
});

describe('ProductViewScreen', () => {
  const Screen = require('../src/screens/product/ProductViewScreen').default;
  it('loads full details with stock per warehouse', async () => {
    mockApi.get.mockResolvedValueOnce({ data: { _id: 'p1', name: 'Admin Tile', code: 'A1', mrp: 100, inventory: [{ warehouse_id: { name: 'Main WH' }, available_stock: 40, physical_stock: 50, reserved_stock: 10 }], available_stock: 40 } });
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} route={{ params: { productId: 'p1', product: PRODUCTS[0], mode: 'admin' } }} />); });
    await flush();
    expect(mockApi.get).toHaveBeenCalledWith('/products/p1');
    const t = allText(r);
    expect(t).toContain('Main WH');
    expect(t).toContain('Available 40');
  });
});

// ═══ Enquiry Management ═════════════════════════════════════════════════════
describe('NewProductEnquiryScreen (company -> products -> hold -> submit)', () => {
  const Screen = require('../src/screens/enquiry/NewProductEnquiryScreen').default;
  it('runs the full hold and submit flow', async () => {
    let held = false;
    mockApi.get.mockImplementation((path) => {
      if (path === '/enquiries/sellers') return Promise.resolve({ data: { companies: [{ company_id: 'S2', name: 'Seller Co', product_count: 1 }] } });
      if (path === '/enquiries/sellers/S2/products') {
        return Promise.resolve({ data: { products: [{ _id: 'p9', name: 'Tile X', code: 'X1', unit: 'Box', mrp: 50,
          hold: held ? { status: 'mine', hold_id: 'h9', expires_at: new Date(Date.now() + 3600e3).toISOString() } : { status: 'available' } }] } });
      }
      return Promise.resolve({ data: {} });
    });
    mockApi.post.mockImplementation((path) => {
      if (path === '/enquiries/holds') { held = true; return Promise.resolve({ data: {} }); }
      if (path === '/enquiries/product-enquiry') return Promise.resolve({ data: { enquiries: [{ _id: 'e1' }], failed: [] } });
      return Promise.resolve({ data: {} });
    });

    const n = nav();
    let r;
    await act(async () => { r = mount(<Screen navigation={n} />); });
    await flush();
    expect(allText(r)).toContain('Seller Co');
    await press(r, 'Seller Co');
    await flush();
    expect(allText(r)).toContain('Available');
    await press(r, 'Select');
    await flush();
    expect(mockApi.post).toHaveBeenCalledWith('/enquiries/holds', { product_id: 'p9' });
    expect(allText(r)).toContain('Selected products (1)');

    // Submitting without a quantity is blocked, like the web
    await press(r, 'Submit Enquiry (1)');
    expect(allText(r)).toContain('Enter the quantity for Tile X.');

    const qty = r.root.findAll(n2 => n2.type === 'TextInput' && n2.props.placeholder === 'Qty *')[0];
    await act(async () => { qty.props.onChangeText('5'); });
    await press(r, 'Submit Enquiry (1)');
    expect(mockApi.post).toHaveBeenCalledWith('/enquiries/product-enquiry', {
      items: [{ hold_id: 'h9', qty: 5, unit: 'Box' }], remarks: '',
    });
    expect(Alert.alert).toHaveBeenCalledWith('Enquiry sent', expect.stringContaining('Seller Co'), expect.any(Array));
  });
});

describe('EnquiryWebActions (negotiation, PO, convert, edit, delete)', () => {
  const EnquiryWebActions = require('../src/screens/enquiry/EnquiryWebActions').default;
  const render = async (enquiry, onChanged = jest.fn(), onDeleted = jest.fn()) => {
    let r;
    await act(async () => {
      r = mount(<EnquiryWebActions enquiry={enquiry} user={mockUser} navigation={nav()} onChanged={onChanged} onDeleted={onDeleted} />);
    });
    await flush();
    return r;
  };

  it('seller owner approves a pending price', async () => {
    const onChanged = jest.fn();
    const r = await render({ _id: 'e1', buyer_company_id: 'B', company_id: 'S', status: 'Replied', price_status: 'pending', list_price: 50, suggested_price: 45 }, onChanged);
    expect(allText(r)).toContain('Waiting for approval');
    await press(r, 'Approve');
    expect(mockApi.post).toHaveBeenCalledWith('/enquiries/e1/price-decision', { decision: 'approve', note: '' });
    expect(onChanged).toHaveBeenCalled();
  });

  it('buyer suggests a price and creates a PO', async () => {
    mockUser = { _id: 'u2', role: 'Company Owner', company_id: 'B' };
    const e = { _id: 'e2', buyer_company_id: 'B', company_id: { _id: 'S', name: 'Seller Co' }, status: 'Replied', list_price: 50, qty: 10, unit: 'Box', product_name: 'Tile' };
    const r = await render(e);
    await press(r, 'Suggest price');
    const input = r.root.findAll(n => n.type === 'TextInput' && n.props.placeholder === 'e.g. 42')[0];
    await act(async () => { input.props.onChangeText('44'); });
    await press(r, 'Send');
    expect(mockApi.post).toHaveBeenCalledWith('/enquiries/e2/suggest-price', { price: 44, note: '' });

    await press(r, 'Create PO');
    const [, , buttons] = Alert.alert.mock.calls.find(c => c[0] === 'Create purchase order?');
    await act(async () => { await buttons[1].onPress(); });
    expect(mockApi.post).toHaveBeenCalledWith('/enquiries/e2/purchase-order', {});
  });

  it('wholesaler converts a Confirmed enquiry to an order', async () => {
    mockUser = { _id: 'u1', role: 'Manager', company_id: 'S' };
    mockApi.get.mockResolvedValue({ data: [{ name: 'Pune' }] });
    mockApi.post.mockResolvedValue({ data: { _id: 'o1', order_code: 'ORD-1', total_amount: 1180 } });
    const r = await render({ _id: 'e3', status: 'Confirmed', offered_price: 100, location: 'Pune', company_id: 'S' });
    await press(r, 'Pune');
    await press(r, 'Convert to Order');
    expect(mockApi.post).toHaveBeenCalledWith('/orders/from-enquiry', expect.objectContaining({ enquiry_id: 'e3', rate: 100, branch_name: 'Pune' }));
    expect(Alert.alert).toHaveBeenCalledWith('Order created', expect.stringContaining('ORD-1'), expect.any(Array));
  });

  it('edits an enquiry, parsing specs out of remarks', async () => {
    const r = await render({ _id: 'e4', enq_code: 'ENQ-4', status: 'New', retailer_name: 'Ravi', retailer_mobile: '9999999999', product_name: 'Tile', qty: 5, remarks: 'Size: 60x60 Notes: urgent' });
    await press(r, 'Edit');
    const size = r.root.findAll(n => n.type === 'TextInput' && n.props.value === '60x60');
    expect(size.length).toBe(1);
    await press(r, 'Save changes');
    expect(mockApi.patch).toHaveBeenCalledWith('/enquiries/e4', expect.objectContaining({ retailer_name: 'Ravi', product_name: 'Tile', qty: 5, size: '60x60', remarks: 'urgent' }));
  });

  it('deletes an enquiry after confirmation', async () => {
    const onDeleted = jest.fn();
    const r = await render({ _id: 'e5', status: 'New' }, jest.fn(), onDeleted);
    await press(r, 'Delete');
    const [, , buttons] = Alert.alert.mock.calls.find(c => c[0] === 'Delete enquiry?');
    await act(async () => { await buttons[1].onPress(); });
    expect(mockApi.delete).toHaveBeenCalledWith('/enquiries/e5');
    expect(onDeleted).toHaveBeenCalled();
  });
});

describe('ShowroomEnquiriesScreen (draft -> approval -> bill)', () => {
  const Screen = require('../src/screens/enquiry/ShowroomEnquiriesScreen').default;
  it('creates a draft and sends it for approval', async () => {
    mockApi.get.mockImplementation((path) => {
      if (path === '/showroom-enquiries') return Promise.resolve({ data: { quotations: [] } });
      if (path === '/products/for-select') return Promise.resolve({ data: { products: [{ _id: 'p1', name: 'Tile', code: 'T1', unit: 'Box', retail_price: 100, gst_percent: 18 }] } });
      return Promise.resolve({ data: { customers: [] } });
    });
    mockApi.post.mockResolvedValue({ data: { _id: 'q1' } });
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} />); });
    await flush();
    expect(allText(r)).toContain('No showroom enquiries yet');

    // header "+" opens compose
    const plus = r.root.findAll(n => n.type === 'Icon' && n.props.name === 'plus')[0];
    let btn = plus; while (typeof btn.props.onPress !== 'function') btn = btn.parent;
    await act(async () => { btn.props.onPress(); });
    await press(r, 'Send for Approval');
    expect(allText(r)).toContain('Enter the customer name first.');

    const name = r.root.findAll(n => n.type === 'TextInput' && n.props.placeholder === 'Name')[0];
    await act(async () => { name.props.onChangeText('Asha'); });
    await press(r, 'Select from products');
    await press(r, 'Tile');
    expect(allText(r)).toContain('₹118.00');   // 1 x 100 + 18% GST
    await press(r, 'Send for Approval');
    expect(mockApi.post).toHaveBeenCalledWith('/showroom-enquiries', expect.objectContaining({ customer_name: 'Asha', grand_total: 118, status: 'sent' }));
    expect(mockApi.patch).toHaveBeenCalledWith('/showroom-enquiries/q1/status', { status: 'sent' });
  });

  it('approver applies a discount and approves', async () => {
    const q = { _id: 'q2', quotation_no: 'QT-2', status: 'sent', customer_name: 'Asha', subtotal: 200, grand_total: 236, items: [{ product_name: 'Tile', qty: 2, rate: 100, gst_percent: 18 }] };
    mockApi.get.mockImplementation((path) => Promise.resolve(path === '/showroom-enquiries' ? { data: { quotations: [q] } } : { data: {} }));
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} />); });
    await flush();
    await press(r, 'Review');
    const disc = r.root.findAll(n => n.type === 'TextInput' && n.props.value === '0')[0];
    await act(async () => { disc.props.onChangeText('100'); });
    await press(r, 'Approve');
    expect(mockApi.put).toHaveBeenCalledWith('/showroom-enquiries/q2', expect.objectContaining({ discount_amount: 100, grand_total: 118 }));
    expect(mockApi.patch).toHaveBeenCalledWith('/showroom-enquiries/q2/status', { status: 'accepted' });
  });

  it('sales staff cannot approve', async () => {
    mockUser = { _id: 'u3', role: 'Sales Executive', company_id: 'S' };
    const q = { _id: 'q3', status: 'sent', customer_name: 'A', subtotal: 10, items: [] };
    mockApi.get.mockImplementation((path) => Promise.resolve(path === '/showroom-enquiries' ? { data: { quotations: [q] } } : { data: {} }));
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} />); });
    await flush();
    await press(r, 'Review');
    const t = allText(r);
    expect(t).toContain('Awaiting Admin / Accounts review.');
    expect(t).not.toContain('Approve');
  });
});

describe('MoreMenuScreen', () => {
  const Screen = require('../src/screens/settings/MoreMenuScreen').default;
  it('shows the new Products & Marketplace entries and hides Recycle Bin without permission', async () => {
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} />); });
    expect(allText(r)).toContain('Partner Products');
    expect(allText(r)).toContain('Recycle Bin');
    await act(async () => { setLivePermissions({ products: { view: true, view_deleted: false }, enquiries: { view: false } }); });
    const t = allText(r);
    expect(t).toContain('Partner Products');
    expect(t).not.toContain('Recycle Bin');
    expect(t).not.toContain('Showroom Enquiries');
  });
});
