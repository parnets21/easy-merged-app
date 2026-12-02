// src/utils/sampleBillHtml.js
//
// Printable A4 documents for Sample Management.
//   Issued sample    -> "Sample Bill": the backend's document (GET /inventory/samples/:id/bill,
//                       same builder as the web) laid out like the Tax Invoice, on A4.
//   Supplier sample  -> "Supplier Sample Receipt": the stored sample (GET /inventory/samples/:id)
//                       laid out on A4. The backend makes bills for issued samples only.
// Nothing here creates or changes a sample; all figures come from the backend.
import { buildTaxInvoiceHtml, dmy } from './taxInvoiceHtml';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyText = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000);

export const A4_PAGE = { width: 595, height: 842 };

/** Sample Bill of an issued sample (backend document) on A4. */
export const buildSampleBillHtml = (doc) => buildTaxInvoiceHtml(doc, { paper: 'a4' });

const COMPANY_ADDRESS_KEYS = ['address', 'city', 'state', 'pin_code'];

/**
 * Receipt of a supplier (inward) sample.
 * @param {object} sample   GET /inventory/samples/:id  (includes `totals`)
 * @param {object} company  GET /profile -> company (letterhead only)
 */
export function buildSupplierSampleHtml(sample = {}, company = {}) {
  const items = sample.items || [];
  const rows = items.map((it, i) => {
    const cost = Number(it.cost) || 0;
    const qty = Number(it.qty) || 0;
    return `<tr><td class="c">${i + 1}</td><td>${esc(it.product_name)}${it.product_code ? `<div class="s">${esc(it.product_code)}</div>` : ''}</td>
      <td class="r">${qtyText(qty)}</td><td class="c">${esc(it.unit || '')}</td><td class="r">${cost ? money(cost) : '-'}</td><td class="r">${cost ? money(qty * cost) : '-'}</td></tr>`;
  }).join('');
  const total = sample.totals?.cost ?? items.reduce((a, it) => a + (Number(it.qty) || 0) * (Number(it.cost) || 0), 0);
  const totalQty = sample.totals?.qty ?? items.reduce((a, it) => a + (Number(it.qty) || 0), 0);
  const addr = COMPANY_ADDRESS_KEYS.map(k => company[k]).filter(Boolean).join(', ');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(sample.sample_no || 'Supplier Sample')}</title>
<style>
@page{size:A4;margin:0}
html,body{margin:0;background:#fff}
.p{width:595pt;min-height:842pt;box-sizing:border-box;padding:28pt 30pt;font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#000}
.t{text-align:center;font-weight:700;font-size:13pt;margin-bottom:8pt}
.box{border:.75pt solid #000}
.hd{padding:6pt 8pt;border-bottom:.75pt solid #000}
.hd .n{font-weight:700;font-size:12pt}
.grid{display:flex;border-bottom:.75pt solid #000}
.grid>div{flex:1;padding:6pt 8pt}
.grid>div+div{border-left:.75pt solid #000}
.l{font-size:8.5pt;color:#444}
.v{font-weight:700;margin-bottom:4pt}
table{width:100%;border-collapse:collapse}
th,td{border:.75pt solid #000;padding:4pt 5pt;vertical-align:top;font-size:9.5pt}
th{background:#efefef;font-weight:700}
.c{text-align:center}.r{text-align:right}.s{font-size:8pt;color:#555}
tr.tot td{font-weight:700;background:#f6f6f6}
.ft{padding:8pt;font-size:9pt;border-top:.75pt solid #000;min-height:60pt}
.sig{display:flex;justify-content:space-between;margin-top:46pt}
.sig div{border-top:.75pt solid #000;padding-top:3pt;width:42%;text-align:center;font-size:9pt}
.foot{text-align:center;font-size:8pt;margin-top:8pt}
</style></head><body><div class="p">
<div class="t">Supplier Sample Receipt</div>
<div class="box">
  <div class="hd"><div class="n">${esc(company.name)}</div>
    ${addr ? `<div>${esc(addr)}</div>` : ''}
    ${company.gst_number ? `<div>GSTIN/UIN: ${esc(company.gst_number)}</div>` : ''}
    ${company.mobile ? `<div>Ph: ${esc(company.mobile)}</div>` : ''}
  </div>
  <div class="grid">
    <div><div class="l">Sample No.</div><div class="v">${esc(sample.sample_no)}</div>
      <div class="l">Received on</div><div class="v">${esc(dmy(sample.received_date || sample.created_at))}</div>
      <div class="l">Status</div><div class="v">${esc(sample.status)}</div></div>
    <div><div class="l">Received from (Supplier)</div><div class="v">${esc(sample.supplier_name)}</div>
      ${sample.contact_number ? `<div class="l">Contact</div><div class="v">${esc(sample.contact_number)}</div>` : ''}
      ${sample.accounting ? `<div class="l">Accounting</div><div class="v">${esc(sample.accounting)}</div>` : ''}</div>
  </div>
  <table>
    <thead><tr><th style="width:26pt">Sl</th><th>Product</th><th style="width:60pt">Qty</th><th style="width:50pt">Unit</th><th style="width:70pt">Cost (Rs.)</th><th style="width:80pt">Amount (Rs.)</th></tr></thead>
    <tbody>${rows}
      <tr class="tot"><td></td><td class="r">Total</td><td class="r">${qtyText(totalQty)}</td><td></td><td></td><td class="r">${money(total)}</td></tr>
    </tbody>
  </table>
  <div class="ft">${sample.remarks ? `<b>Remarks:</b> ${esc(sample.remarks)}<br>` : ''}Goods received from the supplier as samples. Cost shown is the supplier's declared value.
    <div class="sig"><div>Received by</div><div>for ${esc(company.name)}</div></div></div>
</div>
<div class="foot">This is a Computer Generated Receipt</div>
</div></body></html>`;
}
