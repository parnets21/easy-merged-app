/**
 * Feature 1 - invoice payment OTP verification.
 * Real component / screen code is rendered; only the HTTP client, auth and native modules are mocked.
 * The payloads are checked against invoiceController (sendVerificationOtp / verifyPayment /
 * listPendingVerification).
 */
import React from 'react';
import { Alert } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: View, SafeAreaProvider: View };
});
let mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C', name: 'Owner' };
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
  if (!n) throw new Error(`"${label}" is not pressable`);
  return act(async () => { await n.props.onPress(); });
}
const typeOtp = (root, value) => act(async () => {
  root.root.findByProps({ accessibilityLabel: 'OTP' }).props.onChangeText(value);
});
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => {}) });

const ENTRY = { invoice_id: 'inv1', payment_id: 'ph1', amount: 5000, invoice_no: 'INV-0007', received_by_name: 'Ravi', verification_status: 'Pending' };

beforeEach(() => {
  jest.clearAllMocks();
  clearLivePermissions();
  mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C', name: 'Owner' };
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockApi.post.mockResolvedValue({ data: {} });
});

describe('invoiceService', () => {
  const { invoiceService, otpErrorMessage } = require('../src/services/invoiceService');

  it('lists pending payments from GET /invoices/pending-verification', async () => {
    mockApi.get.mockResolvedValue({ data: { collections: [{ payment_id: 'a' }], total: 1, pending: 1, verified: 0, total_amount: 10 } });
    const r = await invoiceService.pendingVerification('pending');
    expect(mockApi.get).toHaveBeenCalledWith('/invoices/pending-verification', { params: { status: 'pending' } });
    expect(r.collections).toHaveLength(1);
    expect(r.pending).toBe(1);
  });
  it('send-otp and verify use the controller routes and body', async () => {
    await invoiceService.sendVerificationOtp('inv1', 'ph1');
    expect(mockApi.post).toHaveBeenCalledWith('/invoices/inv1/payment/ph1/send-otp', {});
    await invoiceService.verifyPayment('inv1', 'ph1', 123456);
    expect(mockApi.post).toHaveBeenCalledWith('/invoices/inv1/payment/ph1/verify', { otp: '123456' });
  });
  it('maps backend OTP errors to clear messages', () => {
    expect(otpErrorMessage(new Error('OTP expired or not found'))).toMatch(/expired/i);
    expect(otpErrorMessage(new Error('Invalid OTP'))).toMatch(/incorrect/i);
    expect(otpErrorMessage(new Error('Already verified.'))).toMatch(/already verified/i);
    expect(otpErrorMessage(new Error('Send OTP first.'))).toMatch(/send otp first/i);
    expect(otpErrorMessage(new Error('Cannot reach the server'))).toBe('Cannot reach the server');
  });
});

describe('PaymentOtpModal', () => {
  const PaymentOtpModal = require('../src/components/PaymentOtpModal').default;
  const render = async (entry = ENTRY, props = {}) => {
    const onVerified = jest.fn(); const onClose = jest.fn(); const onChanged = jest.fn();
    let r;
    await act(async () => { r = mount(<PaymentOtpModal visible entry={entry} onVerified={onVerified} onClose={onClose} onChanged={onChanged} {...props} />); });
    return { r, onVerified, onClose, onChanged };
  };

  it('starts at "Send OTP" and does not verify anything before an OTP is entered', async () => {
    const { r, onVerified } = await render();
    expect(allText(r)).toContain('Send OTP');
    expect(mockApi.post).not.toHaveBeenCalled();
    expect(onVerified).not.toHaveBeenCalled();
  });

  it('Send OTP calls the send-otp API and then shows the OTP input', async () => {
    mockApi.post.mockResolvedValueOnce({ data: { sent: true, mobile: '', staff: 'Ravi' } });
    const { r, onChanged } = await render();
    await press(r, 'Send OTP');
    expect(mockApi.post).toHaveBeenCalledWith('/invoices/inv1/payment/ph1/send-otp', {});
    expect(onChanged).toHaveBeenCalled();
    expect(allText(r)).toContain('Enter OTP');
    expect(allText(r)).toContain('Ask them to read it from their app');
  });

  it('verifies the 6-digit OTP and reports success only after the API succeeds', async () => {
    mockApi.post.mockResolvedValueOnce({ data: { verified: true, payment_amount: 5000, verified_by: 'Owner' } });
    const { r, onVerified } = await render({ ...ENTRY, verification_status: 'OTP Sent' });
    await typeOtp(r, '12a3456');   // non-digits are dropped, max 6
    await press(r, 'Verify');
    expect(mockApi.post).toHaveBeenCalledWith('/invoices/inv1/payment/ph1/verify', { otp: '123456' });
    expect(onVerified).toHaveBeenCalledWith(expect.objectContaining({ verified: true, payment_amount: 5000 }));
  });

  it('keeps the payment unverified and shows a message for an incorrect OTP', async () => {
    mockApi.post.mockRejectedValueOnce(Object.assign(new Error('Invalid OTP'), { status: 400 }));
    const { r, onVerified } = await render({ ...ENTRY, verification_status: 'OTP Sent' });
    await typeOtp(r, '000000');
    await press(r, 'Verify');
    expect(onVerified).not.toHaveBeenCalled();
    expect(allText(r)).toMatch(/Incorrect OTP/);
  });

  it('shows an expiry message and lets the user resend', async () => {
    mockApi.post.mockRejectedValueOnce(Object.assign(new Error('OTP expired or not found'), { status: 400 }));
    const { r, onVerified } = await render({ ...ENTRY, verification_status: 'OTP Sent' });
    await typeOtp(r, '654321');
    await press(r, 'Verify');
    expect(onVerified).not.toHaveBeenCalled();
    expect(allText(r)).toMatch(/expired/i);
    mockApi.post.mockResolvedValueOnce({ data: { sent: true, staff: 'Ravi' } });
    await press(r, 'Resend OTP');
    expect(mockApi.post).toHaveBeenLastCalledWith('/invoices/inv1/payment/ph1/send-otp', {});
    expect(allText(r)).toContain('New OTP issued');
  });

  it('does not call the API for an incomplete OTP', async () => {
    const { r } = await render({ ...ENTRY, verification_status: 'OTP Sent' });
    await typeOtp(r, '123');
    const verifyBtn = r.root.findAll(n => n.type === 'Text' && textOf(n) === 'Verify')[0];
    let n = verifyBtn; while (n && typeof n.props.onPress !== 'function') n = n.parent;
    expect(n.props.disabled).toBe(true);
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('shows API / network errors when sending the OTP fails', async () => {
    mockApi.post.mockRejectedValueOnce(new Error('Cannot reach the server. Check your internet connection.'));
    const { r } = await render();
    await press(r, 'Send OTP');
    expect(allText(r)).toContain('Cannot reach the server');
    expect(allText(r)).toContain('Send OTP');   // still on the first step
  });
});

describe('PaymentVerificationScreen', () => {
  const Screen = require('../src/screens/payment/PaymentVerificationScreen').default;
  const COLLECTIONS = [
    { invoice_id: 'inv1', payment_id: 'ph1', invoice_no: 'INV-0007', customer_name: 'Shree Tiles', amount: 5000, payment_seq: 1, payment_count: 2, payment_mode: 'Cash', received_by_name: 'Ravi', balance_after: 2000, verification_status: 'Pending', payment_date: '2026-01-05' },
    { invoice_id: 'inv2', payment_id: 'ph2', invoice_no: 'INV-0008', customer_name: 'Om Traders', amount: 900, payment_seq: 1, payment_count: 1, payment_mode: 'UPI', received_by_name: 'Sita', balance_after: 0, verification_status: 'OTP Sent', payment_date: '2026-01-06' },
  ];
  const render = async () => {
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} />); });
    await flush();
    return r;
  };
  beforeEach(() => {
    mockApi.get.mockResolvedValue({ data: { collections: COLLECTIONS, total: 2, pending: 2, verified: 0, total_amount: 5900 } });
  });

  it('lists the payments waiting for verification', async () => {
    const r = await render();
    expect(mockApi.get).toHaveBeenCalledWith('/invoices/pending-verification', { params: { status: 'pending' } });
    const t = allText(r);
    expect(t).toContain('Shree Tiles');
    expect(t).toContain('INV-0008');
    expect(t).toContain('Verify with OTP');
    expect(t).toContain('Enter OTP');
  });

  it('switching to Verified reloads with status=verified', async () => {
    const r = await render();
    await press(r, 'Verified');
    expect(mockApi.get).toHaveBeenLastCalledWith('/invoices/pending-verification', { params: { status: 'verified' } });
  });

  it('shows an error with a retry when the list cannot be loaded', async () => {
    mockApi.get.mockRejectedValueOnce(new Error('Server error'));
    const r = await render();
    expect(allText(r)).toContain('Server error');
  });

  it('hides the verify buttons from a role without payments.collect', async () => {
    setLivePermissions({ payments: { view: true, collect: false, pay: false, export: false } });
    const r = await render();
    const t = allText(r);
    expect(t).toContain('Shree Tiles');
    expect(t).not.toContain('Verify with OTP');
    expect(t).not.toContain('Enter OTP');
  });

  it('full flow: send OTP, verify, then the list is reloaded', async () => {
    const r = await render();
    await press(r, 'Verify with OTP');
    mockApi.post.mockResolvedValueOnce({ data: { sent: true, staff: 'Ravi' } });
    await press(r, 'Send OTP');
    mockApi.post.mockResolvedValueOnce({ data: { verified: true, payment_amount: 5000, received_by: 'Ravi' } });
    await typeOtp(r, '482913');
    const before = mockApi.get.mock.calls.length;
    await press(r, 'Verify');
    await flush();
    expect(mockApi.post).toHaveBeenLastCalledWith('/invoices/inv1/payment/ph1/verify', { otp: '482913' });
    expect(Alert.alert).toHaveBeenCalledWith('Payment verified', expect.stringContaining('verified'));
    expect(mockApi.get.mock.calls.length).toBeGreaterThan(before);
  });
});

describe('InvoiceDocumentScreen payment status', () => {
  const Screen = require('../src/screens/invoice/InvoiceDocumentScreen').default;
  const INVOICE = {
    _id: 'inv1', invoice_no: 'INV-0007', customer_name: 'Shree Tiles', grand_total: 7000, paid_amount: 5000, balance_due: 2000, payment_status: 'Partially Paid', status: 'partially_paid',
    items: [], payment_history: [
      { _id: 'ph1', amount: 3000, payment_mode: 'Cash', payment_date: '2026-01-05', received_by_name: 'Ravi', verification_status: 'Verified' },
      { _id: 'ph2', amount: 2000, payment_mode: 'UPI', payment_date: '2026-01-06', received_by_name: 'Ravi', verification_status: 'Pending' },
    ],
  };
  beforeEach(() => {
    mockApi.get.mockImplementation((path) => (path === '/invoices/inv1' ? Promise.resolve({ data: INVOICE }) : Promise.reject(new Error('no tax invoice'))));
  });
  const render = async () => {
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} route={{ params: { invoiceId: 'inv1' } }} />); });
    await flush();
    return r;
  };

  it('shows each payment as Verified or awaiting verification, with a verify action only on unverified ones', async () => {
    const r = await render();
    const t = allText(r);
    expect(t).toContain('Verified');
    expect(t).toContain('Pending · awaiting verification');
    expect(t.match(/Verify with OTP/g)).toHaveLength(1);
  });

  it('opens the OTP dialog for the unverified payment', async () => {
    const r = await render();
    await press(r, 'Verify with OTP');
    expect(allText(r)).toContain('Verify payment');
    expect(allText(r)).toContain('Send OTP');
    mockApi.post.mockResolvedValueOnce({ data: { sent: true, staff: 'Ravi' } });
    await press(r, 'Send OTP');
    expect(mockApi.post).toHaveBeenCalledWith('/invoices/inv1/payment/ph2/send-otp', {});
  });

  it('a user without payments.collect cannot start verification', async () => {
    setLivePermissions({ payments: { view: true, collect: false }, invoices: { view: true, payment: true, edit: true } });
    const r = await render();
    expect(allText(r)).not.toContain('Verify with OTP');
  });
});
