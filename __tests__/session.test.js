/**
 * Login / session tests: session restore from /auth/me, OTP login, logout,
 * and the 401 (expired token) path that sends the user back to login.
 */
import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';

const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((k) => Promise.resolve(Object.prototype.hasOwnProperty.call(mockStore, k) ? mockStore[k] : null)),
  setItem: jest.fn((k, v) => { mockStore[k] = v; return Promise.resolve(); }),
  removeItem: jest.fn((k) => { delete mockStore[k]; return Promise.resolve(); }),
  multiGet: jest.fn((keys) => Promise.resolve(keys.map(k => [k, Object.prototype.hasOwnProperty.call(mockStore, k) ? mockStore[k] : null]))),
  multiSet: jest.fn((pairs) => { pairs.forEach(([k, v]) => { mockStore[k] = v; }); return Promise.resolve(); }),
  multiRemove: jest.fn((keys) => { keys.forEach(k => { delete mockStore[k]; }); return Promise.resolve(); }),
}));
jest.mock('@react-native-firebase/messaging', () => ({
  getMessaging: jest.fn(() => ({})), getToken: jest.fn(() => Promise.resolve('fcm-token')), onTokenRefresh: jest.fn(() => () => {}),
}));
const mockAuth = { getMe: jest.fn(), logout: jest.fn(() => Promise.resolve({})) };
jest.mock('../src/services/authService', () => ({ authService: mockAuth }));
jest.mock('../src/services/permissionService', () => ({ permissionService: { me: jest.fn(() => Promise.resolve({ permissions: { products: { view: true } }, subscription: null })) } }));
jest.mock('../src/services/notificationService', () => ({ notificationService: { saveFCMToken: jest.fn(() => Promise.resolve()) } }));

const { AuthProvider, AuthContext } = require('../src/context/AuthContext');
const { setToken, getToken, migrateLegacyStorage } = require('../src/utils/storage');

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
let ctx;
function Probe() {
  ctx = React.useContext(AuthContext);
  return null;
}
const mounted = [];
afterEach(async () => { await act(async () => { while (mounted.length) mounted.pop().unmount(); }); });
const mountProvider = async () => {
  let r;
  await act(async () => { r = ReactTestRenderer.create(<AuthProvider><Probe /></AuthProvider>); });
  mounted.push(r);
  await flush();
  return r;
};

beforeEach(() => {
  Object.keys(mockStore).forEach(k => delete mockStore[k]);
  jest.clearAllMocks();
  mockAuth.logout.mockResolvedValue({});
});

describe('session', () => {
  it('shows login when there is no saved token', async () => {
    await mountProvider();
    expect(ctx.isLoading).toBe(false);
    expect(ctx.token).toBeNull();
    expect(mockAuth.getMe).not.toHaveBeenCalled();
  });

  it('restores the session from /auth/me when a token is saved', async () => {
    mockStore['@ezy_jwt'] = 'saved-token';
    mockAuth.getMe.mockResolvedValue({ data: { _id: 'u1', name: 'Owner', company_id: 'C1', role: 'Company Owner' } });
    await mountProvider();
    expect(mockAuth.getMe).toHaveBeenCalled();
    expect(ctx.token).toBe('saved-token');
    expect(ctx.user).toMatchObject({ _id: 'u1', company_id: 'C1' });
  });

  it('drops an invalid / expired saved token and falls back to login', async () => {
    mockStore['@ezy_jwt'] = 'old';
    mockAuth.getMe.mockRejectedValue(new Error('Invalid or expired token.'));
    await mountProvider();
    expect(ctx.token).toBeNull();
    expect(await getToken()).toBeNull();
  });

  it('OTP login stores the token and user; logout clears them', async () => {
    await mountProvider();
    await act(async () => { await ctx.login('new-token', { _id: 'u2', name: 'Owner', company_id: 'C2' }); });
    expect(ctx.token).toBe('new-token');
    expect(await getToken()).toBe('new-token');
    await act(async () => { await ctx.logout(); });
    expect(mockAuth.logout).toHaveBeenCalled();
    expect(ctx.token).toBeNull();
    expect(ctx.user).toBeNull();
    expect(await getToken()).toBeNull();
  });

  it('copies data saved by earlier builds to the new storage keys once', async () => {
    mockStore['@wholesaler_jwt'] = 'legacy-jwt';
    mockStore['@wholesaler_stone_sheets'] = '[{"id":"s1"}]';
    await migrateLegacyStorage();
    expect(mockStore['@ezy_jwt']).toBe('legacy-jwt');
    expect(mockStore['@ezy_stone_sheets']).toBe('[{"id":"s1"}]');
    expect(mockStore['@wholesaler_jwt']).toBeUndefined();
  });
});

describe('expired token (401)', () => {
  it('clears the session and returns to login', async () => {
    mockStore['@ezy_jwt'] = 'will-expire';
    mockAuth.getMe.mockResolvedValue({ data: { _id: 'u1', company_id: 'C1' } });
    await mountProvider();
    expect(ctx.token).toBe('will-expire');

    // Use the real HTTP client: a 401 on a normal API call must trigger the handler.
    jest.isolateModules(() => {});
    const realApi = jest.requireActual('../src/services/api').default;
    global.fetch = jest.fn(() => Promise.resolve({
      status: 401, ok: false, headers: { get: () => 'application/json' }, json: () => Promise.resolve({ message: 'Invalid or expired token.' }),
    }));
    await act(async () => { await realApi.get('/employees').catch(() => {}); });
    expect(ctx.token).toBeNull();
    expect(ctx.user).toBeNull();
  });

  it('a wrong OTP (auth endpoint) does not wipe the session', async () => {
    await setToken('keep-me');
    const realApi = jest.requireActual('../src/services/api').default;
    global.fetch = jest.fn(() => Promise.resolve({
      status: 401, ok: false, headers: { get: () => 'application/json' }, json: () => Promise.resolve({ message: 'Invalid OTP' }),
    }));
    await realApi.post('/auth/company-login/verify-otp', { mobile: '9999999999', otp: '1' }).catch(() => {});
    expect(await getToken()).toBe('keep-me');
  });
});
