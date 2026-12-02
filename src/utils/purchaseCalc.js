// src/utils/purchaseCalc.js — numbers on a Stone Calculator purchase sheet
// (same formula as the web config/purchaseCalc.js):
//   Final Total = Sub Total (rows) + GST amount + Loading + Unloading + Transportation + Insurance.
import { rowArea, round } from './stoneCalc';

export function calcPurchase(sheet) {
  const inU = sheet.inputUnit || 'inch';
  const outU = sheet.outputUnit || 'feet';
  const qtyOn = sheet.quantityOption !== false;
  const rows = (sheet.rows || []).map((r, i) => {
    const area = round(rowArea(r.length, r.width, inU, outU), 2);
    const pieces = qtyOn ? (parseFloat(r.pieces) || 1) : 1;
    const rate = parseFloat(r.purchaseRate) || 0;
    return {
      no: i + 1, length: r.length, width: r.width, pieces, area, totalArea: round(area * pieces, 2), rate,
      amount: round(area * pieces * rate, 2), remarks: r.remarks || '',
    };
  });
  const totalArea = round(rows.reduce((a, r) => a + r.totalArea, 0), 2);
  const totalPieces = rows.reduce((a, r) => a + r.pieces, 0);
  const subTotal = round(rows.reduce((a, r) => a + r.amount, 0), 2);
  const gst = parseFloat(sheet.gstAmount) || 0;
  const loading = parseFloat(sheet.loadingCharge) || 0;
  const unloading = parseFloat(sheet.unloadingCharge) || 0;
  const transport = parseFloat(sheet.transportCharge) || 0;
  const insurance = parseFloat(sheet.insuranceCharge) || 0;
  const additional = round(loading + unloading + transport + insurance, 2);
  const finalTotal = round(subTotal + gst + additional, 2);
  return { rows, totalArea, totalPieces, subTotal, gst, loading, unloading, transport, insurance, additional, finalTotal };
}

export const sheetAmount = (s) => calcPurchase(s).finalTotal;
