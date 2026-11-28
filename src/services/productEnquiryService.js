// src/services/productEnquiryService.js
//
// Marketplace "New Enquiry" (company -> authorised products -> 60 minute hold ->
// submit -> purchase order), price negotiation, enquiry edit/delete and the
// Showroom workflow. All routes already exist in the backend and are the same
// ones EzyEnquiryCrm-frontend/src/api/enquiryApi.js and showroomEnquiryApi.js call.
import api from './api';

const unwrap = (res) => res?.data ?? res;

export const productEnquiryService = {
  // ── New product enquiry ──
  sellers: async () => (unwrap(await api.get('/enquiries/sellers')) || {}).companies || [],
  sellerProducts: async (companyId) =>
    (unwrap(await api.get(`/enquiries/sellers/${companyId}/products`)) || {}).products || [],
  holdProduct: (productId) => api.post('/enquiries/holds', { product_id: productId }),
  releaseHold: (holdId) => api.post(`/enquiries/holds/${holdId}/release`, {}),
  submit: async (payload) => unwrap(await api.post('/enquiries/product-enquiry', payload)),

  // ── Purchase order + price negotiation ──
  createPurchaseOrder: async (id) => unwrap(await api.post(`/enquiries/${id}/purchase-order`, {})),
  suggestPrice: (id, price, note = '') => api.post(`/enquiries/${id}/suggest-price`, { price, note }),
  decidePrice: (id, decision, note = '') => api.post(`/enquiries/${id}/price-decision`, { decision, note }),

  // ── Enquiry edit / delete (same PATCH / DELETE the web uses) ──
  update: (id, data) => api.patch(`/enquiries/${id}`, data),
  remove: async (id) => unwrap(await api.delete(`/enquiries/${id}`)),
};

// ── Showroom enquiries (a quotation with source "Showroom Enquiry") ──
export const showroomService = {
  list: async (params = {}) => {
    const d = unwrap(await api.get('/showroom-enquiries', { params: { limit: 500, ...params } })) || {};
    return d.quotations || d.data?.quotations || (Array.isArray(d) ? d : []);
  },
  create: async (data) => unwrap(await api.post('/showroom-enquiries', data)),
  update: async (id, data) => unwrap(await api.put(`/showroom-enquiries/${id}`, data)),
  updateStatus: async (id, status) => unwrap(await api.patch(`/showroom-enquiries/${id}/status`, { status })),
  /** POST /invoices — used by "Generate Bill" exactly like the web. */
  createInvoice: async (data) => unwrap(await api.post('/invoices', data)),
  /** GET /products/for-select?include_shared=true — own + granted products for the item picker. */
  products: async () =>
    (unwrap(await api.get('/products/for-select', { params: { include_shared: 'true', limit: 1000 } })) || {}).products || [],
  customers: async () => {
    const d = unwrap(await api.get('/customers', { params: { limit: 100 } })) || {};
    return d.customers || (Array.isArray(d) ? d : []);
  },
};

export default productEnquiryService;
