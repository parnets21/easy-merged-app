// src/services/customerService.js
import api from './api';

export const customerService = {
  list:    (params)   => api.get('/customers', { params }),
  get:     (id)       => api.get(`/customers/${id}`),
  // The web reads the history from GET /customers/:id (customer + orders, enquiries,
  // receivables, outstanding). Build the same timeline from that one response.
  history: async (id) => {
    const res = await api.get(`/customers/${id}`);
    const c = res?.data ?? res ?? {};
    const orders = c.orders || [];
    const timeline = [
      ...orders.map(o => ({ type: 'order', description: `${o.order_code || 'Order'} · ${o.product_name || ''} · ${o.status || ''}`, amount: o.total_amount, date: o.created_at })),
      ...(c.enquiries || []).map(e => ({ type: 'enquiry', description: `${e.enq_code || 'Enquiry'} · ${e.product_name || ''} · ${e.status || ''}`, amount: 0, date: e.created_at })),
      ...(c.receivables || []).map(r => ({ type: 'payment', description: `${r.rcv_code || 'Receivable'} · ${r.status || ''}${r.order_code ? ` · ${r.order_code}` : ''}`, amount: r.invoice_amount, date: r.created_at })),
    ].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    return {
      data: {
        timeline,
        summary: {
          totalOrders: orders.length,
          totalPurchaseValue: orders.reduce((s, o) => s + (Number(o.total_amount) || 0), 0),
          outstanding: c.outstanding_amount || 0,
        },
      },
    };
  },
  create:  (data)     => api.post('/customers', data),
  update:  (id, data) => api.put(`/customers/${id}`, data),

  // Customer 360 — orders & enquiries are searched by the customer's mobile/name
  // (backend list endpoints support `search`, not customer_id).
  orders:    (query)  => api.get('/orders',    { params: { search: query, limit: 100 } }),
  enquiries: (query)  => api.get('/enquiries', { params: { search: query, limit: 100 } }),
};
