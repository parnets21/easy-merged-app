jest.mock('../src/services/api', () => {
  const api = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
  return { __esModule: true, default: api, BASE_URL: 'http://x/api', setUnauthorizedHandler: jest.fn() };
});

import api from '../src/services/api';
import { authService } from '../src/services/authService';

describe('authService (mobile + OTP login, same endpoints as the web)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('sends the login OTP to the company-login endpoint', async () => {
    api.post.mockResolvedValue({ data: { demo_otp: '123456' } });
    await authService.sendLoginOtp('9876543210');
    expect(api.post).toHaveBeenCalledWith('/auth/company-login/send-otp', { mobile: '9876543210' });
  });

  it('verifies the OTP against the company-login endpoint', async () => {
    api.post.mockResolvedValue({ data: { token: 't', user: {} } });
    await authService.verifyLoginOtp('9876543210', '123456');
    expect(api.post).toHaveBeenCalledWith('/auth/company-login/verify-otp', { mobile: '9876543210', otp: '123456' });
  });

  it('loads the session user from /auth/me and logs out via /auth/logout', async () => {
    api.get.mockResolvedValue({ data: {} });
    api.post.mockResolvedValue({});
    await authService.getMe();
    await authService.logout();
    expect(api.get).toHaveBeenCalledWith('/auth/me');
    expect(api.post).toHaveBeenCalledWith('/auth/logout', {});
  });

  it('logout tells the server which device signed out so only that device stops receiving pushes', async () => {
    api.post.mockResolvedValue({});
    await authService.logout('device-token-1');
    expect(api.post).toHaveBeenCalledWith('/auth/logout', { token: 'device-token-1' });
  });
  it('has no wholesaler / retailer / role-detection calls left', () => {
    const keys = Object.keys(authService);
    ['checkMobile', 'sendOTP', 'verifyOTP', 'getApprovalStatus', 'uploadDocs'].forEach(k => expect(keys).not.toContain(k));
  });
});
