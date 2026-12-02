// src/utils/salesSheetHtml.js
//
// A4 PDF of a Stone Calculator sales sheet: company details, sheet number, date, customer,
// slabs grouped by block (length, width, area, rate, amount), block totals and the bill summary.
// Every figure comes from calcSales(), the same maths as the on-screen sheet and the web.
import { calcSales } from './salesCalc';
import { AREA_SYMBOL, unitLabel } from './stoneCalc';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dmy = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : `${String(d.getDate()).padStart(2, '0')}-${MONTHS[d.getMonth()]}-${d.getFullYear()}`;
};
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
export const A4_PAGE = { width: 595, height: 842 };

export function materialTitle(sheet) {
  return sheet.product === 'custom' && sheet.custom_type ? sheet.custom_type : cap(sheet.product || 'Stone');
}

/**
 * @param {object} sheet    saved sales sheet (stoneService)
 * @param {object} company  GET /profile -> company (letterhead only)
 */
export function buildSalesSheetHtml(sheet, company = {}) {
  const c = calcSales(sheet);
  const inU = sheet.inputUnit || 'inch';
  const aSym = AREA_SYMBOL[sheet.outputUnit || 'feet'] || '';
  const cust = sheet.customerDetails || { name: sheet.party, phone: sheet.partyPhone, address: sheet.partyAddress, city: sheet.partyCity };
  const addr = [company.address, company.city, company.state, company.pin_code].filter(Boolean).join(', ');
  const rows = sheet.rows || [];

  const body = c.groups.map(g => {
    const lines = g.idxs.map((i, n) => {
      const r = rows[i];
      const k = c.rows[i];
      return `<tr><td class="c">${n + 1}</td><td class="c">${esc(r.slabNo ? `Slab ${r.slabNo}` : '')}</td>
        <td class="r">${esc(r.length)}</td><td class="r">${esc(r.width)}</td><td class="r">${k.area ? money(k.area) : '-'}</td>
        <td class="r">${k.rate ? money(k.rate) : '-'}</td><td class="r">${k.amount ? money(k.amount) : '-'}</td></tr>`;
    }).join('');
    return `<tr class="blk"><td colspan="7">${g.blockNo ? `Block ${esc(g.blockNo)}` : 'Other slabs'}</td></tr>${lines}
      <tr class="sub"><td colspan="4" class="r">Block total (${g.idxs.length} slab${g.idxs.length === 1 ? '' : 's'})</td><td class="r">${money(g.area)}</td><td></td><td class="r">${money(g.amount)}</td></tr>`;
  }).join('');

  const sum = [
    ['Total slabs', String(c.totalSlabs)],
    [`Total area (${aSym})`, money(c.totalArea)],
    ['Sub total', money(c.subTotal)],
    ['GST amount', money(c.gst)],
    ['Loading charge', money(c.loading)],
    ['Unloading charge', money(c.unloading)],
    ['Transportation', money(c.transport)],
    ['Insurance', money(c.insurance)],
  ].map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${esc(v)}</td></tr>`).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(sheet.sheetNo || 'Sales Sheet')}</title>
<style>
@page{size:A4;margin:0}
html,body{margin:0;background:#fff}
.p{width:595pt;min-height:842pt;box-sizing:border-box;padding:26pt 28pt;font-family:Arial,Helvetica,sans-serif;font-size:9.5pt;color:#000}
.t{text-align:center;font-weight:700;font-size:13pt;margin-bottom:8pt}
.box{border:.75pt solid #000}
.hd{padding:6pt 8pt;border-bottom:.75pt solid #000}
.hd .n{font-weight:700;font-size:12pt}
.grid{display:flex;border-bottom:.75pt solid #000}
.grid>div{flex:1;padding:6pt 8pt}
.grid>div+div{border-left:.75pt solid #000}
.l{font-size:8pt;color:#444}
.v{font-weight:700;margin-bottom:3pt}
table{width:100%;border-collapse:collapse}
.items th,.items td{border:.75pt solid #000;padding:3pt 4pt;font-size:9pt}
.items th{background:#efefef}
.c{text-align:center}.r{text-align:right}
tr.blk td{background:#fde9dc;font-weight:700}
tr.sub td{background:#f6f6f6;font-weight:700}
.sum{width:55%;margin-left:45%;margin-top:8pt}
.sum td{border:.75pt solid #000;padding:3pt 5pt;font-size:9.5pt}
.sum tr.fin td{font-weight:700;font-size:11pt;background:#efefef}
.note{padding:6pt 8pt;font-size:8.5pt}
.sig{display:flex;justify-content:space-between;padding:34pt 8pt 8pt}
.sig div{border-top:.75pt solid #000;padding-top:3pt;width:40%;text-align:center;font-size:9pt}
.foot{text-align:center;font-size:8pt;margin-top:8pt}
tr{page-break-inside:avoid}
</style></head><body><div class="p">
<div class="t">Sales Sheet</div>
<div class="box">
  <div class="hd"><div class="n">${esc(company.name)}</div>
    ${addr ? `<div>${esc(addr)}</div>` : ''}
    ${company.gst_number ? `<div>GSTIN/UIN: ${esc(company.gst_number)}</div>` : ''}
    ${company.mobile ? `<div>Ph: ${esc(company.mobile)}</div>` : ''}
  </div>
  <div class="grid">
    <div><div class="l">Sheet No.</div><div class="v">${esc(sheet.sheetNo || '-')}</div>
      <div class="l">Date</div><div class="v">${esc(dmy(sheet.date))}</div>
      <div class="l">Material</div><div class="v">${esc(materialTitle(sheet))}${sheet.name ? ` - ${esc(sheet.name)}` : ''}</div></div>
    <div><div class="l">Customer</div><div class="v">${esc(cust.name || sheet.party)}</div>
      ${cust.phone ? `<div class="l">Mobile</div><div class="v">${esc(cust.phone)}</div>` : ''}
      ${(cust.address || cust.city) ? `<div class="l">Address</div><div class="v">${esc([cust.address, cust.city].filter(Boolean).join(', '))}</div>` : ''}</div>
  </div>
  <table class="items">
    <thead><tr><th style="width:26pt">No.</th><th>Slab No</th><th>Length (${esc(unitLabel(inU))})</th><th>Width (${esc(unitLabel(inU))})</th><th>Area (${esc(aSym)})</th><th>Rate (Rs./${esc(aSym)})</th><th>Amount (Rs.)</th></tr></thead>
    <tbody>${body}</tbody>
  </table>
  <div class="note">Area = length x width converted to ${esc(unitLabel(sheet.outputUnit || 'feet'))}; Amount = Area x Rate.</div>
</div>
<table class="sum"><tbody>${sum}<tr class="fin"><td>Final Total (Rs.)</td><td class="r">${money(c.finalTotal)}</td></tr></tbody></table>
<div class="sig"><div>Customer signature</div><div>for ${esc(company.name)}</div></div>
<div class="foot">This is a Computer Generated Sheet</div>
</div></body></html>`;
}
