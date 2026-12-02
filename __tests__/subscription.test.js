/**
 * Feature 4 - subscription plan change with payment.
 * Endpoints/payloads follow subscriptionController (GET /plans, GET /current, GET /, POST / { plan, payment_done }).
 */
import React from 'react';
import { Alert } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';

let mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C' };
const mockRefreshUser = jest.fn(() => Promise.resolve({}));
jest.mock('../src/hooks/useAuth', () => () => ({ user: mockUser, refreshUser: mockRefreshUser }));
const mockApi = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
jest.mock('../src/services/api', () => ({ __esModule: true, default: mockApi, BASE_URL: 'https://x.test/api' }));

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
const pressable = (root, label) => {
  let n = root.root.findAll(x => x.type === 'Text' && textOf(x) === label)[0];
  while (n && typeof n.props.onPress !== 'function') n = n.parent;
  return n;
};

const PLANS = [
  { key: 'Free', name: 'Free', price: 0, duration_days: 0, description: 'Get started', sort_order: 0, facilities: ['Basic dashboard'], enabled_modules: ['dashboard', 'products'], features: [], limits: { users: 1, products: 25, customers: 50, enquiries: 20 } },
  { key: 'Silver', name: 'Silver', price: 999, duration_days: 30, description: '', sort_order: 1, facilities: ['Invoices & sales'], enabled_modules: ['dashboard', 'products', 'invoices'], features: ['export'], limits: { users: 3, products: 200, customers: 500, enquiries: 0 } },
  { key: 'Gold', name: 'Gold', price: 1999, duration_days: 30, description: '', sort_order: 2, facilities: ['Purchases & HR'], enabled_modules: ['dashboard', 'products', 'invoices', 'purchases'], features: ['export', 'bulk_import'], limits: { users: 10, products: 0, customers: 0, enquiries: 0 } },
  { key: 'Platinum', name: 'Platinum', price: 3999, duration_days: 30, description: '', sort_order: 3, facilities: ['Everything'], enabled_modules: ['*'], features: [], limits: { users: 0, products: 0, customers: 0, enquiries: 0 } },
];
const current = (planKey, over = {}) => {
  const p = PLANS.find(x => x.key === planKey);
  return {
    plan: planKey, company_name: 'Ezy Tiles', subscription: null,
    entitlements: { plan_key: planKey, plan_name: p.name, is_expired: false, expires_at: planKey === 'Free' ? null : '2026-06-30T00:00:00.000Z', payment_status: planKey === 'Free' ? 'Free' : 'Test Paid (Simulated)', limits: p.limits, ...over },
    usage: { users: 1, products: 12, customers: 30, enquiries: 5 },
  };
};
let serverPlan;
const wireApi = ({ failPost, postChangesPlan = true } = {}) => {
  mockApi.get.mockImplementation((path) => {
    if (path === '/subscriptions/plans') return Promise.resolve({ data: { plans: [...PLANS].reverse() } });   // unsorted on purpose
    if (path === '/subscriptions/current') return Promise.resolve({ data: current(serverPlan) });
    if (path === '/subscriptions') return Promise.resolve({ data: [{ _id: 'h1', plan: 'Silver', plan_name: 'Silver', price: 999, payment_status: 'Test Paid (Simulated)', starts_at: '2026-05-01', expires_at: '2026-05-31', status: 'Superseded' }] });
    return Promise.reject(new Error(`unexpected GET ${path}`));
  });
  mockApi.post.mockImplementation((path, body) => {
    if (failPost) return Promise.reject(failPost);
    if (postChangesPlan) serverPlan = body.plan;
    return Promise.resolve({ data: { plan: body.plan, change_type: 'upgrade' } });
  });
};
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn() });

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { _id: 'u1', role: 'Company Owner', company_id: 'C' };
  serverPlan = 'Free';
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('subscriptionService', () => {
  const { subscriptionService } = require('../src/services/subscriptionService');
  it('reads plans (sorted) and current subscription from the backend', async () => {
    wireApi();
    const plans = await subscriptionService.plans();
    expect(plans.map(p => p.key)).toEqual(['Free', 'Silver', 'Gold', 'Platinum']);
    await subscriptionService.current();
    expect(mockApi.get).toHaveBeenCalledWith('/subscriptions/plans');
    expect(mockApi.get).toHaveBeenCalledWith('/subscriptions/current');
  });
  it('POST /subscriptions sends { plan, payment_done } - payment_done is only true when explicitly confirmed', async () => {
    wireApi();
    await subscriptionService.changePlan({ plan: 'Gold', paymentDone: true });
    expect(mockApi.post).toHaveBeenLastCalledWith('/subscriptions', { plan: 'Gold', payment_done: true });
    await subscriptionService.changePlan({ plan: 'Free', paymentDone: false });
    expect(mockApi.post).toHaveBeenLastCalledWith('/subscriptions', { plan: 'Free', payment_done: false });
    await subscriptionService.changePlan({ plan: 'Gold' });
    expect(mockApi.post).toHaveBeenLastCalledWith('/subscriptions', { plan: 'Gold', payment_done: false });
  });
});

describe('plan helpers', () => {
  const H = require('../src/utils/subscriptionPlans');
  it('classifies the action for each plan', () => {
    const cur = PLANS[1];
    expect(H.planAction(PLANS[1], 'Silver', cur)).toBe('current');
    expect(H.planAction(PLANS[1], 'Silver', cur, true)).toBe('renew');
    expect(H.planAction(PLANS[2], 'Silver', cur)).toBe('upgrade');
    expect(H.planAction(PLANS[0], 'Silver', cur)).toBe('downgrade');
  });
  it('formats limits, prices and the owner rule', () => {
    expect(H.limitText(0)).toBe('Unlimited');
    expect(H.limitText(1500)).toBe('1,500');
    expect(H.isPaidPlan(PLANS[0])).toBe(false);
    expect(H.isPaidPlan(PLANS[3])).toBe(true);
    expect(H.durationText(PLANS[1])).toBe('per month');
    expect(H.canChangePlan({ role: 'Company Owner' })).toBe(true);
    expect(H.canChangePlan({ role: 'Manager' })).toBe(false);
  });
});

describe('SubscriptionPlanScreen', () => {
  const Screen = require('../src/screens/settings/SubscriptionPlanScreen').default;
  const render = async () => {
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} />); });
    await flush();
    return r;
  };

  it('shows the four backend plans with price, facilities, limits and the current plan with usage', async () => {
    wireApi();
    const r = await render();
    const t = allText(r);
    for (const needle of ['Free', 'Silver', 'Gold', 'Platinum', '₹999.00', '₹1,999.00', '₹3,999.00', 'Invoices & sales', 'Purchases & HR', 'Users: 3', 'Products: Unlimited', 'Current Plan', 'Ezy Tiles', '12 / 25']) {
      expect(t).toContain(needle);
    }
    expect(t).toContain('Payment: Free');
    expect(t.indexOf('Free')).toBeLessThan(t.indexOf('Platinum'));
  });

  it('selecting a paid plan does NOT activate it: it opens the payment details and sends nothing', async () => {
    wireApi();
    const r = await render();
    await press(r, 'Upgrade · Gold');
    const t = allText(r);
    expect(t).toContain('Upgrade to Gold Plan');
    expect(t).toContain('₹1,999.00');
    expect(t).toContain('Payment Done');
    expect(t).toContain('Test mode');
    expect(mockApi.post).not.toHaveBeenCalled();
    expect(serverPlan).toBe('Free');
  });

  it('Cancel on the payment step leaves the plan unchanged and says so', async () => {
    wireApi();
    const r = await render();
    await press(r, 'Upgrade · Gold');
    await press(r, 'Cancel');
    expect(mockApi.post).not.toHaveBeenCalled();
    expect(allText(r)).toContain('Payment cancelled. Your plan is still Free.');
  });

  it('Payment Done posts payment_done=true, re-reads the subscription and refreshes the user (permissions)', async () => {
    wireApi();
    const r = await render();
    await press(r, 'Upgrade · Gold');
    await press(r, 'Payment Done');
    expect(mockApi.post).toHaveBeenCalledWith('/subscriptions', { plan: 'Gold', payment_done: true });
    expect(mockApi.get.mock.calls.filter(c => c[0] === '/subscriptions/current').length).toBeGreaterThanOrEqual(2);
    expect(mockRefreshUser).toHaveBeenCalled();
    const t = allText(r);
    expect(t).toContain('Your plan is now Gold');
    expect(t).toContain('Payment: Test Paid (Simulated)');
    expect(t).not.toContain('Payment Done');   // dialog closed
  });

  it('a failed payment keeps the old plan, shows the reason and offers Retry', async () => {
    wireApi({ failPost: Object.assign(new Error('Complete the payment step (Payment Done) before activating a paid plan.'), { status: 400 }) });
    const r = await render();
    await press(r, 'Upgrade · Silver');
    await press(r, 'Payment Done');
    const t = allText(r);
    expect(t).toContain('Payment failed: Complete the payment step');
    expect(t).toContain('Retry');
    expect(mockRefreshUser).not.toHaveBeenCalled();
    expect(serverPlan).toBe('Free');
    // retry succeeds
    wireApi();
    await press(r, 'Retry');
    expect(allText(r)).toContain('Your plan is now Silver');
  });

  it('does not report success when the server did not actually change the plan', async () => {
    wireApi({ postChangesPlan: false });
    const r = await render();
    await press(r, 'Upgrade · Gold');
    await press(r, 'Payment Done');
    const t = allText(r);
    expect(t).toContain('the plan did not change');
    expect(t).not.toContain('Your plan is now Gold');
    expect(mockRefreshUser).not.toHaveBeenCalled();
  });

  it('downgrade to Free needs no payment and sends payment_done=false', async () => {
    serverPlan = 'Gold';
    wireApi();
    const r = await render();
    await press(r, 'Downgrade · Free');
    const t = allText(r);
    expect(t).toContain('Your data is kept');
    expect(t).toContain('The Free plan needs no payment');
    await press(r, 'Confirm');
    expect(mockApi.post).toHaveBeenCalledWith('/subscriptions', { plan: 'Free', payment_done: false });
    expect(allText(r)).toContain('Your plan is now Free');
  });

  it('only the Company Owner can change the plan', async () => {
    mockUser = { _id: 'u2', role: 'Manager', company_id: 'C' };
    wireApi();
    const r = await render();
    expect(allText(r)).toContain('Only the Company Owner can change the subscription plan.');
    const btn = pressable(r, 'Upgrade · Gold');
    expect(btn.props.disabled).toBe(true);
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('shows an expired plan as renewable', async () => {
    serverPlan = 'Silver';
    wireApi();
    mockApi.get.mockImplementation((path) => {
      if (path === '/subscriptions/plans') return Promise.resolve({ data: { plans: PLANS } });
      return Promise.resolve({ data: current('Silver', { is_expired: true }) });
    });
    const r = await render();
    const t = allText(r);
    expect(t).toContain('Current Plan · Expired');
    expect(t).toContain('Renew Plan · Silver');
  });

  it('billing history lists past subscriptions with their payment status', async () => {
    wireApi();
    const r = await render();
    await press(r, 'Billing History');
    expect(mockApi.get).toHaveBeenCalledWith('/subscriptions');
    const t = allText(r);
    expect(t).toContain('Payment: Test Paid (Simulated)');
    expect(t).toContain('Superseded');
  });

  it('shows an error and Retry when the plans cannot be loaded', async () => {
    mockApi.get.mockRejectedValue(new Error('Cannot reach the server'));
    const r = await render();
    expect(allText(r)).toContain('Cannot reach the server');
    expect(allText(r)).toContain('Retry');
  });
});
