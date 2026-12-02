/**
 * Feature 2 - Sample Management: Print Bill.
 * The bill document comes from the backend (GET /inventory/samples/:id/bill, built by
 * utils/sampleBill.js); the app only lays it out on A4. Printing never creates a sample.
 */
import React from 'react';
import { Alert } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('../src/hooks/useAuth', () => () => ({ user: { _id: 'u1', role: 'Company Owner' } }));
const mockApi = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() };
jest.mock('../src/services/api', () => ({ __esModule: true, default: mockApi, BASE_URL: 'https://x.test/api' }));
const mockShare = jest.fn(() => Promise.resolve('/tmp/x.pdf'));
jest.mock('../src/utils/pdfShare', () => ({ htmlToPdfAndShare: (...a) => mockShare(...a) }));

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)); });
const textOf = (n) => (typeof n === 'string' ? n : (!n || !n.children ? '' : n.children.map(textOf).join('')));
const allText = (r) => textOf({ children: [].concat(r.toJSON() || []) });
const mounted = [];
const mount = (el) => { const r = ReactTestRenderer.create(el); mounted.push(r); return r; };
afterEach(async () => { await act(async () => { while (mounted.length) mounted.pop().unmount(); }); });
function press(root, label) {
  const texts = root.root.findAll(n => n.type === 'Text' && textOf(n) === label);
  if (!texts.length) throw new Error(`No text "${label}"`);
  let n = texts[0];
  while (n && typeof n.props.onPress !== 'function') n = n.parent;
  return act(async () => { await n.props.onPress(); });
}
const nav = () => ({ navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => {}) });

// What buildSampleBill() returns for an issued sample (shape of the Tax Invoice document).
const BILL_DOC = {
  title: 'Sample Bill',
  labels: { invoice_no: 'Bill No.', reference: 'OC No.' },
  header: { invoice_no: 'SMP-0003', date: '2026-02-10', reference_no: 'OC-77', other_references: '', terms_of_delivery: 'Sample - return by 20/2/2026' },
  seller: { name: 'Ezy Tiles Pvt Ltd', address: '12 MG Road, Pune', gstin: '27ABCDE1234F1Z5', state_name: 'Maharashtra', state_code: '27' },
  consignee: { name: 'Shree Interiors', address: 'Baner, Pune' },
  buyer: { name: 'Shree Interiors', address: 'Baner, Pune', gstin: '27AAAAA0000A1Z5' },
  items: [{ sl: 1, description: 'Glossy Ivory 600x600 (OC: OC-77)', hsn: '6907', part_no: '', qty_text: '4 Box', rate_incl: 1180, rate: 1000, per: 'Box', disc: 0, amount: 4000 }],
  tax_lines: [{ label: 'CGST', amount: 360 }, { label: 'SGST', amount: 360 }],
  total: 4720, total_qty: '4 Box', total_words: 'INR Four Thousand Seven Hundred Twenty Only', intra: true,
  hsn_summary: [{ hsn: '6907', taxable: 4000, cgst_rate: 9, cgst: 360, sgst_rate: 9, sgst: 360, total_tax: 720 }], hsn_totals: { taxable: 4000, cgst: 360, sgst: 360, total_tax: 720 },
  tax_words: 'INR Seven Hundred Twenty Only', declaration: 'Goods sent as samples.', signatory_for: 'Ezy Tiles Pvt Ltd', footer: 'This is a Computer Generated Bill',
};
const OUTWARD = { _id: 's1', sample_no: 'SMP-0003', direction: 'Outward', status: 'Issued', issued_to: 'Shree Interiors' };
const INWARD = {
  _id: 's2', sample_no: 'SSP-0001', direction: 'Inward', status: 'Approved', supplier_name: 'Kajaria Ltd', contact_number: '9876543210', received_date: '2026-02-01',
  items: [{ _id: 'i1', product_name: 'Matt Grey', qty: 2, unit: 'Box', cost: 500 }, { _id: 'i2', product_name: 'Floor <Beige>', qty: 1, unit: 'Pcs', cost: 0 }],
  totals: { qty: 3, cost: 1000 }, remarks: 'For showroom',
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

describe('sample bill layout (A4)', () => {
  const { buildSampleBillHtml, buildSupplierSampleHtml, A4_PAGE } = require('../src/utils/sampleBillHtml');
  const { buildTaxInvoiceHtml } = require('../src/utils/taxInvoiceHtml');

  it('uses the backend document and prints it on A4, not US Letter', () => {
    const html = buildSampleBillHtml(BILL_DOC);
    expect(html).toContain('@page{size:A4;margin:0}');
    expect(html).toContain('width:595pt');
    expect(A4_PAGE).toEqual({ width: 595, height: 842 });
    // company, sample number, date, customer, product, qty/unit, rate, amount, total
    for (const needle of ['Ezy Tiles Pvt Ltd', '27ABCDE1234F1Z5', 'Sample Bill', 'Bill No.', 'SMP-0003', '10-Feb-26', 'Shree Interiors',
      'Glossy Ivory 600x600 (OC: OC-77)', '4 Box', '1,000.00', '4,000.00', '4,720.00', 'Four Thousand Seven Hundred Twenty']) {
      expect(html).toContain(needle);
    }
  });
  it('leaves the invoice layout (US Letter) unchanged', () => {
    const html = buildTaxInvoiceHtml(BILL_DOC);
    expect(html).not.toContain('size:A4');
    expect(html).toContain('width:612pt');
  });
  it('lays out a supplier sample receipt with the stored data and the backend total, escaping text', () => {
    const html = buildSupplierSampleHtml(INWARD, { name: 'Ezy Tiles Pvt Ltd', address: '12 MG Road', city: 'Pune', gst_number: '27ABCDE1234F1Z5', mobile: '9000000000' });
    expect(html).toContain('size:A4');
    for (const needle of ['Supplier Sample Receipt', 'SSP-0001', 'Kajaria Ltd', '9876543210', 'Matt Grey', '1,000.00', 'For showroom', '27ABCDE1234F1Z5']) {
      expect(html).toContain(needle);
    }
    expect(html).toContain('Floor &lt;Beige&gt;');
    expect(html).not.toContain('<Beige>');
  });
});

describe('SampleBillScreen', () => {
  const Screen = require('../src/screens/inventory/SampleBillScreen').default;
  const render = async (id) => {
    let r;
    await act(async () => { r = mount(<Screen navigation={nav()} route={{ params: { sampleId: id } }} />); });
    await flush();
    return r;
  };

  it('issued sample: reads GET /samples/:id and /bill, shows the bill and shares an A4 PDF', async () => {
    mockApi.get.mockImplementation((path) => {
      if (path === '/inventory/samples/s1') return Promise.resolve({ data: OUTWARD });
      if (path === '/inventory/samples/s1/bill') return Promise.resolve({ data: { sample_id: 's1', document: BILL_DOC } });
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    const r = await render('s1');
    const t = allText(r);
    expect(t).toContain('Sample Bill');
    expect(t).toContain('SMP-0003');
    expect(t).toContain('Ezy Tiles Pvt Ltd');
    expect(t).toContain('Shree Interiors');
    await press(r, 'Print / Share Bill (PDF)');
    expect(mockShare).toHaveBeenCalledTimes(1);
    const [html, name, opts] = mockShare.mock.calls[0];
    expect(html).toContain('size:A4');
    expect(name).toBe('Sample-Bill-SMP-0003');
    expect(opts).toMatchObject({ width: 595, height: 842 });
  });

  it('never creates or changes a sample while printing', async () => {
    mockApi.get.mockImplementation((path) => (path.endsWith('/bill')
      ? Promise.resolve({ data: { document: BILL_DOC } }) : Promise.resolve({ data: OUTWARD })));
    const r = await render('s1');
    await press(r, 'Print / Share Bill (PDF)');
    expect(mockApi.post).not.toHaveBeenCalled();
    expect(mockApi.put).not.toHaveBeenCalled();
    expect(mockApi.patch).not.toHaveBeenCalled();
    expect(mockApi.delete).not.toHaveBeenCalled();
  });

  it('supplier sample: builds the receipt from the stored sample and the company profile', async () => {
    mockApi.get.mockImplementation((path) => {
      if (path === '/inventory/samples/s2') return Promise.resolve({ data: INWARD });
      if (path === '/profile') return Promise.resolve({ data: { company: { name: 'Ezy Tiles Pvt Ltd', gst_number: '27ABCDE1234F1Z5' } } });
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    const r = await render('s2');
    expect(allText(r)).toContain('Supplier Sample Receipt');
    expect(mockApi.get).not.toHaveBeenCalledWith('/inventory/samples/s2/bill');
    await press(r, 'Print / Share Bill (PDF)');
    const [html, name] = mockShare.mock.calls[0];
    expect(html).toContain('Kajaria Ltd');
    expect(html).toContain('Ezy Tiles Pvt Ltd');
    expect(name).toBe('Supplier-Sample-SSP-0001');
  });

  it('shows the backend error and a retry when the bill cannot be built', async () => {
    mockApi.get.mockImplementation((path) => (path.endsWith('/bill')
      ? Promise.reject(Object.assign(new Error('Bills are made for issued samples only.'), { status: 400 })) : Promise.resolve({ data: OUTWARD })));
    const r = await render('s1');
    expect(allText(r)).toContain('Bills are made for issued samples only.');
    expect(allText(r)).toContain('Retry');
    expect(mockShare).not.toHaveBeenCalled();
  });

  it('reports a PDF failure instead of failing silently', async () => {
    mockApi.get.mockImplementation((path) => (path.endsWith('/bill')
      ? Promise.resolve({ data: { document: BILL_DOC } }) : Promise.resolve({ data: OUTWARD })));
    mockShare.mockRejectedValueOnce(new Error('PDF engine failed'));
    const r = await render('s1');
    await press(r, 'Print / Share Bill (PDF)');
    expect(Alert.alert).toHaveBeenCalledWith('Could not create the PDF', 'PDF engine failed');
  });
});

describe('Sample Management config', () => {
  const { MODULES } = require('../src/config/modules');
  it('offers Print Bill on the sample detail and opens the SampleBill screen with the sample id', () => {
    const link = MODULES.samples.detailLinks.find(l => l.label === 'Print Bill');
    expect(link).toBeTruthy();
    expect(link.screen).toBe('SampleBill');
    expect(link.params({ _id: 's1' })).toEqual({ sampleId: 's1' });
    expect(link.when({ _id: 's1', status: 'Issued' })).toBe(true);
    expect(link.when({ _id: 's9', status: 'Rejected' })).toBe(false);
  });
  it('supplier and issue forms detail through the same samples module (so both get Print Bill)', () => {
    expect(MODULES.sampleIssue.detailModule).toBe('samples');
    expect(MODULES.sampleSupplier.detailModule).toBe('samples');
  });
});
