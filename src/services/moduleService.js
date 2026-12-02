// src/services/moduleService.js
// Thin helpers used by the generic module screens (list / form / detail).
import api from './api';

/** Pull the record array out of any backend list envelope. */
export function unwrapList(res) {
  const d = res?.data ?? res;
  if (Array.isArray(d)) return d;
  if (d && typeof d === 'object') {
    for (const k of Object.keys(d)) {
      if (k !== 'pagination' && Array.isArray(d[k])) return d[k];
    }
  }
  return [];
}

export const unwrapObj = (res) => res?.data ?? res;

export function call(method, path, body, params) {
  switch (method) {
    case 'GET':    return api.get(path, { params });
    case 'POST':   return api.post(path, body || {});
    case 'PUT':    return api.put(path, body || {});
    case 'PATCH':  return api.patch(path, body || {});
    case 'DELETE': return api.delete(path);
    default: throw new Error(`Unsupported method ${method}`);
  }
}
