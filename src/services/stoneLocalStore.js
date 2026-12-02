// src/services/stoneLocalStore.js
//
// READ-ONLY access to the sheets and ledger payments that older versions of the app kept on
// this phone (AsyncStorage). Sheets now live on the server (stoneService), shared with the web.
// This module only reads the old data so it can be imported once; it never writes or deletes
// the original records.
import AsyncStorage from '@react-native-async-storage/async-storage';

const SHEETS_KEY = '@ezy_stone_sheets';
const PAYMENTS_KEY = (userId) => `@ezy_purchase_ledger_payments:${userId || 'guest'}`;
const SOLD_KEY = '@ezy_stone_sold_items_v1';
const IMPORTED_KEY = '@ezy_stone_import_done';

async function readJson(key, fallback) {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

export const stoneLocalStore = {
  async sheets() {
    const list = await readJson(SHEETS_KEY, []);
    return Array.isArray(list) ? list.filter(s => s && s.id) : [];
  },
  async payments(userId) {
    const list = await readJson(PAYMENTS_KEY(userId), []);
    return Array.isArray(list) ? list.filter(p => p && p.id) : [];
  },
  async soldMap() {
    const m = await readJson(SOLD_KEY, {});
    return m && typeof m === 'object' ? m : {};
  },
  /** Ids already imported to the server, per signed-in user: { sheets: [...], payments: [...] } */
  async importedIds(userId) {
    const all = await readJson(IMPORTED_KEY, {});
    const mine = all[userId || 'guest'] || {};
    return { sheets: new Set(mine.sheets || []), payments: new Set(mine.payments || []) };
  },
  async markImported(userId, { sheets = [], payments = [] }) {
    const all = await readJson(IMPORTED_KEY, {});
    const key = userId || 'guest';
    const mine = all[key] || { sheets: [], payments: [] };
    all[key] = {
      sheets: [...new Set([...(mine.sheets || []), ...sheets])],
      payments: [...new Set([...(mine.payments || []), ...payments])],
    };
    await AsyncStorage.setItem(IMPORTED_KEY, JSON.stringify(all));
  },
  /** What is still only on this phone. */
  async pending(userId) {
    const [sheets, payments, done] = await Promise.all([this.sheets(), this.payments(userId), this.importedIds(userId)]);
    return {
      sheets: sheets.filter(s => !done.sheets.has(s.id)),
      payments: payments.filter(p => !done.payments.has(p.id)),
    };
  },
};

export default stoneLocalStore;
