// src/utils/permissions.js
//
// Role → module access for the Wholesaler side of the merged app.
//
// Two layers, same as the web application:
//   1. LIVE permissions: the effective action map returned by the backend
//      (GET /api/role-permissions/me). It already includes the company's
//      custom role settings, per-user overrides and the subscription plan
//      limits, so mobile and web always agree.
//   2. STATIC fallback (ROLE_MODULES below): used only until live permissions
//      have loaded, or if that request fails.
//
// Non-breaking rule: unknown role, Company Owner, or Super Admin → FULL access
// in the static layer.
//
// Module keys used across the wholesaler app's feature areas.
export const ROLE_MODULES = {
  'Super Admin':   '*',
  'Company Owner': '*',
  'Wholesaler':    '*',   // the registered wholesaler owner — full app
  'Manager': [
    'dashboard', 'profile', 'notifications', 'products', 'product_search',
    'inventory', 'stock_transfer', 'warehouses', 'enquiries', 'orders',
    'dispatches', 'customers', 'reports', 'staff',
  ],
  'Accountant': [
    'dashboard', 'profile', 'notifications', 'customers', 'purchases',
    'quotations', 'invoices', 'sales', 'expenses', 'payments', 'accounts',
    'profit_loss', 'reports',
  ],
  'Sales Executive': [
    'dashboard', 'profile', 'notifications', 'product_search', 'products',
    'enquiries', 'orders', 'customers', 'quotations',
  ],
  'Warehouse Staff': [
    'dashboard', 'profile', 'notifications', 'product_search', 'products',
    'warehouses', 'inventory', 'stock_transfer', 'orders', 'dispatches',
  ],
};

// Mobile-only module keys → the backend module key that governs them.
export const MODULE_ALIASES = {
  product_search: 'products',
  staff:          'staff_mgmt',
};

// ── Live permission store ────────────────────────────────────────────────────
let _live = null;            // { moduleKey: { actionKey: boolean } } | null
let _subscription = null;    // plan summary { enabled_modules, features, limits, ... } | null
const _listeners = new Set();

function notify() {
  _listeners.forEach(fn => {
    try { fn(); } catch (_) { /* a bad listener must not break the others */ }
  });
}

/** Publish the backend's effective permission map (from /role-permissions/me). */
export function setLivePermissions(map, subscription = null) {
  _live = map && typeof map === 'object' && !Array.isArray(map) ? map : null;
  _subscription = subscription && typeof subscription === 'object' ? { ...subscription } : null;
  notify();
}

export function clearLivePermissions() {
  _live = null;
  _subscription = null;
  notify();
}

export function getSubscription() {
  return _subscription;
}

/**
 * Does the company's plan include this sub-module feature flag
 * (e.g. 'bulk_import', 'export')? Super Admin: always. Same rule as the web.
 */
export function hasFeature(role, feature) {
  if (role === 'Super Admin' || !feature) return true;
  if (!_subscription) return false;
  return Array.isArray(_subscription.features) && _subscription.features.includes(feature);
}

export function hasLivePermissions() {
  return _live !== null;
}

/** Subscribe to permission changes. Returns an unsubscribe function. */
export function onPermissionsChange(listener) {
  _listeners.add(listener);
  return () => { _listeners.delete(listener); };
}

function liveModule(moduleKey) {
  if (!_live) return undefined;
  const key = MODULE_ALIASES[moduleKey] || moduleKey;
  const entry = _live[key];
  return entry && typeof entry === 'object' ? entry : undefined;
}

/**
 * Can this role access a module (i.e. may it VIEW it)?
 * Live permissions win; otherwise fall back to the static role table.
 * @param {string} role
 * @param {string} moduleKey
 */
export function canAccess(role, moduleKey) {
  const live = liveModule(moduleKey);
  if (live) return live.view === true;
  if (!role) return true;                 // not loaded yet → don't hide anything
  const mods = ROLE_MODULES[role];
  if (!mods) return true;                 // unknown role → full (fail open, non-breaking)
  if (mods === '*') return true;          // owner/admin/wholesaler → full
  return mods.includes(moduleKey);
}

/**
 * Can this role perform a specific action (create, edit, delete, export …)?
 * With live permissions this is exact. Without them there is no action data,
 * so it falls back to module access (the previous behaviour).
 */
export function canPerform(role, moduleKey, actionKey = 'view') {
  const live = liveModule(moduleKey);
  if (live) return live[actionKey] === true;
  return canAccess(role, moduleKey);
}
