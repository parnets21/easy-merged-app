// src/services/invoiceService.js
// Invoice payment OTP verification (same endpoints the web Payment Management uses).
import api from './api';

const unwrap = (res) => res?.data ?? res;

export const invoiceService = {
  /** GET /invoices/pending-verification?status=all|pending|verified */
  pendingVerification: async (status = 'pending') => {
    const d = unwrap(await api.get('/invoices/pending-verification', { params: { status } })) || {};
    return {
      collections: Array.isArray(d.collections) ? d.collections : [],
      total: d.total || 0,
      pending: d.pending || 0,
      verified: d.verified || 0,
      total_amount: d.total_amount || 0,
    };
  },
  /** POST /invoices/:id/payment/:phId/send-otp  (also used for Resend) */
  sendVerificationOtp: async (invoiceId, paymentId) =>
    unwrap(await api.post(`/invoices/${invoiceId}/payment/${paymentId}/send-otp`, {})),
  /** POST /invoices/:id/payment/:phId/verify  { otp } */
  verifyPayment: async (invoiceId, paymentId, otp) =>
    unwrap(await api.post(`/invoices/${invoiceId}/payment/${paymentId}/verify`, { otp: String(otp) })),
};

/** Turn a backend/network error into a user-facing OTP message. */
export function otpErrorMessage(err) {
  const msg = String(err?.message || '');
  if (/expired|not found/i.test(msg)) return 'This OTP has expired. Tap Resend OTP to get a new one.';
  if (/invalid otp/i.test(msg)) return 'Incorrect OTP. Please check the code and try again.';
  if (/already verified/i.test(msg)) return 'This payment is already verified.';
  if (/send otp first/i.test(msg)) return 'No OTP has been sent yet. Tap Send OTP first.';
  return msg || 'Something went wrong. Please try again.';
}

export default invoiceService;
