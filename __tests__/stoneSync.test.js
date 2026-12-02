/**
 * Web <-> app synchronisation of Stone Calculator data: Purchase Ledger payments on the server,
 * one-time import of data that only exists on the phone, and calculation parity with the web.
 * The server is replaced by test-utils/fakeStoneServer.js; the real server logic is tested
 * against a real MongoDB in EzyEnquiry-backend/scripts/sync/.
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
const fakeServer = require('../test-utils/fakeStoneServer');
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

let server;
beforeEach(async () => {
  jest.clearAllMocks();
  require('../src/services/stoneService').resetStoneCache();
  clearLivePermissions();
  await AsyncStorage.clear();
  mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C' };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  server = fakeServer.install(mockApi);
});

const PURCHASE = {
  sheetType: 'purchase', product: 'granite', name: 'Black Galaxy', party: 'Quarry Co', partyPhone: '9876543210', partyAddress: 'Quarry Road', partyCity: 'Jaipur',
  date: '2026-03-01', inputUnit: 'inch', outputUnit: 'feet', quantityOption: true, gstAmount: 250, loadingCharge: '50',
  rows: [{ length: '122', width: '38', pieces: '1', purchaseRate: '60' }, { length: '100', width: '60', pieces: '1', purchaseRate: '60' }, { length: '90', width: '50', pieces: '1', purchaseRate: '60' }],
};

describe('Purchase Ledger on the server', () => {
  const Ledger = require('../src/screens/tools/PurchaseLedgerScreen').default;
  const { stoneService } = require('../src/services/stoneService');
  const { purchaseLedgerService } = require('../src/services/purchaseLedgerService');
  const render = async () => {
    let r; const navigation = nav();
    await act(async () => { r = mount(<Ledger navigation={navigation} />); });
    await flush();
    return { r, navigation };
  };

  it('shows purchases (purchase sheets) and payments that were created on the web', async () => {
    await stoneService.create(PURCHASE);
    server.payments.push({ id: 'webpay', supplier: 'quarry co', date: '2026-03-05', amount: 2000, mode: 'UPI', reference: '', note: '', sheetId: '', clientId: 'web-1' });
    const { r } = await render();
    const t = allText(r);
    expect(t).toContain('Quarry Co');
    expect(t).toContain('₹6,606.60');                  // 6306.60 + GST 250 + loading 50
    expect(t).toContain('₹2,000.00');                  // paid on the web, same supplier (name match ignores case)
    expect(t).toContain('Due ₹4,606.60');
    expect(mockApi.get).toHaveBeenCalledWith('/purchase-ledger/payments', undefined);
  });

  it('records a payment on the server (not on the phone) and shows it', async () => {
    await stoneService.create(PURCHASE);
    const { r } = await render();
    await press(r, 'Quarry Co');
    await press(r, 'Record Payment');
    const inputs = () => r.root.findAll(n => n.type === 'TextInput' && n.props.keyboardType === 'decimal-pad');
    await act(async () => { inputs()[0].props.onChangeText('1500'); });
    await press(r, 'Save');
    const post = server.calls.find(c => c[0] === 'POST' && c[1] === '/purchase-ledger/payments');
    expect(post[2]).toMatchObject({ supplier: 'Quarry Co', amount: 1500, mode: 'Cash' });
    expect(post[2].clientId).toBeTruthy();
    expect(server.payments).toHaveLength(1);
    expect(await AsyncStorage.getItem('@ezy_purchase_ledger_payments:u1')).toBeNull();      // nothing is kept only on the phone
    expect(allText(r)).toContain('Payment · Cash');
  });

  it('the same form submitted twice sends the same clientId, so the server keeps one payment', async () => {
    const a = await purchaseLedgerService.create({ supplier: 'Quarry Co', date: '2026-03-05', amount: 10, mode: 'Cash', clientId: 'same' });
    const b = await purchaseLedgerService.create({ supplier: 'Quarry Co', date: '2026-03-05', amount: 10, mode: 'Cash', clientId: 'same' });
    expect(a.id).toBe(b.id);
    expect(server.payments).toHaveLength(1);
  });

  it('a failed save shows the server message and keeps the form open', async () => {
    await stoneService.create(PURCHASE);
    const { r } = await render();
    await press(r, 'Quarry Co');
    await press(r, 'Record Payment');
    mockApi.post.mockRejectedValueOnce(Object.assign(new Error('Amount must be greater than 0.'), { status: 400 }));
    await act(async () => { r.root.findAll(n => n.type === 'TextInput' && n.props.keyboardType === 'decimal-pad')[0].props.onChangeText('5'); });
    await press(r, 'Save');
    expect(Alert.alert).toHaveBeenCalledWith('Could not save the payment', 'Amount must be greater than 0.');
    expect(server.payments).toHaveLength(0);
  });

  it('delete removes the payment on the server', async () => {
    await stoneService.create(PURCHASE);
    server.payments.push({ id: 'p9', supplier: 'Quarry Co', date: '2026-03-05', amount: 700, mode: 'Cash', reference: '', note: '', sheetId: '', clientId: 'c9' });
    const { r } = await render();
    await press(r, 'Quarry Co');
    const del = r.root.findAll(n => n.props.accessibilityLabel === 'Delete payment' && typeof n.props.onPress === 'function')[0];
    expect(del).toBeTruthy();
    await act(async () => { del.props.onPress(); });
    const [, , buttons] = Alert.alert.mock.calls.find(c => c[0] === 'Delete payment');
    await act(async () => { await buttons[1].onPress(); });
    expect(server.payments).toHaveLength(0);
  });

  it('a user who can only view cannot record or delete payments', async () => {
    setLivePermissions({ stone_calc: { view: true, create: false, delete: false } });
    await stoneService.create(PURCHASE);
    server.payments.push({ id: 'p9', supplier: 'Quarry Co', date: '2026-03-05', amount: 700, mode: 'Cash', reference: '', note: '', sheetId: '', clientId: 'c9' });
    const { r } = await render();
    await press(r, 'Quarry Co');
    expect(allText(r)).not.toContain('Record Payment');
    expect(r.root.findAll(n => n.props.accessibilityLabel === 'Delete payment')).toHaveLength(0);
  });

  it('shows a retryable error when the server cannot be reached', async () => {
    mockApi.get.mockRejectedValue(new Error('Cannot reach the server'));
    const { r } = await render();
    expect(allText(r)).toContain('Cannot reach the server');
    expect(allText(r)).toContain('Tap to retry.');
  });
});

describe('importing what is only on this phone', () => {
  const { importLocalData, pendingLocalData } = require('../src/utils/stoneImport');
  const Banner = require('../src/components/LocalDataImportBanner').default;
  const LOCAL_SHEETS = [
    { id: 'lp1', sheetType: 'purchase', party: 'Quarry Co', date: '2026-02-01', product: 'granite', rows: [{ length: '10', width: '10' }] },
    { id: 'ls1', sheetType: 'sales', sheetNo: 'SS-0003', party: 'Om', date: '2026-02-02', product: 'granite', rows: [{ length: '10', width: '10', srcSheetId: 'lp1', srcRow: 0 }] },
    { id: 'lold', party: 'Old style sheet', date: '2026-01-01', product: 'marble', rows: [{ length: '5', width: '5' }] },     // older calculator: no sheetType
  ];
  const LOCAL_PAYMENTS = [{ id: 'lpay1', supplier: 'Quarry Co', date: '2026-02-03', amount: 900, mode: 'Cash' }];
  const seed = async () => {
    await AsyncStorage.setItem('@ezy_stone_sheets', JSON.stringify(LOCAL_SHEETS));
    await AsyncStorage.setItem('@ezy_purchase_ledger_payments:u1', JSON.stringify(LOCAL_PAYMENTS));
  };

  it('finds the data that is still only on the phone', async () => {
    await seed();
    const p = await pendingLocalData('u1');
    expect([p.sheets, p.payments]).toEqual([3, 1]);
  });

  it('imports sheets (purchase first) and payments, keeps the phone copies, and is safe to repeat', async () => {
    await seed();
    const before = await AsyncStorage.getItem('@ezy_stone_sheets');
    const r = await importLocalData('u1');
    expect(r.sheets).toMatchObject({ created: 3, existing: 0 });
    expect(r.payments).toMatchObject({ created: 1, existing: 0 });
    const order = server.calls.find(c => c[1] === '/stone-sheets/import')[2].sheets.map(s => s.id);
    expect(order).toEqual(['lp1', 'lold', 'ls1']);                                   // sales sheet after its purchase sheet
    expect(server.sheets.map(s => s.clientId).sort()).toEqual(['lold', 'lp1', 'ls1']);
    expect(await AsyncStorage.getItem('@ezy_stone_sheets')).toBe(before);              // nothing deleted or changed
    expect(await AsyncStorage.getItem('@ezy_purchase_ledger_payments:u1')).toBe(JSON.stringify(LOCAL_PAYMENTS));
    const again = await pendingLocalData('u1');
    expect([again.sheets, again.payments]).toEqual([0, 0]);
    const second = await importLocalData('u1');                                         // nothing pending: no new requests, no duplicates
    expect(second.sheets.created + second.payments.created).toBe(0);
    expect(server.sheets).toHaveLength(3); expect(server.payments).toHaveLength(1);
  });

  it('if the server already has the same data (imported from another phone / the web), nothing is duplicated', async () => {
    await seed();
    await importLocalData('u1');
    await AsyncStorage.removeItem('@ezy_stone_import_done');                            // pretend this phone does not know
    const r = await importLocalData('u1');
    expect(r.sheets).toMatchObject({ created: 0, existing: 3 });
    expect(r.payments).toMatchObject({ created: 0, existing: 1 });
    expect(server.sheets).toHaveLength(3);
  });

  it('a failed import leaves everything on the phone and not marked as imported', async () => {
    await seed();
    mockApi.post.mockRejectedValueOnce(new Error('Cannot reach the server'));
    await expect(importLocalData('u1')).rejects.toThrow('Cannot reach the server');
    expect((await pendingLocalData('u1')).sheets).toBe(3);
    expect(await AsyncStorage.getItem('@ezy_stone_sheets')).toBe(JSON.stringify(LOCAL_SHEETS));
  });

  it('the banner offers the import, asks first, and then hides itself', async () => {
    await seed();
    let r;
    await act(async () => { r = mount(<Banner />); });
    await flush();
    expect(allText(r)).toContain('Saved only on this phone');
    expect(allText(r)).toContain('3 sheet(s), 1 payment(s)');
    await press(r, 'Import');
    const [, msg, buttons] = Alert.alert.mock.calls.find(c => String(c[0]).startsWith('Share with web'));
    expect(msg).toContain('Your copies on this phone are kept');
    await act(async () => { await buttons[1].onPress(); });
    expect(Alert.alert).toHaveBeenCalledWith('Import finished', expect.stringContaining('Sheets: 3 imported'));
    expect(allText(r)).not.toContain('Saved only on this phone');
  });

  it('the banner is not shown to a user who cannot save, or when there is nothing to import', async () => {
    await seed();
    setLivePermissions({ stone_calc: { view: true, create: false, delete: false } });
    let r;
    await act(async () => { r = mount(<Banner />); });
    await flush();
    expect(allText(r)).toBe('');
    clearLivePermissions(); await AsyncStorage.clear();
    await act(async () => { r = mount(<Banner />); });
    await flush();
    expect(allText(r)).toBe('');
  });
});

describe('the app and the web calculate the same numbers', () => {
  const mobile = require('../src/utils/purchaseCalc');
  const mobileStone = require('../src/utils/stoneCalc');
  const web = require('../../EzyEnquiryCrm-frontend/src/config/purchaseCalc');
  const webStone = require('../../EzyEnquiryCrm-frontend/src/config/stoneUnits');
  const cases = [
    PURCHASE,
    { ...PURCHASE, inputUnit: 'centimeter', outputUnit: 'meter', rows: [{ length: '200', width: '100', pieces: '3', purchaseRate: '1000.5' }], gstAmount: '', loadingCharge: '', quantityOption: false },
    { ...PURCHASE, inputUnit: 'feet', outputUnit: 'feet', rows: [{ length: '10.5', width: '3.25', pieces: '2', purchaseRate: '45.75' }, { length: '', width: '4' }], transportCharge: '12.5', insuranceCharge: '7.25' },
  ];
  it.each(cases.map((c, i) => [i, c]))('purchase sheet %i: area, amounts and final total are identical', (i, sheet) => {
    const m = mobile.calcPurchase(sheet); const w = web.calcPurchase(sheet);
    expect(m.finalTotal).toBe(w.finalTotal);
    expect(m.subTotal).toBe(w.subTotal);
    expect(m.totalArea).toBe(w.totalArea);
    expect(m.rows.map(r => [r.area, r.amount])).toEqual(w.rows.map(r => [r.area, r.amount]));
  });
  it('unit conversion and slab area are identical', () => {
    for (const [l, w2, a, b] of [[122, 38, 'inch', 'feet'], [200, 100, 'centimeter', 'meter'], [3.5, 2.25, 'meter', 'feet'], [1200, 600, 'millimeter', 'inch']]) {
      expect(mobileStone.rowArea(l, w2, a, b)).toBeCloseTo(webStone.rowArea(l, w2, a, b), 10);
    }
  });
});
