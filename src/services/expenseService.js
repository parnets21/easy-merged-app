// src/services/expenseService.js
// Same endpoints the web uses (GET/POST /expenses, PUT/DELETE /expenses/:id).
// The category report is GET /reports/expenses (see reportsService.expenseReport).
import api from './api';

export const expenseService = {
  list:   (params) => api.get('/expenses', { params }),
  create: (data)   => api.post('/expenses', data),
  update: (id, d)  => api.put(`/expenses/${id}`, d),
  delete: (id)     => api.delete(`/expenses/${id}`),
};
