import { MODULES, MENU } from '../src/config/modules';
import { unwrapList } from '../src/services/moduleService';

describe('module registry', () => {
  it('every menu entry points to a defined module or a named screen', () => {
    MENU.forEach(sec => sec.items.forEach(it => {
      if (it.module) expect(MODULES[it.module]).toBeDefined();
      else expect(typeof it.screen).toBe('string');
    }));
  });

  it('every module has list + title helpers and valid form definitions', () => {
    Object.values(MODULES).forEach(m => {
      expect(typeof m.list.path).toBe('function');
      expect(typeof m.titleOf).toBe('function');
      (m.fields || []).forEach(f => {
        expect(f.key && f.label).toBeTruthy();
        if (f.type === 'select') expect(f.options.length).toBeGreaterThan(0);
        if (f.type === 'items') expect(f.item.length).toBeGreaterThan(0);
        if (f.type === 'lookup') expect(typeof f.lookup.label).toBe('function');
      });
      if (m.create) expect(typeof m.create.path).toBe('function');
    });
  });

  it('branches use the company-scoped endpoint like the web', () => {
    expect(MODULES.branches.list.path({ company_id: 'c1' })).toBe('/companies/c1/branches');
  });

  it('quotation totals match the web calculation', () => {
    const out = MODULES.quotations.transform({
      freight_charges: 100,
      items: [{ qty: 2, rate: 100, disc: 10, gst_percent: 18 }],
    });
    expect(out.subtotal).toBe(180);
    expect(out.gst_amount).toBe(32.4);
    expect(out.grand_total).toBe(312.4);
  });
});

describe('unwrapList', () => {
  it('handles arrays, keyed arrays and empty responses', () => {
    expect(unwrapList({ data: [1, 2] })).toEqual([1, 2]);
    expect(unwrapList({ data: { suppliers: [1], pagination: { total: 1 } } })).toEqual([1]);
    expect(unwrapList({ data: { pagination: {} } })).toEqual([]);
    expect(unwrapList(null)).toEqual([]);
  });
});
