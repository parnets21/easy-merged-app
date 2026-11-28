/**
 * src/services/permissionService.js
 * Reads the signed-in user's effective permissions from the same endpoint the
 * web application uses. No new backend API.
 */
import api from './api';

export const permissionService = {
  /**
   * GET /api/role-permissions/me
   * Resolves to { role, permissions, subscription } (response is unwrapped from
   * the { success, data } envelope).
   */
  me: async () => {
    const res = await api.get('/role-permissions/me');
    return res?.data || res;
  },
};
