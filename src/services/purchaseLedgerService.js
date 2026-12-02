// src/services/purchaseLedgerService.js
//
// Purchase Ledger payments, stored on the server and shared with the web (same API:
// /purchase-ledger/payments). The ledger's purchases are the saved Purchase Sheets (stoneService).
import api from './api';

const unwrap = (res) => res?.data ?? res;

export const purchaseLedgerService = {
  async list(supplier) {
    const d = unwrap(await api.get('/purchase-ledger/payments', supplier ? { params: { supplier } } : undefined)) || {};
    return d.payments || [];
  },
  /**
   * Record a payment. `clientId` must be generated once per payment form: if the request is
   * repeated (double tap, retry after a time-out) the server returns the same payment instead of a second one.
   */
  async create({ supplier, date, amount, mode, reference, note, sheetId, clientId }) {
    return unwrap(await api.post('/purchase-ledger/payments', { supplier, date, amount, mode, reference, note, sheetId, clientId }));
  },
  async update(id, data) { return unwrap(await api.put(`/purchase-ledger/payments/${id}`, data)); },
  async remove(id) { await api.delete(`/purchase-ledger/payments/${id}`); return true; },
  /** Import payments that only exist on this phone (idempotent on the server). */
  async importLocal(payments) {
    const out = { created: 0, existing: 0, failed: [] };
    for (let i = 0; i < payments.length; i += 500) {
      const part = unwrap(await api.post('/purchase-ledger/payments/import', { payments: payments.slice(i, i + 500) }));
      out.created += part.created || 0; out.existing += part.existing || 0; out.failed.push(...(part.failed || []));
    }
    return out;
  },
};

export default purchaseLedgerService;
