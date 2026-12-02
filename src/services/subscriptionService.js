// src/services/subscriptionService.js
// Same endpoints as the web Subscription System page (systemApi.subscriptionApi).
import api from './api';

const unwrap = (res) => res?.data ?? res;

export const subscriptionService = {
  /** GET /subscriptions/current -> { plan, company_name, subscription, entitlements, usage } */
  current: async () => unwrap(await api.get('/subscriptions/current')),
  /** GET /subscriptions/plans -> active plans from the database (price, facilities, limits, modules, features) */
  plans: async () => {
    const d = unwrap(await api.get('/subscriptions/plans'));
    return (Array.isArray(d?.plans) ? d.plans : []).slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  },
  /** GET /subscriptions -> billing history of this company */
  history: async () => {
    const d = unwrap(await api.get('/subscriptions'));
    return Array.isArray(d) ? d : [];
  },
  /**
   * POST /subscriptions { plan, payment_done }
   * Company Owner only. A paid plan is rejected by the backend unless payment_done is true,
   * so a plan can never be activated just by selecting it.
   */
  changePlan: async ({ plan, paymentDone }) =>
    unwrap(await api.post('/subscriptions', { plan, payment_done: paymentDone === true })),
};

export default subscriptionService;
