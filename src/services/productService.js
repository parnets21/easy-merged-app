// src/services/productService.js
//
// Company product catalogue — the SAME endpoints the web application uses
// (/products, /categories, /sub-categories, /brands, /warehouses). Using them
// keeps the plan product limit, module permissions and audit trail identical to
// the web, and products created on the phone are normal company products.
import api from './api';

const unwrap = (r) => r?.data ?? r;
const listOf = (r, key) => {
  const d = unwrap(r);
  if (Array.isArray(d)) return d;
  return (d && (d[key] || d.items)) || [];
};

// Images picked on the phone are sent with the product itself (multipart, field "file"),
// exactly like the web form. Until then they are only local file URIs.
const staged = new Map();
const isLocal = (u) => /^(file|content):/.test(String(u || ''));

function productForm(payload, { forUpdate = false } = {}) {
  const { image_urls: images = [], ...fields } = payload;
  const fd = new FormData();
  Object.entries(fields).forEach(([k, v]) => {
    if (v === null || v === undefined) return;
    if (typeof v === 'boolean') { fd.append(k, v ? 'true' : 'false'); return; }
    if (typeof v === 'object') { fd.append(k, JSON.stringify(v)); return; }
    fd.append(k, String(v));
  });
  const remote = images.filter(u => !isLocal(u));
  if (forUpdate) fd.append('image_urls', JSON.stringify(remote));
  images.filter(isLocal).forEach((u) => {
    const f = staged.get(u) || { uri: u };
    fd.append('file', { uri: f.uri, name: f.name || `photo_${Date.now()}.jpg`, type: f.type || 'image/jpeg' });
  });
  return fd;
}

export const catalogProductService = {
  /** Company products (GET /products). { catalog_only } = platform products shared with this company. */
  listCatalog: (params = {}) => (params.catalog_only
    ? api.get('/products/for-select', { params: { include_shared: 'true', limit: params.limit || 200 } })
    : api.get('/products', { params: { limit: params.limit || 300, ...(params.search ? { search: params.search } : {}) } })),
  listMine: (params = {}) => api.get('/products', { params: { limit: params.limit || 500 } }),

  /** Active warehouses (used for the opening-stock location). */
  listWarehouses: async () => listOf(await api.get('/warehouses'), 'warehouses').filter(w => w.is_active !== false),

  /** Categories (with their sub-categories) and brands in the shape the Add Product form expects. */
  getTaxonomy: async () => {
    const [c, s, b] = await Promise.all([api.get('/categories'), api.get('/sub-categories'), api.get('/brands')]);
    const subs = listOf(s, 'sub_categories');
    const categories = listOf(c, 'categories').map(cat => ({
      ...cat,
      sub_categories: subs.filter(x => String(x.parent_id?._id || x.parent_id) === String(cat._id)),
    }));
    return { data: { categories, brands: listOf(b, 'brands') } };
  },
  createCategory:    (name) => api.post('/categories', { name }),
  createSubCategory: (name, category_id) => api.post('/sub-categories', {
    name, category_id,
    code: `${String(name).replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'SUB'}-${Date.now().toString(36).slice(-4).toUpperCase()}`,
  }),
  createBrand:       (name) => api.post('/brands', { name }),
  deleteCategory:    (id) => api.delete(`/categories/${id}`),
  deleteSubCategory: (id) => api.delete(`/sub-categories/${id}`),
  deleteBrand:       (id) => api.delete(`/brands/${id}`),

  /** Remember a picked photo; the returned URI is what the form keeps in its image list. */
  stageImage: (file) => { staged.set(file.uri, file); return file.uri; },

  /** POST /products (multipart, same as the web). */
  create: (payload) => api.upload('/products', productForm(payload)),
  /** PUT /products/:id (multipart, same as the web). */
  update: (id, payload) => api.upload(`/products/${id}`, productForm(payload, { forUpdate: true }), 'PUT'),
  /** DELETE /products/:id (moves to the Recycle Bin, same as the web). */
  delete: (id) => api.delete(`/products/${id}`),
};
