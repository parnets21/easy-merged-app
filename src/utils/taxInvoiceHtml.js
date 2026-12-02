// src/utils/taxInvoiceHtml.js
//
// The printed customer bill, laid out exactly like the web "Tax Invoice"
// (US-Letter page, seller / consignee / buyer block, invoice-detail grid, item
// table with CGST / SGST or IGST, amount in words, HSN-wise tax summary,
// declaration and signatory). All numbers come from the backend document
// (GET /invoices/:id/tax-invoice); this only lays them out.
const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dmy = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return `${String(d.getDate()).padStart(2, '0')}-${MONTHS[d.getMonth()]}-${String(d.getFullYear()).slice(2)}`;
};
const pct = (n) => `${Number(n)}%`;

export const TAX_INVOICE_CSS = `
@page{size:letter;margin:0}
html,body{margin:0;background:#fff}
.tinv{width:612pt;min-height:792pt;box-sizing:border-box;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif;font-size:10pt;line-height:9.6pt;padding:0 34.5pt 0 30pt;position:relative}
.tinv *{box-sizing:border-box}
.tinv .ttl{text-align:center;font-weight:700;font-size:10.5pt;padding:14pt 0 5pt;line-height:11pt}
.tinv .box{border:.75pt solid #000}
.tinv .top{display:flex;min-height:201pt}
.tinv .left{width:319pt;border-right:.75pt solid #000}
.tinv .party{padding:2pt 3pt 2pt}
.tinv .party>div:not(.kv){max-width:300pt;white-space:pre-line;line-height:9.8pt}
.tinv .party .lbl{margin-bottom:1.5pt}
.tinv .party+.party{border-top:.75pt solid #000}
.tinv .lbl{font-size:9pt}
.tinv .b{font-weight:700}
.tinv .kv{display:flex}.tinv .kv span:first-child{width:74.4pt;flex:none}
.tinv .right{flex:1;display:flex;flex-wrap:wrap;align-content:flex-start}
.tinv .cell{width:50%;min-height:21.5pt;padding:1.5pt 3pt 1pt;border-bottom:.75pt solid #000;overflow:hidden}
.tinv .cell.l{border-right:.75pt solid #000}
.tinv .cell .lbl{display:block;line-height:10pt}
.tinv .cell .v{display:block;font-weight:700;line-height:11pt;word-break:break-word}
.tinv .cell.wide{width:100%;border-bottom:0;min-height:50pt}
.tinv table{border-collapse:collapse;width:100%;table-layout:fixed}
.tinv th,.tinv td{font-family:inherit;white-space:normal}
.tinv u{text-decoration:underline}
.tinv .items{border-top:.75pt solid #000}
.tinv .items th{font-weight:400;font-size:9pt;line-height:10pt;border-right:.75pt solid #000;border-bottom:.75pt solid #000;padding:1pt 2pt;text-align:center;vertical-align:top;height:20.5pt}
.tinv .items th:last-child,.tinv .items td:last-child{border-right:0}
.tinv .items th small{display:block;font-size:7.3pt;line-height:8pt}
.tinv .items td{border-right:.75pt solid #000;padding:1.5pt 2pt;overflow:hidden;vertical-align:top;font-size:9pt;line-height:10pt}
.tinv .items tr.it{background:#efefef}
.tinv .items tr.it td.desc{font-weight:700;font-size:8.7pt;padding-left:2pt}
.tinv .items td.r{text-align:right}
.tinv .items td.per{text-align:center;font-size:7.2pt;padding-left:1pt;padding-right:1pt}
.tinv .items tr.tx{background:#efefef}
.tinv .items tr.tx td{font-size:10pt;font-weight:700;padding-top:.5pt;padding-bottom:.5pt;line-height:10.5pt}
.tinv .items tr.tx td.desc{text-align:right;font-style:italic;padding-right:3pt}
.tinv .items tr.gap td{height:18pt}
.tinv .items tr.fill td{height:90pt}
.tinv .items tr.tot td{border-top:.75pt solid #000;border-bottom:.75pt solid #000;font-weight:700;height:12.5pt;padding-top:.5pt;padding-bottom:.5pt}
.tinv .items tr.tot td.desc{font-weight:400;text-align:right;font-size:8.9pt}
.tinv .amt-big{font-size:11.4pt}
.tinv .words{padding:1.5pt 3pt 2pt}
.tinv .words .row{display:flex;justify-content:space-between;font-size:7.6pt;line-height:10pt}
.tinv .words .eoe{font-size:9pt;font-style:italic}
.tinv .words .big{font-size:10pt;font-weight:700;line-height:12pt}
.tinv .hsn{border-top:.75pt solid #000}
.tinv .hsn th,.tinv .hsn td{border:.75pt solid #000;font-size:9pt;line-height:9.5pt;padding:0 2pt;font-weight:400}
.tinv .hsn th{text-align:center}
.tinv .hsn td{text-align:right;border-top:0;border-bottom:0}
.tinv .hsn td.h{text-align:left}
.tinv .hsn tr.last td{border-bottom:.75pt solid #000}
.tinv .hsn tr.sum td{font-weight:700}
.tinv .hsn th:first-child,.tinv .hsn td:first-child{border-left:0}
.tinv .hsn th:last-child,.tinv .hsn td:last-child{border-right:0}
.tinv .taxwords{display:flex;gap:6pt;align-items:baseline;padding:1.5pt 3pt;font-size:7.6pt}
.tinv .taxwords b{font-size:9.9pt}
.tinv .bottom{display:flex;min-height:36pt;border-top:.75pt solid #000}
.tinv .decl{width:274pt;padding:1pt 3pt;font-size:9pt;line-height:9.6pt}
.tinv .decl u{font-size:7.6pt}
.tinv .sig{flex:1;border-left:.75pt solid #000;padding:1.5pt 3pt;display:flex;flex-direction:column;justify-content:space-between;text-align:right;font-size:7.6pt}
.tinv .foot{text-align:center;font-size:7.6pt;padding:6pt 0 10pt}
`;

const party = (label, p = {}) => `
  <div class="party">
    ${label ? `<div class="lbl">${esc(label)}</div>` : ''}
    <div class="b">${esc(p.name)}</div>
    <div>${esc(p.address)}</div>
    ${p.gstin ? `<div class="kv"><span>GSTIN/UIN</span><span>: ${esc(p.gstin)}</span></div>` : ''}
    ${p.state_name ? `<div class="kv"><span>State Name</span><span>: ${esc(p.state_name)}${p.state_code ? `, Code : ${esc(p.state_code)}` : ''}</span></div>` : ''}
  </div>`;

const cell = (label, value, { left = false, wide = false } = {}) => `
  <div class="cell${left ? ' l' : ''}${wide ? ' wide' : ''}"><span class="lbl">${esc(label)}</span><span class="v">${esc(value)}</span></div>`;

/**
 * A4 paper override. The layout is built from fixed-width columns (547.5pt of content);
 * A4 is 595pt wide, so with 24pt / 23.5pt side padding the content area is the same.
 */
export const A4_CSS = `@page{size:A4;margin:0}.tinv{width:595pt;min-height:842pt;padding:0 23.5pt 0 24pt}`;

/** Full standalone HTML page for the tax invoice document. opts.paper = 'a4' prints on A4 instead of US Letter. */
export function buildTaxInvoiceHtml(d, opts = {}) {
  const h = d.header || {};
  const s = d.seller || {};
  const intra = d.intra;
  const refText = h.reference_no ? `${h.reference_no} dt. ${dmy(h.reference_date || h.date)}` : '';
  const orderDate = h.buyers_order_no ? dmy(h.buyers_order_date || h.date) : dmy(h.buyers_order_date);

  const itemRows = (d.items || []).map(it => `
    <tr class="it">
      <td class="r">${esc(it.sl)}</td><td class="desc">${esc(it.description)}</td><td>${esc(it.hsn)}</td><td>${esc(it.part_no)}</td>
      <td class="r b">${esc(it.qty_text)}</td><td class="r">${money(it.rate_incl)}</td><td class="r">${money(it.rate)}</td>
      <td class="per">${esc(it.per)}</td><td class="r">${it.disc ? money(it.disc) : ''}</td><td class="r b" style="font-size:10pt">${money(it.amount)}</td>
    </tr>`).join('');
  const taxRows = (d.tax_lines || []).map(t => `
    <tr class="tx"><td></td><td class="desc">${esc(t.label)}</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td class="r">${money(t.amount)}</td></tr>`).join('');
  const hsnRows = (d.hsn_summary || []).map(g => `
    <tr><td class="h">${esc(g.hsn)}</td><td>${money(g.taxable)}</td>
    ${intra
    ? `<td>${pct(g.cgst_rate)}</td><td>${money(g.cgst)}</td><td>${pct(g.sgst_rate)}</td><td>${money(g.sgst)}</td>`
    : `<td>${pct(g.igst_rate)}</td><td>${money(g.igst)}</td>`}
    <td>${money(g.total_tax)}</td></tr>`).join('');
  const ht = d.hsn_totals || {};

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(h.invoice_no || 'Tax Invoice')}</title>
<style>${TAX_INVOICE_CSS}${opts.paper === 'a4' ? A4_CSS : ''}</style></head><body>
<div class="tinv">
  <div class="ttl">${esc(d.title || 'Tax Invoice')}</div>
  <div class="box">
    <div class="top">
      <div class="left">
        <div class="party" style="min-height:51pt">
          <div class="b">${esc(s.name)}</div><div>${esc(s.address)}</div>
          ${s.gstin ? `<div>GSTIN/UIN: ${esc(s.gstin)}</div>` : ''}
          ${s.state_name ? `<div>State Name : ${esc(s.state_name)}${s.state_code ? `, Code : ${esc(s.state_code)}` : ''}</div>` : ''}
        </div>
        ${party('Consignee (Ship to)', d.consignee)}
        ${party('Buyer (Bill to)', d.buyer)}
      </div>
      <div class="right">
        ${cell(d.labels?.invoice_no || 'Invoice No.', h.invoice_no, { left: true })}
        ${cell('Dated', dmy(h.date))}
        ${cell('Delivery Note', h.delivery_note, { left: true })}
        ${cell('Mode/Terms of Payment', h.mode_of_payment)}
        ${cell(d.labels?.reference || 'Reference No. & Date.', refText, { left: true })}
        ${cell('Other References', h.other_references)}
        ${cell("Buyer's Order No.", h.buyers_order_no, { left: true })}
        ${cell('Dated', orderDate)}
        ${cell('Dispatch Doc No.', h.dispatch_doc_no, { left: true })}
        ${cell('Delivery Note Date', dmy(h.delivery_note_date))}
        ${cell('Dispatched through', h.dispatched_through, { left: true })}
        ${cell('Destination', h.destination)}
        ${cell('Bill of Lading/LR-RR No.', h.bill_of_lading, { left: true })}
        ${cell('Motor Vehicle No.', h.vehicle_no)}
        ${cell('Terms of Delivery', h.terms_of_delivery, { wide: true })}
      </div>
    </div>
    <table class="items">
      <colgroup><col style="width:14pt"><col style="width:168pt"><col style="width:46pt"><col style="width:40pt"><col style="width:62pt"><col style="width:45pt"><col style="width:47pt"><col style="width:25pt"><col style="width:31pt"><col></colgroup>
      <thead><tr><th>Sl<small>No.</small></th><th>Description of Goods</th><th>HSN/SAC</th><th>Part No.</th><th>Quantity</th><th>Rate<small>(Incl. of Tax)</small></th><th>Rate</th><th>per</th><th>Disc. %</th><th>Amount</th></tr></thead>
      <tbody>
        ${itemRows}
        <tr class="gap"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
        ${taxRows}
        <tr class="fill"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
        <tr class="tot"><td></td><td class="desc">Total</td><td></td><td></td><td class="r">${esc(d.total_qty)}</td><td></td><td></td><td></td><td></td><td class="r amt-big">₹ ${money(d.total)}</td></tr>
      </tbody>
    </table>
    <div class="words"><div class="row"><span>Amount Chargeable (in words)</span><span class="eoe">E. &amp; O.E</span></div><div class="big">${esc(d.total_words)}</div></div>
    <table class="hsn">
      <colgroup><col style="width:282pt"><col style="width:50pt">${intra ? '<col style="width:30.5pt"><col style="width:48.5pt"><col style="width:31pt"><col style="width:50pt">' : '<col style="width:60pt"><col style="width:60pt">'}<col></colgroup>
      <thead>
        <tr><th rowspan="2">HSN/SAC</th><th rowspan="2">Taxable<br>Value</th>${intra ? '<th colspan="2">CGST</th><th colspan="2">SGST/UTGST</th>' : '<th colspan="2">IGST</th>'}<th rowspan="2">Total<br>Tax Amount</th></tr>
        <tr>${intra ? '<th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th>' : '<th>Rate</th><th>Amount</th>'}</tr>
      </thead>
      <tbody>
        ${hsnRows}
        <tr class="last sum"><td style="text-align:right">Total</td><td>${money(ht.taxable)}</td>${intra ? `<td></td><td>${money(ht.cgst)}</td><td></td><td>${money(ht.sgst)}</td>` : `<td></td><td>${money(ht.igst)}</td>`}<td>${money(ht.total_tax)}</td></tr>
      </tbody>
    </table>
    <div class="taxwords"><span>Tax Amount (in words) :</span><b>${esc(d.tax_words)}</b></div>
    <div class="bottom"><div class="decl"><u>Declaration</u><br>${esc(d.declaration)}</div><div class="sig"><b>for ${esc(d.signatory_for)}</b><span>Authorised Signatory</span></div></div>
  </div>
  <div class="foot">${esc(d.footer)}</div>
</div></body></html>`;
}
