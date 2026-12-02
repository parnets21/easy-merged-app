/**
 * Feature 3 - editing a saved Purchase Management bill.
 * A bill is one Purchase row per product (shared bill_code). The app edits the rows with
 * PUT /purchases/:id like the web, only while every line is Pending, and recomputes totals with the
 * backend formula (GST rounded to a whole rupee per line).
 */
import React from 'react';
import { Alert } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: View, SafeAreaProvider: View };
});
let mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C' };
jest.mock('../src/hooks/useAuth', () => () => ({ user: mockUser }));
const mockApi = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
jest.mock('../src/services/api', () => ({ __esModule: true, default: mockApi, BASE_URL: 'https://x.test/api' }));
const { setLivePermissions, clearLivePermissions } = require('../src/utils/permissions');

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const textOf = (n) => (typeof n === 'string' ? n : (!n || !n.children ? '' : n.children.map(textOf).join('')));
const allText = (r) => textOf({ children: [].concat(r.toJSON() || []) });
const mounted = [];
const mount = (el) => { const r = ReactTestRenderer.create(el); mounted.push(r); return r; };
afterEach(async () => { await act(async () => { while (mounted.length) mounted.pop().unmount(); }); });
function press(root, label) {
  const texts = root.root.findAll(n => n.type === 'Text' && textOf(n) === label);
  if (!texts.length) throw new Error(`No text "${label}"`);
  let n = texts[0];
  while (n && typeof n.props.onPress !== 'function') n = n.parent;
  return act(async () => { await n.props.onPress(); });
}
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn(), popTo: jest.fn(), addListener: jest.fn(() => () => {}) });

const ROWS = [
  { _id: 'r1', bill_code: 'BILL-0005', purchase_code: 'PUR-0010', supplier_id: 'sup1', supplier_name: 'Kajaria Ltd', warehouse_id: 'w1', warehouse_name: 'Main', product_id: 'p1', product_code: 'GI-1', product_name: 'Glossy Ivory', qty: 10, unit: 'Box', rate: 500, gst_percent: 18, total_amount: 5900, amount_paid: 0, status: 'Pending', stock_in_done: false, invoice_number: 'SI-9', delivery_number: 'LR-1', purchase_date: '2026-02-01T00:00:00.000Z', due_date: '2026-03-03T00:00:00.000Z', notes: 'urgent' },
  { _id: 'r2', bill_code: 'BILL-0005', purchase_code: 'PUR-0011', supplier_id: 'sup1', supplier_name: 'Kajaria Ltd', warehouse_id: 'w1', warehouse_name: 'Main', product_id: 'p2', product_code: 'MG-2', product_name: 'Matt Grey', qty: 4, unit: 'Box', rate: 250, gst_percent: 12, total_amount: 1120, amount_paid: 0, status: 'Pending', stock_in_done: false, invoice_number: 'SI-9', delivery_number: 'LR-1', purchase_date: '2026-02-01T00:00:00.000Z', due_date: '2026-03-03T00:00:00.000Z', notes: 'urgent' },
];

beforeEach(() => {
  jest.clearAllMocks();
  clearLivePermissions();
  mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C' };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockApi.put.mockImplementation((path, body) => {
    const row = ROWS.find(r => path === `/purchases/${r._id}`);
    return Promise.resolve({ data: { ...row, ...body, amount: body.qty * body.rate, total_amount: body.qty * body.rate + Math.round(body.qty * body.rate * body.gst_percent / 100) } });
  });
});

const P = require('../src/config/modulesPurchase');
const { MODULES } = require('../src/config/modules');
const bill = () => MODULES.purchases.list.group(ROWS)[0];

describe('purchase bill maths (same as purchaseController)', () => {
  it('rounds GST to a whole rupee per line, like the backend', () => {
    // 3 x 333.33 = 999.99 ; GST 18% = 179.9982 -> 180 ; total 1179.99
    expect(P.purchaseLine({ qty: '3', rate: '333.33', gst_percent: '18' })).toEqual({ amount: 999.99, gst: 180, total: 1179.99 });
    expect(P.purchaseLine({ qty: 2, rate: 100 }).gst).toBe(36);            // GST defaults to 18
    expect(P.purchaseLine({ qty: 2, rate: 100, gst_percent: '0' }).gst).toBe(0);
  });
  it('sums the lines and ignores empty ones', () => {
    const t = P.purchaseBillTotals([{ qty: 10, rate: 500, gst_percent: 18 }, { qty: 4, rate: 250, gst_percent: 12 }, { qty: '', rate: 9 }]);
    expect(t).toEqual({ taxable: 6000, gst: 1020, total: 7020 });
  });
  it('the form total matches the sum of the saved rows', () => {
    const totals = MODULES.purchases.totals({ items: [{ qty: '10', rate: '500', gst_percent: '18' }, { qty: '4', rate: '250', gst_percent: '12' }] });
    expect(totals.map(t => t[0])).toEqual(['Taxable amount', 'GST', 'Bill total']);
    expect(totals[2][1]).toMatch(/7,020\.00/);
    expect(bill().total_amount).toBe(7020);
  });
});

describe('grouping and edit rules', () => {
  it('groups the rows of one bill and keeps the saved lines for editing', () => {
    const b = bill();
    expect(ROWS.length).toBe(2);
    expect(b.bill_code).toBe('BILL-0005');
    expect(b._rows.map(r => r._id)).toEqual(['r1', 'r2']);
    expect(b._rows[0].product_id).toBe('p1');
    expect(b.items).toHaveLength(2);
  });
  it('only a Pending / Approved bill can be edited, only by purchase roles', () => {
    const owner = { role: 'Company Owner' };
    expect(P.isPurchaseBillEditable(bill(), owner)).toBe(true);
    expect(P.isPurchaseBillEditable(bill(), { role: 'Accountant' })).toBe(true);
    expect(P.isPurchaseBillEditable(bill(), { role: 'Warehouse Staff' })).toBe(false);
    expect(P.isPurchaseBillEditable(bill(), { role: 'Sales Executive' })).toBe(false);
    expect(P.isPurchaseBillEditable(MODULES.purchases.list.group(ROWS.map(r => ({ ...r, status: 'Approved' })))[0], owner)).toBe(true);   // same as the backend: stock is not in yet
    for (const status of ['Received', 'Completed', 'Cancelled']) {
      const locked = MODULES.purchases.list.group(ROWS.map(r => ({ ...r, status })))[0];
      expect(P.isPurchaseBillEditable(locked, owner)).toBe(false);
    }
    const oneReceived = MODULES.purchases.list.group([ROWS[0], { ...ROWS[1], status: 'Received' }])[0];
    expect(P.isPurchaseBillEditable(oneReceived, owner)).toBe(false);
    const stocked = MODULES.purchases.list.group([{ ...ROWS[0], stock_in_done: true }, ROWS[1]])[0];
    expect(P.isPurchaseBillEditable(stocked, owner)).toBe(false);
  });
  it('seeds the edit form with every saved line and its id', () => {
    const seed = P.purchaseEditSeed(bill());
    expect(seed.purchase_date).toBe('2026-02-01');
    expect(seed.due_date).toBe('2026-03-03');
    expect(seed.items).toEqual([
      expect.objectContaining({ row_id: 'r1', product_id: 'p1', product_name: 'Glossy Ivory', qty: 10, rate: 500, gst_percent: 18 }),
      expect.objectContaining({ row_id: 'r2', product_id: 'p2', qty: 4, rate: 250, gst_percent: 12 }),
    ]);
  });
});

describe('savePurchaseBill', () => {
  const payload = (over = {}) => ({
    supplier_id: 'sup2', supplier_name: 'Somany Ltd', warehouse_id: 'w2', warehouse_name: 'North', invoice_number: 'SI-10', delivery_number: 'LR-2',
    purchase_date: '2026-02-05', due_date: '2026-03-07', notes: 'changed',
    items: [
      { row_id: 'r1', product_id: 'p9', product_code: 'NEW-9', product_name: 'New Tile', qty: 12, unit: 'Box', rate: 510, gst_percent: '18' },
      { row_id: 'r2', product_id: 'p2', product_code: 'MG-2', product_name: 'Matt Grey', qty: 4, unit: 'Box', rate: 260, gst_percent: '12' },
    ],
    ...over,
  });

  it('PUTs each saved line (never POSTs a new bill) with the shared header and its own product, qty, rate and GST', async () => {
    const updated = await P.savePurchaseBill(bill(), payload());
    expect(mockApi.post).not.toHaveBeenCalled();
    expect(mockApi.put).toHaveBeenCalledTimes(2);
    expect(mockApi.put).toHaveBeenNthCalledWith(1, '/purchases/r1', {
      supplier_id: 'sup2', supplier_name: 'Somany Ltd', warehouse_id: 'w2', warehouse_name: 'North', invoice_number: 'SI-10', delivery_number: 'LR-2',
      purchase_date: '2026-02-05', due_date: '2026-03-07', notes: 'changed',
      product_id: 'p9', product_code: 'NEW-9', product_name: 'New Tile', qty: 12, unit: 'Box', rate: 510, gst_percent: 18,
    });
    expect(mockApi.put.mock.calls[1][0]).toBe('/purchases/r2');
    expect(mockApi.put.mock.calls[1][1]).toMatchObject({ qty: 4, rate: 260, gst_percent: 12, supplier_name: 'Somany Ltd' });
    // the returned bill is the regrouped, saved data (same bill_code, new total)
    expect(updated.bill_code).toBe('BILL-0005');
    expect(updated._rows).toHaveLength(2);
    expect(updated.total_amount).toBe(7222 + 1165); // (12x510)+GST 1102 ; (4x260)+GST 125
  });

  it('clears the optional warehouse and due date when the user removes them', async () => {
    await P.savePurchaseBill(bill(), payload({ warehouse_id: undefined, warehouse_name: undefined, due_date: undefined }));
    expect(mockApi.put.mock.calls[0][1]).toMatchObject({ warehouse_id: '', warehouse_name: '', due_date: '' });
  });

  it('puts the first line back if a later line fails, and reports the error', async () => {
    mockApi.put.mockImplementationOnce((path, body) => Promise.resolve({ data: { ...ROWS[0], ...body } }))
      .mockRejectedValueOnce(Object.assign(new Error('A Received purchase is locked and cannot be edited.'), { status: 400 }));
    await expect(P.savePurchaseBill(bill(), payload())).rejects.toThrow(/locked/);
    const calls = mockApi.put.mock.calls;
    expect(calls).toHaveLength(3);
    expect(calls[2][0]).toBe('/purchases/r1');
    expect(calls[2][1]).toMatchObject({ product_id: 'p1', product_name: 'Glossy Ivory', qty: 10, rate: 500, supplier_name: 'Kajaria Ltd', invoice_number: 'SI-9' });
  });

  it('refuses a line that is not part of the bill', async () => {
    await expect(P.savePurchaseBill(bill(), payload({ items: [{ row_id: 'zzz', qty: 1, rate: 1 }] }))).rejects.toThrow(/could not be matched/);
    expect(mockApi.put).not.toHaveBeenCalled();
  });
});

describe('Edit screens', () => {
  const Detail = require('../src/screens/modules/ModuleDetailScreen').default;
  const Form = require('../src/screens/modules/ModuleFormScreen').default;

  const detail = async () => {
    let r;
    await act(async () => { r = mount(<Detail navigation={nav()} route={{ params: { moduleId: 'purchases', item: bill() } }} />); });
    await flush();
    return r;
  };

  it('Purchase detail offers Edit for a Pending bill and shows the saved lines', async () => {
    const r = await detail();
    const t = allText(r);
    expect(t).toContain('Glossy Ivory');
    expect(t).toContain('Matt Grey');
    expect(t).toContain('Edit');
    expect(t).not.toContain('Rows');   // internal row copies are not displayed
  });
  it('hides Edit once the goods are received', async () => {
    const approved = MODULES.purchases.list.group(ROWS.map(r => ({ ...r, status: 'Received' })))[0];
    let r;
    await act(async () => { r = mount(<Detail navigation={nav()} route={{ params: { moduleId: 'purchases', item: approved } }} />); });
    await flush();
    expect(allText(r)).not.toMatch(/\bEdit\b/);
  });
  it('hides Edit from a role without purchases.edit', async () => {
    setLivePermissions({ purchases: { view: true, edit: false, create: false } });
    const r = await detail();
    expect(allText(r)).not.toMatch(/\bEdit\b/);
  });
  it('hides Edit from the Warehouse Staff role', async () => {
    mockUser = { _id: 'u2', role: 'Warehouse Staff', company_id: 'C' };
    const r = await detail();
    expect(allText(r)).not.toMatch(/\bEdit\b/);
  });

  it('edit form loads the saved bill, has no Add/Delete item controls, saves via PUT and returns to the updated bill', async () => {
    const navigation = nav();
    let r;
    await act(async () => { r = mount(<Form navigation={navigation} route={{ params: { moduleId: 'purchases', item: bill() } }} />); });
    const t = allText(r);
    expect(t).toContain('Edit Purchase Management');
    expect(t).toContain('Kajaria Ltd');         // supplier shown by name, not "Selected"
    expect(t).toContain('Glossy Ivory');
    expect(t).not.toContain('Add item');
    expect(t).not.toContain('Receive stock immediately');
    expect(t).toMatch(/Bill total.*7,020\.00/);
    const qty = r.root.findAll(n => n.type === 'TextInput' && n.props.value === '10')[0];
    await act(async () => { qty.props.onChangeText('12'); });
    expect(allText(r)).toMatch(/Bill total.*8,200\.00/);
    await press(r, 'Save Changes');
    expect(mockApi.post).not.toHaveBeenCalled();
    expect(mockApi.put).toHaveBeenCalledTimes(2);
    const [path, body] = mockApi.put.mock.calls[0];
    expect(path).toBe('/purchases/r1');
    expect(body).toMatchObject({ qty: 12, rate: 500, product_id: 'p1', product_name: 'Glossy Ivory', supplier_id: 'sup1', invoice_number: 'SI-9', purchase_date: '2026-02-01' });
    // the success dialog returns to the open bill with the saved data
    const [, , buttons] = Alert.alert.mock.calls.find(c => c[0] === 'Saved');
    await act(async () => { buttons[0].onPress(); });
    expect(navigation.popTo).toHaveBeenCalledWith('ModuleDetail', expect.objectContaining({ moduleId: 'purchases', item: expect.objectContaining({ bill_code: 'BILL-0005' }) }));
  });

  it('a failed save shows the backend message and does not leave the form', async () => {
    mockApi.put.mockRejectedValue(Object.assign(new Error('A Received purchase is locked and cannot be edited.'), { status: 400 }));
    const navigation = nav();
    let r;
    await act(async () => { r = mount(<Form navigation={navigation} route={{ params: { moduleId: 'purchases', item: bill() } }} />); });
    await press(r, 'Save Changes');
    expect(Alert.alert).toHaveBeenCalledWith('Error', expect.stringContaining('locked'));
    expect(navigation.popTo).not.toHaveBeenCalled();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('creating a new purchase still works: POST /purchases, Add item available', async () => {
    mockApi.post.mockResolvedValue({ data: { bill_code: 'BILL-0006', purchases: [] } });
    const navigation = nav();
    let r;
    await act(async () => { r = mount(<Form navigation={navigation} route={{ params: { moduleId: 'purchases' } }} />); });
    const t = allText(r);
    expect(t).toContain('Add item');
    expect(t).toContain('Receive stock immediately');
  });
});
