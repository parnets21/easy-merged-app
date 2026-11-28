import {
  creatorTypeOf, catalogForMode, productStats, applyProductFilters, buildFilterOptions,
  EMPTY_PRODUCT_FILTERS, activeFilterCount, canManageProduct, productRowActions, bulkActions,
  onlyPlatformProducts, productSheetText, uniqOpts,
} from '../src/utils/productLogic';

const own = (over) => ({ _id: over.code, name: over.code, is_active: true, ...over });

const P = [
  own({ code: 'A1', created_by_type: 'Admin', size: '600x600', finish: 'Glossy', brand_id: { _id: 'b1', name: 'Kajaria' }, category_id: { _id: 'c1', name: 'Floor' } }),
  own({ code: 'W1', created_by_type: 'Wholesaler', size: '800x800', finish: 'Matte', is_active: false, brand_id: 'b2', brand_name: 'Somany', category_id: 'c1', category_name: 'Floor' }),
  own({ code: 'R1', created_by_type: 'Retailer', company_id: { _id: 'co1', name: 'Shree Tiles', company_code: 'RT-1' }, brand_id: { _id: 'b1', name: 'Kajaria' } }),
  own({ code: 'RPD-7' }), // legacy retailer prefix, no created_by_type
  own({ code: 'U1' }),    // unknown creator
];

describe('creatorTypeOf', () => {
  it('prefers created_by_type, then creator role, then company type, then RPD prefix', () => {
    expect(creatorTypeOf({ created_by_type: 'Admin' })).toBe('Admin');
    expect(creatorTypeOf({ created_by: { role: 'Retailer Owner' } })).toBe('Retailer');
    expect(creatorTypeOf({ created_by: { role: 'Wholesaler' } })).toBe('Wholesaler');
    expect(creatorTypeOf({ company_id: { biz_type: 'Wholesaler' } })).toBe('Wholesaler');
    expect(creatorTypeOf({ code: 'rpd-1' })).toBe('Retailer');
    expect(creatorTypeOf({ code: 'PRD-1' })).toBe('Unknown'); // PRD- must not imply Admin
  });
});

describe('catalogForMode (Product List vs Partner Products)', () => {
  it('admin mode excludes Wholesaler/Retailer products', () => {
    expect(catalogForMode(P, 'admin').map((p) => p.code)).toEqual(['A1', 'U1']);
  });
  it('external mode keeps only Wholesaler/Retailer products and appends granted ones', () => {
    const granted = [{ _id: 'g1', code: 'G1', is_platform_product: true }];
    expect(catalogForMode(P, 'external', granted).map((p) => p.code)).toEqual(['W1', 'R1', 'RPD-7', 'G1']);
    expect(catalogForMode(P, 'admin', granted)).toHaveLength(2); // granted ignored in admin mode
  });
  it('onlyPlatformProducts keeps shared catalogue items', () => {
    expect(onlyPlatformProducts([{ is_platform_product: true }, {}, null])).toHaveLength(1);
  });
});

describe('stats and filters', () => {
  it('counts total / active / discontinued', () => {
    expect(productStats(P)).toEqual({ total: 5, active: 4, discontinued: 1 });
  });

  it('applies status, brand, size and search like the web', () => {
    expect(applyProductFilters(P, { ...EMPTY_PRODUCT_FILTERS, status: 'discontinued' }).map((p) => p.code)).toEqual(['W1']);
    expect(applyProductFilters(P, { ...EMPTY_PRODUCT_FILTERS, status: 'active' })).toHaveLength(4);
    expect(applyProductFilters(P, { ...EMPTY_PRODUCT_FILTERS, brand: 'b1' }).map((p) => p.code)).toEqual(['A1', 'R1']);
    expect(applyProductFilters(P, { ...EMPTY_PRODUCT_FILTERS, size: '600X600' }).map((p) => p.code)).toEqual(['A1']);
    expect(applyProductFilters(P, { ...EMPTY_PRODUCT_FILTERS, search: 'shree' }).map((p) => p.code)).toEqual(['R1']); // owner name
    expect(applyProductFilters(P, { ...EMPTY_PRODUCT_FILTERS, search: 'somany' }).map((p) => p.code)).toEqual(['W1']); // brand_name
  });

  it('filters by owner and warehouse in external mode', () => {
    const list = [
      own({ code: 'X', company_id: { _id: 'o1' }, warehouses: [{ _id: 'w1' }] }),
      own({ code: 'Y', company_id: 'o2', warehouses: [{ _id: 'w2' }] }),
    ];
    expect(applyProductFilters(list, { ...EMPTY_PRODUCT_FILTERS, owner: 'o2' }).map((p) => p.code)).toEqual(['Y']);
    expect(applyProductFilters(list, { ...EMPTY_PRODUCT_FILTERS, warehouse: 'w1' }).map((p) => p.code)).toEqual(['X']);
  });

  it('counts only active filter keys (not search)', () => {
    expect(activeFilterCount({ ...EMPTY_PRODUCT_FILTERS, search: 'x', brand: 'b1', size: '60' })).toBe(2);
  });

  it('builds de-duplicated, sorted option lists from the products themselves', () => {
    const o = buildFilterOptions(catalogForMode(P, 'external'), { mode: 'external' });
    expect(o.ownerOpts).toEqual([{ value: 'co1', label: 'Shree Tiles (RT-1)' }]);
    expect(o.brandOpts.map((b) => b.label)).toEqual(['Kajaria', 'Somany']);
    expect(o.catOpts).toEqual([{ value: 'c1', label: 'Floor' }]);
    expect(o.sizes).toEqual(['800x800']);
  });

  it('narrows brand options to the chosen owner', () => {
    const o = buildFilterOptions(catalogForMode(P, 'external'), { mode: 'external', owner: 'co1' });
    expect(o.brandOpts.map((b) => b.label)).toEqual(['Kajaria']);
  });

  it('uniqOpts drops blanks and duplicates', () => {
    expect(uniqOpts([{ value: '', label: 'x' }, { value: 'a', label: 'B' }, { value: 'a', label: 'B' }, { value: 'c', label: 'A' }]))
      .toEqual([{ value: 'c', label: 'A' }, { value: 'a', label: 'B' }]);
  });
});

describe('permissions on rows and bulk bar', () => {
  const full = { create: true, edit: true, delete: true, export: true };
  const viewOnly = { create: false, edit: false, delete: false, export: false };

  it('platform (shared) products are never manageable', () => {
    expect(canManageProduct({ is_platform_product: true })).toBe(false);
    expect(canManageProduct({ _id: 'x' })).toBe(true);
    expect(canManageProduct({ company_id: 'a' }, { isSuperAdmin: true, companyId: 'b' })).toBe(false);
    expect(canManageProduct({ company_id: { _id: 'b' } }, { isSuperAdmin: true, companyId: 'b' })).toBe(true);
  });

  it('shows edit / toggle only with edit permission outside external mode', () => {
    const a = productRowActions({ is_active: true }, { mode: 'admin', perms: full });
    expect(a).toMatchObject({ edit: true, discontinue: true, continue: false, download: true });
    const b = productRowActions({ is_active: false }, { mode: 'admin', perms: full });
    expect(b).toMatchObject({ discontinue: false, continue: true });
    expect(productRowActions({}, { mode: 'admin', perms: viewOnly })).toMatchObject({ edit: false, toggleStatus: false, download: false, view: true });
    expect(productRowActions({}, { mode: 'external', perms: full })).toMatchObject({ edit: false, toggleStatus: false, discontinue: false });
  });

  it('bulk bar: external mode has no bulk actions; delete needs delete permission', () => {
    expect(bulkActions({ mode: 'external', perms: full })).toEqual({ discontinue: false, delete: false });
    expect(bulkActions({ mode: 'admin', perms: { edit: true, delete: false } })).toEqual({ discontinue: true, delete: false });
  });
});

describe('productSheetText', () => {
  it('lists only filled fields', () => {
    const t = productSheetText({ name: 'Tile', code: 'T1', mrp: 100, is_active: false, brand_id: { name: 'Kaj' } });
    expect(t).toContain('Product: Tile');
    expect(t).toContain('Brand: Kaj');
    expect(t).toContain('MRP: Rs 100');
    expect(t).toContain('Status: Discontinued');
    expect(t).not.toContain('Finish');
  });
});
