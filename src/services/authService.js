/**
 * src/services/authService.js
 *
 * Auth API calls. Same endpoints and flow as the web application:
 *   Login        POST /auth/company-login/send-otp  → POST /auth/company-login/verify-otp
 *   Sign-up      POST /auth/register-company → /auth/register-company/send-otp → /complete
 *   Session      GET  /auth/me   ·   POST /auth/logout
 * Base URL is defined once in api.js — do not redefine here.
 */
import api, { BASE_URL } from './api';
import { getToken } from '../utils/storage';

export const authService = {
  /** Login step 1 — returns { sent, demo_otp, company_name } (SMS is not integrated yet). */
  sendLoginOtp: (mobile) =>
    api.post('/auth/company-login/send-otp', { mobile }),

  /** Login step 2 — returns { token, user }. */
  verifyLoginOtp: (mobile, otp) =>
    api.post('/auth/company-login/verify-otp', { mobile, otp }),

  /** Public plan list shown on the sign-up screen. */
  plans: () => api.get('/auth/plans'),

  /**
   * Self-registration step 1 (multipart): company details + KYC documents.
   * `fields` is a plain object; `docs` is { pan, address, gst?, biz? } of
   * { uri, name, type } picked files.
   */
  registerCompany: async (fields, docs = {}) => {
    const token = await getToken().catch(() => null);
    const formData = new FormData();
    Object.entries(fields).forEach(([k, v]) => formData.append(k, v ?? ''));
    Object.entries(docs).forEach(([k, f]) => {
      if (f) formData.append(k, { uri: f.uri, name: f.name || `${k}.pdf`, type: f.type || 'application/pdf' });
    });
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    let res;
    try {
      res = await fetch(`${BASE_URL}/auth/register-company`, { method: 'POST', headers, body: formData });
    } catch (e) {
      throw new Error(`Could not reach the server. ${e.message}`);
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json?.message || `Registration failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return json;
  },

  /** Self-registration step 2 — sends the activation OTP. Returns { demo_otp }. */
  registrationSendOtp: (companyId) =>
    api.post('/auth/register-company/send-otp', { companyId }),

  /** Self-registration step 3 — verifies the OTP and activates the company. */
  registrationComplete: (companyId, otp, paymentDone = false) =>
    api.post('/auth/register-company/complete', { companyId, otp, payment_done: paymentDone }),

  /** Logged-in user profile (+ company_name / company_status / subscription_plan). */
  getMe: () => api.get('/auth/me'),

  /** Logout (server side is best-effort). */
  logout: (fcmToken) => api.post('/auth/logout', fcmToken ? { token: fcmToken } : {}),

  /** Update name / email / mobile (same endpoint as the web Profile page). */
  updateProfile: (data) => api.put('/profile', data),
};
