// src/services/webProductService.js
//
// The company product API the WEB app uses (/api/products). The existing
// catalogProductService (create / edit / taxonomy) uses the same routes; this
// service adds the web-only capabilities: full product list, recycle bin,
// restore, transaction check, partner (granted) products.
//
// Every call is a thin wrapper over an EXISTING backend route.
import api from './api';

const unwrap = (res) => res?.data ?? res;

export const webProductService = {
  /** GET /products  -> { products, pagination }. Web loads limit 1000. */
  list: async (params = {}) => {
    const d = unwrap(await api.get('/products', { params: { limit: 1000, ...params } })) || {};
    return Array.isArray(d) ? d : (d.products || []);
  },

  /** GET /products/for-select?include_shared=true -> platform products granted to this company. */
  listGranted: async () => {
    const d = unwrap(await api.get('/products/for-select', { params: { include_shared: 'true', limit: 1000 } })) || {};
    return d.products || [];
  },

  /** GET /products/:id (includes per-warehouse stock). */
  get: async (id) => unwrap(await api.get(`/products/${id}`)),

  /** PUT /products/:id  (partial JSON; backend only touches submitted fields). */
  update: async (id, changes) => unwrap(await api.put(`/products/${id}`, changes)),

  /** DELETE /products/:id  (soft delete -> Recycle Bin). */
  remove: (id) => api.delete(`/products/${id}`),

  /** GET /products/:id/check-transactions -> { hasTransactions }. Unknown => true (web default). */
  hasTransactions: async (id) => {
    try {
      const d = unwrap(await api.get(`/products/${id}/check-transactions`));
      return d?.hasTransactions ?? false;
    } catch (_) {
      return true;
    }
  },

  /** GET /products/recycle-bin */
  recycleBin: async (params = {}) => {
    const d = unwrap(await api.get('/products/recycle-bin', { params }));
    return Array.isArray(d) ? d : (d?.products || []);
  },

  /** POST /products/:id/restore */
  restore: async (id) => unwrap(await api.post(`/products/${id}/restore`, {})),
};

export default webProductService;
