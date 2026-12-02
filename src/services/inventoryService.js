// src/services/inventoryService.js
import api from './api';

export const inventoryService = {
  // Read endpoints of the company inventory API (same as the web Stock page; gated by the inventory permission + plan).
  list:        (params) => api.get('/inventory', { params }),
  summary:     async () => {
    const res = await api.get('/inventory/summary');
    const d = res?.data ?? res ?? {};
    if (d.warehouse_count !== undefined) return res;
    const wh = await api.get('/warehouses').catch(() => null);
    const list = wh?.data ?? wh;
    return { ...res, data: { ...d, warehouse_count: Array.isArray(list) ? list.filter(w => w.is_active !== false).length : 0 } };
  },
  get:         (id)     => api.get(`/inventory/${id}`),
  movements:   (params) => api.get('/inventory/movements', { params }),
  // Active warehouses from the company warehouse API (same as the web).
  warehouses:  async () => { const res = await api.get('/warehouses'); const list = res?.data ?? res; return { ...res, data: Array.isArray(list) ? list.filter(w => w.is_active !== false) : list }; },
  // Warehouse management (ERP endpoint — wholesaler role has 'warehouses' module access).
  listWarehouses:  ()       => api.get('/warehouses'),
  createWarehouse: (data)   => api.post('/warehouses', data),
  updateWarehouse: (id, d)  => api.put(`/warehouses/${id}`, d),

  // ── Stock mutations (shared ERP inventory endpoints) ───────────────────────
  // adjust: positive adjustment = Stock In, negative = Stock Out.
  //   { product_id, warehouse_id?, adjustment, reason?, purchase_rate? }
  adjust:      (data)   => api.patch('/inventory/adjust', data),
  // ── Stock transfer (warehouse → warehouse) ─────────────────────────────────
  // create: { from_warehouse, to_warehouse, product_id, quantity, notes?, reason? }
  transfer:      (data)   => api.post('/stock-transfers', data),
  transfers:     (params) => api.get('/stock-transfers', { params }),   // transfer log

  // Products available to pick for a stock action (wholesaler's own catalog)
  productOptions: (params) => api.get('/products', { params: { limit: 500, ...(params || {}) } }),
};
