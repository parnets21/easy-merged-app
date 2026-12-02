// src/utils/salesCalc.js
//
// Numbers on a Stone Calculator SALES sheet. Same formula as the web SalesSheet
// (EzyEnquiryCrm-frontend/src/pages/StoneCalculation.jsx):
//   Area   = length x width, both converted to the output unit, rounded to 2 decimals
//   Amount = Area x Rate, rounded to 2 decimals           (no pieces on a sales sheet)
//   Sub Total   = sum of the row amounts
//   Final Total = Sub Total + GST amount + Loading + Unloading + Transportation + Insurance
import { rowArea, round } from './stoneCalc';

const n = (v) => parseFloat(v) || 0;

/** Group rows by block number (order of first appearance); rows without a block go last. */
export function groupByBlock(rows = []) {
  const map = new Map();
  rows.forEach((r, i) => {
    const key = String(r.blockNo || '').trim();
    if (!map.has(key)) map.set(key, { blockNo: key, idxs: [] });
    map.get(key).idxs.push(i);
  });
  const groups = [...map.values()];
  return [...groups.filter(g => g.blockNo), ...groups.filter(g => !g.blockNo)];
}

export function calcSales(sheet) {
  const inU = sheet.inputUnit || 'inch';
  const outU = sheet.outputUnit || 'feet';
  const rows = (sheet.rows || []).map((r, i) => {
    const area = round(rowArea(r.length, r.width, inU, outU), 2);
    const rate = n(r.salesRate);
    return { no: i + 1, area, rate, amount: round(area * rate, 2) };
  });
  const totalArea = round(rows.reduce((a, r) => a + r.area, 0), 2);
  const subTotal = round(rows.reduce((a, r) => a + r.amount, 0), 2);
  const gst = n(sheet.gstAmount);
  const loading = n(sheet.loadingCharge);
  const unloading = n(sheet.unloadingCharge);
  const transport = n(sheet.transportCharge);
  const insurance = n(sheet.insuranceCharge);
  const additional = round(loading + unloading + transport + insurance, 2);
  const finalTotal = round(subTotal + gst + additional, 2);
  const groups = groupByBlock(sheet.rows || []).map(g => ({
    ...g,
    area: round(g.idxs.reduce((a, i) => a + rows[i].area, 0), 2),
    amount: round(g.idxs.reduce((a, i) => a + rows[i].amount, 0), 2),
  }));
  return { rows, groups, totalArea, totalSlabs: rows.length, subTotal, gst, loading, unloading, transport, insurance, additional, finalTotal };
}

export const sheetFinalTotal = (s) => calcSales(s).finalTotal;

/** Checks a sales sheet before saving. Returns an error message, or '' when it is valid. */
export function validateSalesSheet(f, rows) {
  if (!String(f.party || '').trim()) return 'Customer name is required.';
  if (f.partyPhone && !/^\d{10}$/.test(f.partyPhone)) return 'Mobile number must be exactly 10 digits.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date || '')) return 'Date must be YYYY-MM-DD.';
  const used = rows.filter(r => r.length || r.width);
  if (!used.length) return 'Add at least one slab with length and width.';
  const bad = used.findIndex(r => !(parseFloat(r.length) > 0) || !(parseFloat(r.width) > 0));
  if (bad >= 0) return `Slab row ${bad + 1}: length and width must be greater than 0.`;
  const badRate = used.findIndex(r => r.salesRate !== '' && r.salesRate !== undefined && !(Number(r.salesRate) >= 0));
  if (badRate >= 0) return `Slab row ${badRate + 1}: rate must be a valid number.`;
  for (const k of ['gstAmount', 'loadingCharge', 'unloadingCharge', 'transportCharge', 'insuranceCharge']) {
    if (f[k] !== '' && f[k] !== undefined && (Number.isNaN(Number(f[k])) || Number(f[k]) < 0)) return 'GST and charges must be 0 or more.';
  }
  return '';
}
