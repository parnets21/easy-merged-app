// src/utils/productLogic.js
//
// Pure product-list logic, ported 1:1 from the web app's
// EzyEnquiryCrm-frontend/src/pages/ProductManagement.jsx so the mobile
// "Product Management" and "Partner Products" screens split, filter and count
// products exactly as the web does. No React / RN imports: unit-testable.

/** Who created a product: 'Admin' | 'Wholesaler' | 'Retailer' | 'Unknown'. */
export function creatorTypeOf(product = {}) {
  if (product.created_by_type) return product.created_by_type;
  const creatorRole = String(product.created_by?.role || '').toLowerCase();
  if (creatorRole.includes('retail')) return 'Retailer';
  if (creatorRole.includes('whole')) return 'Wholesaler';
  if (creatorRole.includes('admin')) return 'Admin';
  const companyType = String(product.company_id?.biz_type || '').toLowerCase();
  if (companyType.includes('retail')) return 'Retailer';
  if (companyType.includes('whole')) return 'Wholesaler';
  // RPD- is a reliable Retailer-app legacy prefix. PRD- is shared by Admin and
  // Wholesaler flows, so it must never be used to infer Admin.
  if (String(product.code || '').toUpperCase().startsWith('RPD-')) return 'Retailer';
  return 'Unknown';
}

export function creatorLabelOf(product = {}) {
  const type = creatorTypeOf(product);
  const name = String(product.created_by?.name || '').trim();
  return name ? `${type} · ${name}` : type;
}

export const idOf = (p) => String(p?._id || p?.id || '');

/** Owner company id of a product (populated object or plain id). */
export const ownerIdOf = (p) => String(p?.company_id?._id || p?.company_id || '');

/**
 * Split the catalogue exactly like the web page:
 *   mode 'admin'    -> products NOT created by a Wholesaler / Retailer
 *   mode 'external' -> products created by a Wholesaler / Retailer, plus the
 *                      platform products the Super Admin granted this company
 */
export function catalogForMode(products = [], mode = 'admin', granted = []) {
  const base = products.filter((p) => {
    const t = creatorTypeOf(p);
    const isExternal = t === 'Wholesaler' || t === 'Retailer';
    return mode === 'external' ? isExternal : !isExternal;
  });
  return mode === 'external' ? base.concat(granted) : base;
}

/** Granted platform products come from /products/for-select?include_shared=true. */
export function onlyPlatformProducts(list = []) {
  return list.filter((p) => p && p.is_platform_product);
}

/** Total / Active / Discontinued tiles. */
export function productStats(list = []) {
  return {
    total: list.length,
    active: list.filter((p) => p.is_active !== false).length,
    discontinued: list.filter((p) => p.is_active === false).length,
  };
}

/** De-duplicate {value,label} options, drop blanks, sort by label. */
export function uniqOpts(list = []) {
  const seen = new Map();
  list.forEach((o) => {
    if (o && o.value && o.label && !seen.has(o.value)) seen.set(o.value, o);
  });
  return [...seen.values()].sort((a, b) => String(a.label).localeCompare(String(b.label)));
}

const nameOfRef = (ref, fallback) => (ref && typeof ref === 'object' ? ref.name : '') || fallback || '';
const idOfRef = (ref) => String(ref?._id || ref || '');

/**
 * Dropdown options for the filter sheet. Mirrors the web: the options are built
 * from the listed products themselves (narrowed to the chosen owner in external
 * mode), so nothing offered returns an empty result.
 */
export function buildFilterOptions(catalog = [], { mode = 'admin', owner = '', category = '' } = {}) {
  const isExt = mode === 'external';
  const scoped = isExt && owner ? catalog.filter((p) => ownerIdOf(p) === owner) : catalog;

  const ownerOpts = isExt
    ? uniqOpts(catalog.map((p) => ({
        value: ownerIdOf(p),
        label: p.company_id?.name
          ? `${p.company_id.name}${p.company_id.company_code ? ` (${p.company_id.company_code})` : ''}`
          : (p.company_name || ''),
      })))
    : [];

  const brandOpts = uniqOpts(scoped.map((p) => ({
    value: idOfRef(p.brand_id),
    label: nameOfRef(p.brand_id, p.brand_name),
  })));
  const catOpts = uniqOpts(scoped.map((p) => ({
    value: idOfRef(p.category_id),
    label: nameOfRef(p.category_id, p.category_name),
  })));
  const subOpts = uniqOpts(
    scoped
      .filter((p) => !category || idOfRef(p.category_id) === category)
      .map((p) => ({
        value: idOfRef(p.sub_category_id),
        label: nameOfRef(p.sub_category_id, p.sub_category_name),
      })),
  );
  const warehouseOpts = isExt
    ? uniqOpts(scoped.flatMap((p) => (p.warehouses || []).map((w) => ({
        value: String(w._id), label: w.name || w.warehouse_code || '',
      }))))
    : [];

  const uniq = (key) => [...new Set(catalog.map((p) => p[key]).filter(Boolean))].sort();
  return {
    ownerOpts, brandOpts, catOpts, subOpts, warehouseOpts,
    sizes: uniq('size'), finishes: uniq('finish'), types: uniq('tile_type'), apps: uniq('application'),
  };
}

export const EMPTY_PRODUCT_FILTERS = {
  search: '', brand: '', cat: '', sub: '', status: '', size: '', finish: '', type: '', app: '', owner: '', warehouse: '',
};

export function activeFilterCount(f = {}) {
  return ['brand', 'cat', 'sub', 'status', 'size', 'finish', 'type', 'app', 'owner', 'warehouse']
    .filter((k) => f[k]).length;
}

/** Same predicate chain as the web `filtered` list. */
export function applyProductFilters(list = [], f = EMPTY_PRODUCT_FILTERS) {
  const q = String(f.search || '').toLowerCase();
  const eq = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
  return list.filter((p) => {
    const owner = p.company_id && typeof p.company_id === 'object'
      && (p.company_id.name || p.company_id.company_code) ? p.company_id : null;
    if (q && !(
      (p.name || '').toLowerCase().includes(q)
      || (p.code || '').toLowerCase().includes(q)
      || (p.brand_name || p.brand_id?.name || '').toLowerCase().includes(q)
      || (p.category_name || p.category_id?.name || '').toLowerCase().includes(q)
      || (owner?.name || '').toLowerCase().includes(q)
      || (owner?.company_code || '').toLowerCase().includes(q)
    )) return false;
    if (f.brand && idOfRef(p.brand_id) !== f.brand) return false;
    if (f.cat && idOfRef(p.category_id) !== f.cat) return false;
    if (f.sub && idOfRef(p.sub_category_id) !== f.sub) return false;
    if (f.status === 'active' && p.is_active === false) return false;
    if (f.status === 'discontinued' && p.is_active !== false) return false;
    if (f.status === 'hidden' && !(p.is_hidden === true || p.hidden === true || p.is_visible === false)) return false;
    if (f.size && !eq(p.size, f.size)) return false;
    if (f.finish && !eq(p.finish, f.finish)) return false;
    if (f.type && !eq(p.tile_type, f.type)) return false;
    if (f.app && !eq(p.application, f.app)) return false;
    if (f.owner && ownerIdOf(p) !== f.owner) return false;
    if (f.warehouse && !(p.warehouses || []).some((w) => String(w._id) === f.warehouse)) return false;
    return true;
  });
}

/**
 * May this user edit / discontinue / delete the product? Platform (shared admin)
 * products are never manageable by a company; a Super Admin can manage only
 * products of their own company or any non-platform product.
 */
export function canManageProduct(product, { isSuperAdmin = false, companyId = '' } = {}) {
  if (!product || product.is_platform_product) return false;
  if (!isSuperAdmin) return true;
  return !!companyId && ownerIdOf(product) === String(companyId);
}

/** Row actions the web shows for one product, given the user's permissions. */
export function productRowActions(product, { mode = 'admin', perms = {}, isSuperAdmin = false, companyId = '' } = {}) {
  const manage = canManageProduct(product, { isSuperAdmin, companyId });
  const external = mode === 'external';
  const active = product?.is_active !== false;
  return {
    view: true,
    edit: !external && !!perms.edit && manage,
    toggleStatus: !external && !!perms.edit && manage,
    discontinue: !external && !!perms.edit && manage && active,
    continue: !external && !!perms.edit && manage && !active,
    download: !!perms.export,
    selectable: true,
  };
}

/** Bulk bar actions (web: shown only outside external mode). */
export function bulkActions({ mode = 'admin', perms = {} } = {}) {
  const external = mode === 'external';
  return { discontinue: !external && !!perms.edit, delete: !external && !!perms.delete };
}

/** Plain-text product sheet used by the "Download Product Sheet" action. */
export function productSheetText(p = {}) {
  const v = (x) => (x !== undefined && x !== null && String(x).trim() ? String(x).trim() : '');
  const money = (n) => (Number(n) > 0 ? `Rs ${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '');
  const rows = [
    ['Product', v(p.name)], ['Code', v(p.code)], ['Brand', v(p.brand_name || p.brand_id?.name)],
    ['Category', v(p.category_name || p.category_id?.name)],
    ['Sub Category', v(p.sub_category_name || p.sub_category_id?.name)],
    ['Size', v(p.size)], ['Finish', v(p.finish)], ['Surface', v(p.surface)], ['Thickness', v(p.thickness)],
    ['Grade', v(p.grade)], ['Colour', v(p.color)], ['Type', v(p.tile_type)], ['Application', v(p.application)],
    ['Unit', v(p.unit)], ['Pcs / Box', v(p.pcs_per_box)], ['Sqft / Box', v(p.sqft_per_box)],
    ['GST %', v(p.gst_percent)], ['HSN', v(p.hsn_code)],
    ['MRP', money(p.mrp)], ['Retail Rate', money(p.retail_rate || p.retail_price)],
    ['Wholesale Rate', money(p.wholesale_rate)], ['Purchase Price', money(p.purchase_price)],
    ['Status', p.is_active === false ? 'Discontinued' : 'Active'],
    ['Description', v(p.description)],
  ];
  return rows.filter(([, val]) => val).map(([k, val]) => `${k}: ${val}`).join('\n');
}
