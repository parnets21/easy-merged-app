// src/services/stoneService.js
//
// Stone Calculator sheets (Purchase Sheet / Sales Sheet), stored on the server and shared with
// the web application (same API: /stone-sheets). The server numbers the sheets, keeps the
// sold-slab locks and rejects a change made on an out-of-date copy (409), so the phone and the
// web can be used at the same time.
//
// A sheet is the same object the screens always used ({ id, sheetType, sheetNo, party, rows, ... })
// plus `version`, which update() sends back automatically.
import api from './api';

const unwrap = (res) => res?.data ?? res;
const versions = new Map();      // sheet id -> version we last saw
let soldCache = {};              // purchase sheet id -> [sold slab indexes]

// Fields the server owns: never sent back from a stored copy.
const LOCAL_ONLY = ['id', '_id', 'createdAt', 'updatedAt', 'version', 'sheetNo', 'clientId'];
const strip = (data = {}) => Object.fromEntries(Object.entries(data).filter(([k]) => !LOCAL_ONLY.includes(k)));
const remember = (sheet) => { if (sheet && sheet.id) versions.set(sheet.id, sheet.version); return sheet; };
const notFound = (e) => e && e.status === 404;

export const stoneService = {
  /** All sheets of the company, newest first. `type`: 'purchase' | 'sales' (optional). */
  async list(type) {
    const d = unwrap(await api.get('/stone-sheets', type ? { params: { type } } : undefined)) || {};
    soldCache = d.sold || {};
    (d.sheets || []).forEach(remember);
    return d.sheets || [];
  },

  /** Sheets plus the sold slabs: { sheets, sold: { [purchaseSheetId]: Set<index> } } */
  async listWithSold() {
    const sheets = await this.list();
    return { sheets, sold: Object.fromEntries(Object.entries(soldCache).map(([k, v]) => [k, new Set(v)])) };
  },

  /** Set of sold slab indexes of one purchase sheet (from the last list). */
  soldSet(sheetId) { return new Set(soldCache[sheetId] || []); },

  async get(id) {
    try { return remember(unwrap(await api.get(`/stone-sheets/${id}`))); } catch (e) { if (notFound(e)) return null; throw e; }
  },

  /** Create a sheet. The server assigns the sheet number. Throws with the server's message on a conflict. */
  async create(data) {
    return remember(unwrap(await api.post('/stone-sheets', strip(data))));
  },

  /**
   * Update a sheet. Uses knownVersion (the version the screen loaded) or else the last one seen; if somebody changed the sheet
   * meanwhile the server answers 409 and the error message says so (nothing is overwritten).
   */
  async update(id, data, knownVersion) {
    let version = knownVersion !== undefined ? knownVersion : versions.get(id);
    if (version === undefined) {
      const current = await this.get(id);
      if (!current) return null;
      version = current.version;
    }
    try {
      return remember(unwrap(await api.put(`/stone-sheets/${id}`, { ...strip(data), version })));
    } catch (e) {
      if (notFound(e)) return null;
      throw e;
    }
  },

  async remove(id) {
    await api.delete(`/stone-sheets/${id}`);
    versions.delete(id);
    return true;
  },

  /** Import sheets that only exist on this phone (idempotent on the server). */
  async importLocal(sheets) {
    const out = { created: [], existing: [], failed: [], warnings: [] };
    // purchase sheets first: sales sheets are re-linked to the purchase sheets that were imported before them
    const ordered = [...sheets.filter(s => s.sheetType !== 'sales'), ...sheets.filter(s => s.sheetType === 'sales')];
    for (let i = 0; i < ordered.length; i += 100) {
      const part = unwrap(await api.post('/stone-sheets/import', { sheets: ordered.slice(i, i + 100) }));
      Object.keys(out).forEach(k => out[k].push(...(part[k] || [])));
    }
    return out;
  },
};

/** Test helper: forget cached versions / sold slabs. */
export function resetStoneCache() { versions.clear(); soldCache = {}; }
