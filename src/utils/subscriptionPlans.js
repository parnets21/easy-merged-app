// src/utils/subscriptionPlans.js
// Pure helpers for the Subscription screen (plan data itself always comes from the backend).

export const PLAN_STYLE = {
  Free:     { color: '#64748B', bg: '#F8FAFC' },
  Silver:   { color: '#06B6D4', bg: '#ECFEFF' },
  Gold:     { color: '#F59E0B', bg: '#FFFBEB' },
  Platinum: { color: '#8B5CF6', bg: '#F5F3FF' },
};
export const styleOf = (key) => PLAN_STYLE[key] || PLAN_STYLE.Free;

export const isPaidPlan = (plan) => Number(plan?.price) > 0;

/** 0 means unlimited in the backend plan limits. */
export const limitText = (n) => (Number(n) > 0 ? Number(n).toLocaleString('en-IN') : 'Unlimited');

export const durationText = (plan) => {
  const d = Number(plan?.duration_days) || 0;
  if (!d) return 'no expiry';
  if (d === 30) return 'per month';
  if (d === 365) return 'per year';
  return `per ${d} days`;
};

/**
 * What the button on a plan card does, relative to the company's current plan.
 * @returns {'current'|'renew'|'upgrade'|'downgrade'}
 */
export function planAction(plan, currentKey, currentPlan, expired = false) {
  if (plan.key === currentKey) return expired ? 'renew' : 'current';
  return (plan.sort_order || 0) < (currentPlan?.sort_order || 0) ? 'downgrade' : 'upgrade';
}

/** True when the signed-in user may change the plan (same rule as POST /subscriptions). */
export const canChangePlan = (user) => user?.role === 'Company Owner';

/** Number of modules a plan enables ('*' = everything). */
export const moduleCount = (plan) => {
  const m = plan?.enabled_modules || [];
  return m.includes('*') ? null : m.length;
};
