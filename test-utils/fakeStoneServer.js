/* eslint-env jest */
/**
 * In-memory stand-in for the /stone-sheets and /purchase-ledger API, used by the app's Jest tests.
 * It follows the contract of the real backend (server-assigned sheet numbers, version check -> 409,
 * one-sale-per-slab -> 409, idempotent payments). The real server logic is tested against a real
 * MongoDB in EzyEnquiry-backend/scripts/sync/stone-sheets.test.js.
 */
const httpError = (status, message, errors) => Object.assign(new Error(message), { status, data: { message, errors } });

function install(mockApi, extraGet = () => undefined) {
  const state = { sheets: [], payments: [], locks: new Map(), seq: { purchase: 0, sales: 0 }, payCounter: 0, calls: [] };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const view = (s) => ({ ...s.payload, id: s.id, _id: s.id, sheetType: s.type, sheetNo: s.no, party: s.party, date: s.date, product: s.product, version: s.version, clientId: s.clientId || '' });
  const sold = () => {
    const out = {};
    for (const k of state.locks.keys()) { const [p, i] = k.split('#'); (out[p] = out[p] || []).push(Number(i)); }
    Object.values(out).forEach(a => a.sort((x, y) => x - y));
    return out;
  };
  const sources = (rows = []) => rows.filter(r => r.srcSheetId != null && r.srcSheetId !== '').map(r => `${r.srcSheetId}#${Number(r.srcRow)}`);
  const RESERVED = ['id', '_id', 'sheetType', 'sheetNo', 'version', 'createdAt', 'updatedAt', 'clientId', 'party', 'date', 'product'];
  const split = (b) => ({ payload: Object.fromEntries(Object.entries(b).filter(([k]) => !RESERVED.includes(k))) });
  const take = (salesId, rows) => {
    const want = sources(rows);
    for (const k of want) {
      const owner = state.locks.get(k);
      if (owner && owner !== salesId) throw httpError(409, `Slab ${Number(k.split('#')[1]) + 1} of the block is already sold on ${state.sheets.find(s => s.id === owner)?.no}.`, { code: 'SLAB_ALREADY_SOLD' });
    }
    for (const [k, v] of [...state.locks]) if (v === salesId && !want.includes(k)) state.locks.delete(k);
    want.forEach(k => state.locks.set(k, salesId));
  };

  mockApi.get.mockImplementation(async (path, opts) => {
    state.calls.push(['GET', path]);
    if (path === '/stone-sheets') {
      const type = opts && opts.params && opts.params.type;
      return { data: { sheets: state.sheets.filter(s => !type || s.type === type).map(view), sold: sold() } };
    }
    let m = path.match(/^\/stone-sheets\/([^/]+)$/);
    if (m) { const s = state.sheets.find(x => x.id === m[1]); if (!s) throw httpError(404, 'Sheet not found.'); return { data: view(s) }; }
    if (path === '/purchase-ledger/payments') return { data: { payments: clone(state.payments) } };
    const other = extraGet(path, opts);
    if (other !== undefined) return other;
    throw new Error(`unexpected GET ${path}`);
  });

  mockApi.post.mockImplementation(async (path, body = {}) => {
    state.calls.push(['POST', path, body]);
    if (path === '/stone-sheets') {
      if (!String(body.party || '').trim()) throw httpError(400, body.sheetType === 'sales' ? 'Customer name is required.' : 'Supplier name is required.');
      if (body.clientId) { const dup = state.sheets.find(s => s.clientId === body.clientId); if (dup) return { data: view(dup) }; }
      const id = `srv${state.sheets.length + 1}`;
      if (body.sheetType === 'sales') take(id, body.rows);
      state.seq[body.sheetType] += 1;
      const s = { id, type: body.sheetType, no: `${body.sheetType === 'sales' ? 'SS' : 'PS'}-${String(state.seq[body.sheetType]).padStart(4, '0')}`, party: body.party, date: body.date, product: body.product, version: 1, clientId: body.clientId, ...split(body) };
      state.sheets.unshift(s);
      return { data: view(s) };
    }
    if (path === '/stone-sheets/import') {
      const out = { created: [], existing: [], failed: [], warnings: [] };
      for (const raw of body.sheets) {
        const dup = state.sheets.find(s => s.clientId === raw.id);
        if (dup) { out.existing.push({ id: raw.id, serverId: dup.id, sheetNo: dup.no }); continue; }
        const type = raw.sheetType === 'sales' ? 'sales' : 'purchase';
        state.seq[type] += 1;
        const s = { id: `srv${state.sheets.length + 1}`, type, no: `${type === 'sales' ? 'SS' : 'PS'}-${String(state.seq[type]).padStart(4, '0')}`, party: raw.party || 'Unknown', date: raw.date, product: raw.product, version: 1, clientId: raw.id, ...split(raw) };
        state.sheets.unshift(s); out.created.push({ id: raw.id, serverId: s.id, sheetNo: s.no });
      }
      return { data: out };
    }
    if (path === '/purchase-ledger/payments') {
      if (body.clientId) { const dup = state.payments.find(p => p.clientId === body.clientId); if (dup) return { data: clone(dup) }; }
      state.payCounter += 1;
      const p = { id: `pay${state.payCounter}`, supplier: body.supplier, date: body.date, amount: body.amount, mode: body.mode || 'Cash', reference: body.reference || '', note: body.note || '', sheetId: body.sheetId || '', clientId: body.clientId || '' };
      state.payments.push(p);
      return { data: clone(p) };
    }
    if (path === '/purchase-ledger/payments/import') {
      const out = { created: 0, existing: 0, failed: [] };
      for (const raw of body.payments) {
        if (state.payments.some(p => p.clientId === `import:${raw.id}`)) { out.existing += 1; continue; }
        state.payCounter += 1;
        state.payments.push({ id: `pay${state.payCounter}`, supplier: raw.supplier, date: raw.date, amount: raw.amount, mode: raw.mode || 'Cash', reference: raw.reference || '', note: raw.note || '', sheetId: '', clientId: `import:${raw.id}` });
        out.created += 1;
      }
      return { data: out };
    }
    throw new Error(`unexpected POST ${path}`);
  });

  mockApi.put.mockImplementation(async (path, body = {}) => {
    state.calls.push(['PUT', path, body]);
    const m = path.match(/^\/stone-sheets\/([^/]+)$/);
    if (m) {
      const s = state.sheets.find(x => x.id === m[1]);
      if (!s) throw httpError(404, 'Sheet not found.');
      if (body.version !== s.version) throw httpError(409, 'This sheet was changed by someone else. Reload it and try again.', { code: 'VERSION_CONFLICT' });
      const next = { ...s.payload, ...split(body).payload };
      if (s.type === 'sales') take(s.id, next.rows);
      Object.assign(s, { payload: next, version: s.version + 1 });
      ['party', 'date', 'product'].forEach(k => { if (body[k] !== undefined) s[k] = body[k]; });
      return { data: view(s) };
    }
    const p = path.match(/^\/purchase-ledger\/payments\/([^/]+)$/);
    if (p) { const x = state.payments.find(y => y.id === p[1]); if (!x) throw httpError(404, 'Payment not found.'); Object.assign(x, body); return { data: clone(x) }; }
    throw new Error(`unexpected PUT ${path}`);
  });

  mockApi.delete.mockImplementation(async (path) => {
    state.calls.push(['DELETE', path]);
    let m = path.match(/^\/stone-sheets\/([^/]+)$/);
    if (m) {
      const s = state.sheets.find(x => x.id === m[1]);
      if (!s) throw httpError(404, 'Sheet not found.');
      state.sheets = state.sheets.filter(x => x.id !== s.id);
      for (const [k, v] of [...state.locks]) if (v === s.id) state.locks.delete(k);
      return { data: null };
    }
    m = path.match(/^\/purchase-ledger\/payments\/([^/]+)$/);
    if (m) { state.payments = state.payments.filter(p => p.id !== m[1]); return { data: null }; }
    throw new Error(`unexpected DELETE ${path}`);
  });

  return state;
}

module.exports = { install, httpError };
