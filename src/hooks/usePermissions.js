// src/hooks/usePermissions.js
import { useCallback, useEffect, useState } from 'react';
import useAuth from './useAuth';
import { canAccess, canPerform, hasFeature, onPermissionsChange } from '../utils/permissions';

/**
 * Returns { role, can(moduleKey), canPerform(moduleKey, actionKey),
 * hasFeature(name) } for gating UI by the logged-in user's permissions and
 * subscription plan. Re-renders when live permissions load.
 * Company Owner / Wholesaler / unknown role → full access until live data says
 * otherwise (non-breaking).
 */
export default function usePermissions() {
  const { user } = useAuth();
  const role = user?.role || null;
  const [, setTick] = useState(0);
  useEffect(() => onPermissionsChange(() => setTick(t => t + 1)), []);

  const can = useCallback(moduleKey => canAccess(role, moduleKey), [role]);
  const perform = useCallback(
    (moduleKey, actionKey = 'view') => canPerform(role, moduleKey, actionKey),
    [role],
  );
  const feature = useCallback(name => hasFeature(role, name), [role]);
  return { role, can, canPerform: perform, hasFeature: feature };
}
