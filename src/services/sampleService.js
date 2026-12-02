// src/services/sampleService.js
// Read-only calls used to print a sample (no sample is created or changed).
import api from './api';
import { companyService } from './companyService';

const unwrap = (res) => res?.data ?? res;

export const sampleService = {
  /** GET /inventory/samples/:id  -> sample + totals (same data the web shows) */
  get: async (id) => unwrap(await api.get(`/inventory/samples/${id}`)),
  /** GET /inventory/samples/:id/bill -> { sample_id, document }  (issued samples only) */
  bill: async (id) => unwrap(await api.get(`/inventory/samples/${id}/bill`)),
  /** Company details for the supplier-sample receipt letterhead (GET /profile). */
  company: () => companyService.profile(),
};

export default sampleService;
