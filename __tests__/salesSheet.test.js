/**
 * Feature 5 - Stone Calculator: Sales Sheet + PDF.
 * Calculations mirror the web SalesSheet (area = L x W in the output unit rounded to 2 decimals,
 * amount = area x rate, final = sub total + GST + charges). Sheets are stored on the server (shared with the web);
 * the server is replaced by test-utils/fakeStoneServer.js, the real server logic is tested in the backend.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('@react-navigation/native', () => {
  const R = require('react');
  return { ...jest.requireActual('@react-navigation/native'), useFocusEffect: (cb) => { R.useEffect(cb, [cb]); } };
});
let mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C' };
jest.mock('../src/hooks/useAuth', () => () => ({ user: mockUser }));
const mockApi = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
jest.mock('../src/services/api', () => ({ __esModule: true, default: mockApi, BASE_URL: 'https://x.test/api' }));
const mockShare = jest.fn(() => Promise.resolve('/tmp/x.pdf'));
const fakeServer = require('../test-utils/fakeStoneServer');
jest.mock('../src/utils/pdfShare', () => ({ htmlToPdfAndShare: (...a) => mockShare(...a) }));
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
  if (!n) throw new Error(`"${label}" is not pressable`);
  return act(async () => { await n.props.onPress(); });
}
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => {}) });
const byLabelText = (root, label) => root.root.findAll(n => n.type === 'TextInput' && n.props.accessibilityLabel === label)[0];
const setText = (root, label, v) => act(async () => { byLabelText(root, label).props.onChangeText(v); });

const calc = require('../src/utils/salesCalc');
const withoutId = (sheet, over = {}) => { const { id, ...rest } = sheet; return { ...rest, ...over }; };
const SHEET = {
  id: 's1', sheetNo: 'SS-0001', sheetType: 'sales', product: 'granite', name: 'Black Galaxy', party: 'Shree Interiors', date: '2026-03-04',
  customerDetails: { name: 'Shree Interiors', phone: '9876543210', address: '12 Baner Road', city: 'Pune' },
  inputUnit: 'inch', outputUnit: 'feet', gstAmount: 100, loadingCharge: '50', unloadingCharge: '25', transportCharge: '', insuranceCharge: '10',
  rows: [
    { slabNo: '1', blockNo: 'B-7', length: '122', width: '38', salesRate: '100', thickness: '18mm' },
    { slabNo: '2', blockNo: 'B-7', length: '60', width: '30', salesRate: '80' },
    { slabNo: '', blockNo: '', length: '12', width: '12', salesRate: '50' },
  ],
};

let server;
beforeEach(async () => {
  jest.clearAllMocks();
  require('../src/services/stoneService').resetStoneCache();
  clearLivePermissions();
  await AsyncStorage.clear();
  mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C' };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  server = fakeServer.install(mockApi, (path) => (path === '/profile' ? { data: { company: { name: 'Ezy Tiles Pvt Ltd', address: '12 MG Road', city: 'Pune', state: 'Maharashtra', pin_code: '411001', gst_number: '27ABCDE1234F1Z5', mobile: '9000000000' } } } : undefined));
});

describe('sales sheet maths (web parity)', () => {
  it('area = L x W converted to the output unit, 2 decimals; amount = area x rate', () => {
    const c = calc.calcSales(SHEET);
    expect(c.rows[0]).toMatchObject({ area: 32.19, rate: 100, amount: 3219 });   // 122in x 38in -> 10.1667ft x 3.1667ft
    expect(c.rows[1]).toMatchObject({ area: 12.5, amount: 1000 });
    expect(c.rows[2]).toMatchObject({ area: 1, amount: 50 });
  });
  it('totals: sub total + GST amount + loading + unloading + transportation + insurance', () => {
    const c = calc.calcSales(SHEET);
    expect(c.totalArea).toBe(45.69);
    expect(c.subTotal).toBe(4269);
    expect(c.additional).toBe(85);
    expect(c.finalTotal).toBe(4269 + 100 + 85);
    expect(calc.sheetFinalTotal(SHEET)).toBe(4454);
  });
  it('uses the sheet units (centimeter -> meter)', () => {
    const c = calc.calcSales({ inputUnit: 'centimeter', outputUnit: 'meter', rows: [{ length: '200', width: '100', salesRate: '1000' }] });
    expect(c.rows[0]).toMatchObject({ area: 2, amount: 2000 });
  });
  it('an incomplete row counts as 0 and never NaN', () => {
    const c = calc.calcSales({ rows: [{ length: '10', width: '', salesRate: '5' }], gstAmount: 'abc' });
    expect(c.rows[0].area).toBe(0);
    expect(c.finalTotal).toBe(0);
  });
  it('groups slabs by block (blocks first, loose slabs last) with block totals', () => {
    const g = calc.calcSales(SHEET).groups;
    expect(g.map(x => x.blockNo)).toEqual(['B-7', '']);
    expect(g[0]).toMatchObject({ idxs: [0, 1], area: 44.69, amount: 4219 });
  });
  it('validates the sheet before saving', () => {
    const ok = { party: 'A', partyPhone: '', date: '2026-03-04', gstAmount: '', loadingCharge: '' };
    const rows = [{ length: '10', width: '5', salesRate: '20' }];
    expect(calc.validateSalesSheet(ok, rows)).toBe('');
    expect(calc.validateSalesSheet({ ...ok, party: ' ' }, rows)).toMatch(/Customer name/);
    expect(calc.validateSalesSheet({ ...ok, partyPhone: '123' }, rows)).toMatch(/10 digits/);
    expect(calc.validateSalesSheet({ ...ok, date: '04/03/2026' }, rows)).toMatch(/YYYY-MM-DD/);
    expect(calc.validateSalesSheet(ok, [])).toMatch(/at least one slab/);
    expect(calc.validateSalesSheet(ok, [{ length: '10', width: '0' }])).toMatch(/greater than 0/);
    expect(calc.validateSalesSheet({ ...ok, loadingCharge: '-5' }, rows)).toMatch(/0 or more/);
  });
});

describe('sold slabs come from the server', () => {
  const { stoneService } = require('../src/services/stoneService');
  it('a sale takes its purchased slabs, a removed slab / deleted sale gives them back', async () => {
    const p = await stoneService.create({ sheetType: 'purchase', party: 'Q', blockNo: 'B', rows: [{ length: '1', width: '1' }, { length: '1', width: '1' }, { length: '1', width: '1' }] });
    const row = (i) => ({ length: '1', width: '1', srcSheetId: p.id, srcRow: i });
    const sale = await stoneService.create({ sheetType: 'sales', party: 'C', rows: [row(0), row(2)] });
    await stoneService.list();
    expect([...stoneService.soldSet(p.id)]).toEqual([0, 2]);
    await stoneService.update(sale.id, { rows: [row(0)] });
    await stoneService.list();
    expect([...stoneService.soldSet(p.id)]).toEqual([0]);
    await stoneService.remove(sale.id);
    await stoneService.list();
    expect([...stoneService.soldSet(p.id)]).toEqual([]);
  });
  it('selling a slab that is already sold is refused with the server message', async () => {
    const p = await stoneService.create({ sheetType: 'purchase', party: 'Q', rows: [{ length: '1', width: '1' }] });
    await stoneService.create({ sheetType: 'sales', party: 'A', rows: [{ srcSheetId: p.id, srcRow: 0 }] });
    await expect(stoneService.create({ sheetType: 'sales', party: 'B', rows: [{ srcSheetId: p.id, srcRow: 0 }] })).rejects.toThrow(/already sold/);
  });
  it('an edit made on an out-of-date copy is refused, not silently applied', async () => {
    const s = await stoneService.create({ sheetType: 'purchase', party: 'Q', rows: [] });
    await stoneService.update(s.id, { party: 'Changed elsewhere' }, s.version);      // someone else saved first
    await expect(stoneService.update(s.id, { party: 'Mine' }, s.version)).rejects.toThrow(/changed by someone else/);
    expect((await stoneService.get(s.id)).party).toBe('Changed elsewhere');
  });
  it('create never sends server-owned fields (id, sheetNo, version)', async () => {
    await stoneService.create({ id: 'local-1', sheetNo: 'SS-0099', version: 4, sheetType: 'purchase', party: 'Q', rows: [] });
    const body = server.calls.find(c => c[0] === 'POST' && c[1] === '/stone-sheets')[2];
    expect(body).toEqual({ sheetType: 'purchase', party: 'Q', rows: [] });
  });
});
describe('sales sheet PDF', () => {
  const { buildSalesSheetHtml } = require('../src/utils/salesSheetHtml');
  const { shareSalesSheetPdf } = require('../src/utils/salesSheetPdf');
  const company = { name: 'Ezy Tiles Pvt Ltd', address: '12 MG Road', city: 'Pune', gst_number: '27ABCDE1234F1Z5', mobile: '9000000000' };

  it('contains company, sheet number, date, customer, slabs, calculations and totals on A4', () => {
    const html = buildSalesSheetHtml(SHEET, company);
    expect(html).toContain('size:A4');
    for (const needle of ['Ezy Tiles Pvt Ltd', '27ABCDE1234F1Z5', 'Sales Sheet', 'SS-0001', '04-Mar-2026', 'Shree Interiors', '9876543210', '12 Baner Road',
      'Block B-7', 'Other slabs', 'Slab 1', '122', '38', '32.19', '100.00', '3,219.00', 'Block total (2 slabs)', '4,219.00', '45.69', '4,269.00', '100.00', 'Final Total', '4,454.00']) {
      expect(html).toContain(needle);
    }
  });
  it('escapes user text', () => {
    const html = buildSalesSheetHtml({ ...SHEET, party: 'A <b>&</b> Co', customerDetails: { name: 'A <b>&</b> Co' } }, company);
    expect(html).toContain('A &lt;b&gt;&amp;&lt;/b&gt; Co');
    expect(html).not.toContain('<b>&</b>');
  });
  it('shareSalesSheetPdf loads the company from the backend, builds the PDF and opens the share sheet', async () => {
    await shareSalesSheetPdf(SHEET);
    expect(mockApi.get).toHaveBeenCalledWith('/profile');
    const [html, name, opts] = mockShare.mock.calls[0];
    expect(html).toContain('Ezy Tiles Pvt Ltd');
    expect(name).toBe('Sales-Sheet-SS-0001');
    expect(opts).toMatchObject({ width: 595, height: 842 });
  });
  it('does not produce a PDF without company details (the letterhead would be blank)', async () => {
    mockApi.get.mockRejectedValue(new Error('Cannot reach the server'));
    await expect(shareSalesSheetPdf(SHEET)).rejects.toThrow('Cannot reach the server');
    expect(mockShare).not.toHaveBeenCalled();
  });
});

describe('SalesSheetFormScreen', () => {
  const Form = require('../src/screens/tools/SalesSheetFormScreen').default;
  const { stoneService } = require('../src/services/stoneService');
  const render = async (params = {}, navigation = nav()) => {
    let r;
    await act(async () => { r = mount(<Form navigation={navigation} route={{ params }} />); });
    await flush();
    return { r, navigation };
  };

  it('creates a numbered sales sheet from the entered customer and slab, with live totals', async () => {
    const { r, navigation } = await render();
    await setText(r, 'Customer name *', 'Om Traders');
    await setText(r, 'Mobile', '9876543210');
    await press(r, 'Add row');
    await act(async () => { r.root.findAll(n => n.type === 'TextInput' && n.props.keyboardType === 'decimal-pad')[0].props.onChangeText('122'); });
    const dec = () => r.root.findAll(n => n.type === 'TextInput' && n.props.keyboardType === 'decimal-pad');
    await act(async () => { dec()[1].props.onChangeText('38'); });
    await act(async () => { dec()[2].props.onChangeText('100'); });
    expect(allText(r)).toContain('Area 32.19 ft² · Amount ₹3,219.00');
    await setText(r, 'GST amount (₹)', '580');
    expect(allText(r)).toMatch(/Final total₹3,799\.00/);
    await press(r, 'Save Sales Sheet');
    const saved = await stoneService.list();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ sheetType: 'sales', sheetNo: 'SS-0001', party: 'Om Traders', finalTotal: 3799, subTotal: 3219, gstAmount: 580, total: 32.19 });
    expect(saved[0].customerDetails).toMatchObject({ name: 'Om Traders', phone: '9876543210' });
    expect(saved[0].rows).toHaveLength(1);
    const posted = server.calls.find(c => c[0] === 'POST' && c[1] === '/stone-sheets')[2];
    expect(posted).not.toHaveProperty('sheetNo'); expect(posted).not.toHaveProperty('version'); expect(posted).not.toHaveProperty('id');
    const [, , buttons] = Alert.alert.mock.calls.find(c => c[0] === 'Saved');
    buttons[0].onPress();
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('rejects an incomplete sheet without saving', async () => {
    const { r } = await render();
    await press(r, 'Save Sales Sheet');
    expect(Alert.alert).toHaveBeenCalledWith('Check the sheet', 'Customer name is required.');
    await setText(r, 'Customer name *', 'Om');
    await press(r, 'Save Sales Sheet');
    expect(Alert.alert).toHaveBeenLastCalledWith('Check the sheet', 'Add at least one slab with length and width.');
    expect(await stoneService.list()).toHaveLength(0);
  });

  it('editing keeps the sheet number, updates the same record and releases a removed purchased slab', async () => {
    const created = await stoneService.create(withoutId(SHEET, {
      rows: [{ slabNo: '1', blockNo: 'B-1', length: '10', width: '10', salesRate: '10', srcSheetId: 'p1', srcRow: 0 }, { slabNo: '2', blockNo: 'B-1', length: '10', width: '10', salesRate: '10', srcSheetId: 'p1', srcRow: 1 }],
    }));
    const { r } = await render({ sheet: created });
    expect(allText(r)).toContain('SS-0001');
    await act(async () => { r.root.findAll(n => n.props.accessibilityLabel === 'Delete slab 2')[0].props.onPress(); });
    await press(r, 'Save Changes');
    const list = await stoneService.list();
    expect(list).toHaveLength(1);                         // no duplicate sheet
    expect(list[0].id).toBe(created.id);
    expect(list[0].sheetNo).toBe('SS-0001');
    expect(list[0].rows).toHaveLength(1);
    expect(server.calls.find(c => c[0] === 'PUT')[2].version).toBe(created.version);
    expect([...server.locks.keys()]).toEqual(['p1#0']);
  });

  it('a role without stone_calc.create cannot save', async () => {
    setLivePermissions({ stone_calc: { view: true, create: false, delete: false } });
    const { r } = await render();
    await setText(r, 'Customer name *', 'Om');
    await press(r, 'Save Sales Sheet');
    expect(Alert.alert).toHaveBeenCalledWith('Not allowed', expect.stringContaining('permission'));
    expect(await stoneService.list()).toHaveLength(0);
  });

  it('a role without stone_calc access sees Access Denied', async () => {
    setLivePermissions({ stone_calc: { view: false } });
    const { r } = await render();
    expect(allText(r)).not.toContain('Save Sales Sheet');
  });
});

describe('SalesBlockPicker', () => {
  const Picker = require('../src/screens/tools/SalesBlockPicker').default;
  const { stoneService } = require('../src/services/stoneService');

  it('offers only unsold slabs of purchased blocks and builds sales rows linked to the source slab', async () => {
    const block = await stoneService.create({
      sheetType: 'purchase', product: 'granite', name: 'Black Galaxy', party: 'Quarry Co', blockNo: 'B-9', thickness: '18mm', inputUnit: 'inch', outputUnit: 'feet',
      rows: [{ length: '100', width: '60' }, { length: '90', width: '50' }, { length: '80', width: '40' }],
    });
    await stoneService.create({ sheetType: 'sales', party: 'Earlier buyer', rows: [{ srcSheetId: block.id, srcRow: 0 }] });     // slab 1 already sold
    const onAdd = jest.fn();
    let r;
    await act(async () => { r = mount(<Picker visible material="granite" existingRows={[]} inputUnit="inch" outputUnit="feet" onClose={jest.fn()} onAdd={onAdd} />); });
    await flush();
    expect(allText(r)).toContain('Block B-9');
    expect(allText(r)).toContain('2 slab(s) available');
    await press(r, 'Block B-9');
    const t = allText(r);
    expect(t).not.toContain('Slab 1');
    expect(t).toContain('Slab 2');
    expect(t).toContain('Slab 3');
    const dec = () => r.root.findAll(n => n.type === 'TextInput' && n.props.keyboardType === 'decimal-pad');
    await act(async () => { dec()[0].props.onChangeText('120'); });                // block rate
    await act(async () => { dec()[1].props.onChangeText('90'); });                 // slab 2 length (also selects it)
    await act(async () => { dec()[2].props.onChangeText('45'); });                 // slab 2 width
    await press(r, 'Add 1 slab(s)');
    expect(onAdd).toHaveBeenCalledWith([expect.objectContaining({
      slabNo: '2', length: '90', width: '45', salesRate: '120', blockNo: 'B-9', thickness: '18mm', srcSheetId: block.id, srcRow: 1, purchaseLength: '90', purchaseWidth: '50',
    })]);
  });

  it('does not offer a slab that is already on the sheet', async () => {
    const block = await stoneService.create({ sheetType: 'purchase', product: 'granite', party: 'Quarry Co', blockNo: 'B-1', rows: [{ length: '10', width: '10' }] });
    let r;
    await act(async () => { r = mount(<Picker visible material="granite" existingRows={[{ srcSheetId: block.id, srcRow: 0 }]} inputUnit="inch" outputUnit="feet" onClose={jest.fn()} onAdd={jest.fn()} />); });
    await flush();
    expect(allText(r)).toContain('No block with available slabs');
  });
});

describe('Stone Calculator list & view for sales sheets', () => {
  const Stone = require('../src/screens/tools/StoneCalculationScreen').default;
  const View = require('../src/screens/tools/SalesSheetViewScreen').default;
  const { stoneService } = require('../src/services/stoneService');

  const renderList = async (navigation = nav()) => {
    let r;
    await act(async () => { r = mount(<Stone navigation={navigation} />); });
    await flush();
    return { r, navigation };
  };

  it('lists a sales sheet with its number and final total and routes View / Edit to the sales screens', async () => {
    const s = await stoneService.create(withoutId(SHEET));
    const { r, navigation } = await renderList();
    const t = allText(r);
    expect(t).toContain('Shree Interiors');
    expect(t).toContain('Sales · SS-0001 · ₹4,454');
    await press(r, 'View');
    expect(navigation.navigate).toHaveBeenCalledWith('SalesSheetView', { sheetId: s.id });
    await press(r, 'Edit');
    expect(navigation.navigate).toHaveBeenCalledWith('SalesSheetForm', expect.objectContaining({ sheet: expect.objectContaining({ id: s.id }) }));
  });

  it('the Sales Sheet card starts a new sheet', async () => {
    const { r, navigation } = await renderList();
    await press(r, 'Sales Sheet');
    expect(navigation.navigate).toHaveBeenCalledWith('SalesSheetForm');
  });

  it('Share on a sales sheet creates the A4 PDF (not the plain text share)', async () => {
    await stoneService.create(withoutId(SHEET));
    const { r } = await renderList();
    await press(r, 'Share');
    expect(mockShare).toHaveBeenCalledTimes(1);
    expect(mockShare.mock.calls[0][1]).toBe('Sales-Sheet-SS-0001');
  });

  it('deleting a sales sheet removes it and gives its purchased slabs back', async () => {
    await stoneService.create(withoutId(SHEET, { rows: [{ length: '10', width: '10', srcSheetId: 'p1', srcRow: 3 }] }));
    expect([...server.locks.keys()]).toEqual(['p1#3']);
    const { r } = await renderList();
    await press(r, 'Delete');
    const [, , buttons] = Alert.alert.mock.calls.find(c => String(c[0]).startsWith('Delete Sheet'));
    await act(async () => { await buttons[1].onPress(); });
    expect(await stoneService.list()).toHaveLength(0);
    expect([...server.locks.keys()]).toEqual([]);
  });

  it('delete is blocked for a role without stone_calc.delete', async () => {
    setLivePermissions({ stone_calc: { view: true, create: true, delete: false } });
    await stoneService.create(withoutId(SHEET));
    const { r } = await renderList();
    await press(r, 'Delete');
    expect(Alert.alert).toHaveBeenCalledWith('Not allowed', expect.stringContaining('permission'));
    expect(await stoneService.list()).toHaveLength(1);
  });

  it('view screen shows the bill grouped by block and shares the PDF; Edit / Delete follow permissions', async () => {
    const s = await stoneService.create(withoutId(SHEET));
    const navigation = nav();
    let r;
    await act(async () => { r = mount(<View navigation={navigation} route={{ params: { sheetId: s.id } }} />); });
    await flush();
    const t = allText(r);
    expect(t).toContain('Block B-7');
    expect(t).toContain('Other slabs');
    expect(t).toContain('₹4,454.00');
    expect(t).toContain('SS-0001');
    await press(r, 'Print / Share PDF (A4)');
    expect(mockShare).toHaveBeenCalledTimes(1);
    await press(r, 'Edit');
    expect(navigation.navigate).toHaveBeenCalledWith('SalesSheetForm', expect.objectContaining({ sheet: expect.objectContaining({ id: s.id }) }));
  });

  it('view screen: a viewer without edit / delete rights only sees the PDF button', async () => {
    setLivePermissions({ stone_calc: { view: true, create: false, delete: false } });
    const s = await stoneService.create(withoutId(SHEET));
    let r;
    await act(async () => { r = mount(<View navigation={nav()} route={{ params: { sheetId: s.id } }} />); });
    await flush();
    const t = allText(r);
    expect(t).toContain('Print / Share PDF (A4)');
    expect(t).not.toMatch(/\bEdit\b/);
    expect(t).not.toMatch(/\bDelete\b/);
  });

  it('purchase sheets still open the existing editor (Purchase Sheet is untouched)', async () => {
    await stoneService.create({ sheetType: 'purchase', product: 'granite', party: 'Quarry Co', date: '2026-02-01', inputUnit: 'inch', outputUnit: 'feet', total: 10, rows: [{ length: '10', width: '10' }] });
    const { r, navigation } = await renderList();
    await press(r, 'View');
    expect(navigation.navigate).not.toHaveBeenCalled();     // in-screen view, as before
    expect(allText(r)).toContain('Quarry Co');
  });
});
