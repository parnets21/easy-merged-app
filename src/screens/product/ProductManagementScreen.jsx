// src/screens/product/ProductManagementScreen.jsx
//
// Mobile version of the web Products section:
//   mode "admin"    -> Products > Product List        (web: /product-management/products)
//   mode "external" -> Products > Partner Products    (web: /product-management/external-products)
//
// Same data (GET /products, GET /products/for-select?include_shared=true),
// same split by creator type, same stats / filters / bulk actions and the same
// action-level permissions (products: create / edit / delete / view_deleted /
// restore / export) as EzyEnquiryCrm-frontend ProductManagement.jsx.
//
// The existing "Product Catalog" screen (ProductList) is untouched.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, Modal, Platform, RefreshControl, ScrollView, Share,
  StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import Icon from '../../components/Icon';
import api, { BASE_URL } from '../../services/api';
import { webProductService } from '../../services/webProductService';
import useAuth from '../../hooks/useAuth';
import usePermissions from '../../hooks/usePermissions';
import { theme } from '../../utils/theme';
import {
  EMPTY_PRODUCT_FILTERS, activeFilterCount, applyProductFilters, bulkActions, buildFilterOptions,
  canManageProduct, catalogForMode, creatorLabelOf, idOf, onlyPlatformProducts, productRowActions,
  productSheetText, productStats,
} from '../../utils/productLogic';

const NAV = theme.colors.primary;
const ACCENT = theme.colors.accent;
const IMG_HOST = BASE_URL.replace(/\/api\/?$/, '');
const resolveImg = (u) => (!u ? null : /^https?:\/\//.test(u) ? u : `${IMG_HOST}${u}`);
const money = (n) => (Number(n) > 0 ? `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '—');
const refName = (ref, fallback) => (ref && typeof ref === 'object' ? ref.name : '') || fallback || '';

const STATUS_OPTS = [
  { value: 'active', label: 'Live Active Product' },
  { value: 'discontinued', label: 'Discontinued Product' },
  { value: 'hidden', label: 'Hidden Product' },
];

const STAT_STYLE = {
  all: { bg: '#EFF6FF', fg: '#1D4ED8', border: '#BFDBFE' },
  active: { bg: '#ECFDF5', fg: '#047857', border: '#A7F3D0' },
  discontinued: { bg: '#FEF2F2', fg: '#B91C1C', border: '#FECACA' },
};

// ── Filter sheet ────────────────────────────────────────────────────────────
function OptionGroup({ label, options, value, onChange }) {
  if (!options.length) return null;
  return (
    <View style={s.group}>
      <Text style={s.groupLabel}>{label}</Text>
      <View style={s.optWrap}>
        {options.map((o) => {
          const val = typeof o === 'string' ? o : o.value;
          const text = typeof o === 'string' ? o : o.label;
          const on = value === val;
          return (
            <TouchableOpacity key={val} style={[s.opt, on && s.optOn]} onPress={() => onChange(on ? '' : val)} activeOpacity={0.75}>
              <Text style={[s.optText, on && s.optTextOn]}>{text}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

function FilterSheet({ visible, onClose, filters, setFilters, opts, mode }) {
  const isExt = mode === 'external';
  const set = (k) => (v) => setFilters((f) => {
    const next = { ...f, [k]: v };
    if (k === 'owner') Object.assign(next, { brand: '', cat: '', sub: '', warehouse: '' });
    if (k === 'cat') next.sub = '';
    return next;
  });
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.sheetOverlay}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
        <View style={s.sheet}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>Filter Products</Text>
            <TouchableOpacity onPress={() => setFilters((f) => ({ ...EMPTY_PRODUCT_FILTERS, search: f.search }))}>
              <Text style={s.clear}>Clear All</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false}>
            {isExt ? <OptionGroup label="Owner" options={opts.ownerOpts} value={filters.owner} onChange={set('owner')} /> : null}
            <OptionGroup label="Status" options={STATUS_OPTS} value={filters.status} onChange={set('status')} />
            <OptionGroup label="Brand" options={opts.brandOpts} value={filters.brand} onChange={set('brand')} />
            <OptionGroup label="Category" options={opts.catOpts} value={filters.cat} onChange={set('cat')} />
            {filters.cat ? <OptionGroup label="Subcategory" options={opts.subOpts} value={filters.sub} onChange={set('sub')} /> : null}
            {isExt ? <OptionGroup label="Warehouse" options={opts.warehouseOpts} value={filters.warehouse} onChange={set('warehouse')} /> : null}
            <OptionGroup label="Tile Size" options={opts.sizes.map((x) => ({ value: x, label: `${x.toUpperCase()} MM` }))} value={filters.size} onChange={set('size')} />
            <OptionGroup label="Finish" options={opts.finishes} value={filters.finish} onChange={set('finish')} />
            <OptionGroup label="Tile Type" options={opts.types} value={filters.type} onChange={set('type')} />
            <OptionGroup label="Application" options={opts.apps} value={filters.app} onChange={set('app')} />
          </ScrollView>
          <TouchableOpacity style={s.applyBtn} onPress={onClose}>
            <Icon name="check" size={18} color="#fff" /><Text style={s.applyText}>Show results</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ── Product card ────────────────────────────────────────────────────────────
function ProductRow({ item, mode, actions, selected, selectMode, onPress, onLongPress, onToggle, onEdit, onDownload }) {
  const img = resolveImg(item.image_urls?.[0]);
  const brand = refName(item.brand_id, item.brand_name);
  const cat = refName(item.category_id, item.category_name);
  const active = item.is_active !== false;
  const owner = item.company_id && typeof item.company_id === 'object' ? item.company_id : null;
  const chips = [item.size, item.finish, item.thickness, item.tile_type].filter(Boolean).slice(0, 4);

  return (
    <TouchableOpacity
      style={[s.card, selected && s.cardSel]} activeOpacity={0.85}
      onPress={onPress} onLongPress={onLongPress} delayLongPress={350}
    >
      <View style={s.cardTop}>
        {selectMode ? (
          <Icon name={selected ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color={selected ? ACCENT : theme.colors.textDisabled} style={{ marginRight: 8 }} />
        ) : null}
        <View style={s.thumb}>
          {img ? <Image source={{ uri: img }} style={s.thumbImg} resizeMode="cover" /> : <Icon name="image-outline" size={26} color={theme.colors.textDisabled} />}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.name} numberOfLines={1}>{item.name || '—'}</Text>
          <Text style={s.code}>{item.code || '—'}</Text>
          <Text style={s.meta} numberOfLines={1}>{[brand, cat].filter(Boolean).join(' · ') || '—'}</Text>
          {mode === 'external' ? (
            <Text style={s.owner} numberOfLines={1}>
              {item.is_platform_product ? 'EzyEnquiry catalogue' : (owner?.name || item.company_name || 'Partner')}
              {owner?.company_code ? ` (${owner.company_code})` : ''}
              {' · '}{creatorLabelOf(item)}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity
          disabled={!actions.toggleStatus}
          onPress={onToggle}
          style={[s.badge, { backgroundColor: active ? '#ECFDF5' : '#FEF2F2' }]}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={[s.badgeText, { color: active ? '#047857' : '#B91C1C' }]}>{active ? 'Active' : 'Discontinued'}</Text>
        </TouchableOpacity>
      </View>

      {chips.length ? (
        <View style={s.chipRow}>{chips.map((c) => <View key={c} style={s.specChip}><Text style={s.specChipText}>{c}</Text></View>)}</View>
      ) : null}

      <View style={s.priceRow}>
        <Text style={s.priceCell}>Unit <Text style={s.priceVal}>{item.unit || '—'}</Text></Text>
        <Text style={s.priceCell}>GST <Text style={s.priceVal}>{item.gst_percent != null ? `${item.gst_percent}%` : '—'}</Text></Text>
        <Text style={s.priceCell}>MRP <Text style={s.priceVal}>{money(item.mrp)}</Text></Text>
      </View>

      {!selectMode ? (
        <View style={s.actionRow}>
          <TouchableOpacity style={s.actBtn} onPress={onPress}><Icon name="eye-outline" size={16} color="#059669" /><Text style={[s.actText, { color: '#059669' }]}>View</Text></TouchableOpacity>
          {actions.edit ? <TouchableOpacity style={s.actBtn} onPress={onEdit}><Icon name="pencil-outline" size={16} color="#3B82F6" /><Text style={[s.actText, { color: '#3B82F6' }]}>Edit</Text></TouchableOpacity> : null}
          {actions.download ? <TouchableOpacity style={s.actBtn} onPress={onDownload}><Icon name="download-outline" size={16} color="#0891B2" /><Text style={[s.actText, { color: '#0891B2' }]}>Sheet</Text></TouchableOpacity> : null}
          {actions.discontinue ? <TouchableOpacity style={s.actBtn} onPress={onToggle}><Icon name="pause-circle-outline" size={16} color="#DC2626" /><Text style={[s.actText, { color: '#DC2626' }]}>Discontinue</Text></TouchableOpacity> : null}
          {actions.continue ? <TouchableOpacity style={s.actBtn} onPress={onToggle}><Icon name="play-circle-outline" size={16} color="#059669" /><Text style={[s.actText, { color: '#059669' }]}>Continue</Text></TouchableOpacity> : null}
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
export default function ProductManagementScreen({ navigation, route }) {
  const mode = route?.params?.mode === 'external' ? 'external' : 'admin';
  const isExt = mode === 'external';
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { canPerform, hasFeature } = usePermissions();

  const perms = {
    create: canPerform('products', 'create'),
    edit: canPerform('products', 'edit'),
    delete: canPerform('products', 'delete'),
    viewDeleted: canPerform('products', 'view_deleted'),
    export: canPerform('products', 'export'),
  };
  const isSuperAdmin = user?.role === 'Super Admin';
  const companyId = String(user?.company_id?._id || user?.company_id || '');

  const [products, setProducts] = useState([]);
  const [granted, setGranted] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState(EMPTY_PRODUCT_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const [selected, setSelected] = useState(() => new Set());

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const [own, shared] = await Promise.all([
        webProductService.list(),
        isExt && !isSuperAdmin ? webProductService.listGranted().catch(() => []) : Promise.resolve([]),
      ]);
      setProducts(own);
      setGranted(onlyPlatformProducts(shared));
    } catch (e) {
      setError(e?.message || 'Could not load products.');
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, [isExt, isSuperAdmin]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => navigation.addListener('focus', () => { load(true); }), [navigation, load]);

  const catalog = useMemo(() => catalogForMode(products, mode, granted), [products, mode, granted]);
  const stats = useMemo(() => productStats(catalog), [catalog]);
  const opts = useMemo(() => buildFilterOptions(catalog, { mode, owner: filters.owner, category: filters.cat }), [catalog, mode, filters.owner, filters.cat]);
  const filtered = useMemo(() => applyProductFilters(catalog, filters), [catalog, filters]);
  const nFilters = activeFilterCount(filters);
  const bulk = bulkActions({ mode, perms });
  const selectMode = selected.size > 0;
  const manageCtx = { isSuperAdmin, companyId };

  const toggleSelect = (p) => setSelected((prev) => {
    const next = new Set(prev); const id = idOf(p);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const setActive = async (p, isActive) => {
    if (!perms.edit) return Alert.alert('Not allowed', 'You do not have permission to change products.');
    if (!canManageProduct(p, manageCtx)) return Alert.alert('Not allowed', 'You cannot manage this product.');
    setBusy(true);
    try {
      await webProductService.update(idOf(p), { is_active: isActive });
      setProducts((prev) => prev.map((x) => (idOf(x) === idOf(p) ? { ...x, is_active: isActive } : x)));
    } catch (e) {
      Alert.alert('Update failed', e?.data?.message || e?.message || 'Could not update product.');
    } finally { setBusy(false); }
  };

  const openEdit = (p) => {
    if (!perms.edit) return Alert.alert('Not allowed', 'You do not have permission to edit products.');
    if (!canManageProduct(p, manageCtx)) return Alert.alert('Not allowed', 'You cannot edit this product.');
    navigation.navigate('AddProduct', { product: p });
  };

  const download = async (p) => {
    try { await Share.share({ title: p.name || 'Product', message: `${p.name || 'Product'}\n\n${productSheetText(p)}` }); }
    catch (_) { /* user cancelled */ }
  };

  const bulkDiscontinue = async () => {
    const targets = catalog.filter((p) => selected.has(idOf(p)) && p.is_active !== false && canManageProduct(p, manageCtx));
    if (!targets.length) return Alert.alert('Nothing to do', 'Select an active product you can manage.');
    setBusy(true);
    try {
      for (const p of targets) await webProductService.update(idOf(p), { is_active: false });
      setSelected(new Set());
      await load(true);
      Alert.alert('Done', `${targets.length} product${targets.length === 1 ? '' : 's'} discontinued.`);
    } catch (e) {
      Alert.alert('Error', e?.data?.message || e?.message || 'Could not discontinue products.');
      await load(true);
    } finally { setBusy(false); }
  };

  const bulkDelete = () => {
    const targets = catalog.filter((p) => selected.has(idOf(p)) && canManageProduct(p, manageCtx));
    if (!targets.length) return Alert.alert('Nothing to do', 'Select products you can manage.');
    Alert.alert(
      'Delete products?',
      `Delete ${targets.length} selected product${targets.length === 1 ? '' : 's'}? They move to the Recycle Bin.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            setBusy(true);
            let done = 0; let failed = 0;
            for (const p of targets) {
              try { await webProductService.remove(idOf(p)); done += 1; } catch (_) { failed += 1; }
            }
            setSelected(new Set());
            await load(true);
            setBusy(false);
            Alert.alert(failed ? 'Partly done' : 'Done', failed ? `${done} deleted, ${failed} failed.` : `${done} product${done === 1 ? '' : 's'} deleted.`);
          },
        },
      ],
    );
  };

  // Excel / CSV import — same route and plan gate (bulk_import) as the web button.
  const importSheet = async () => {
    try {
      const results = await pick({ allowMultiSelection: false, type: [types.allFiles], mode: 'import' });
      if (!results?.length) return;
      const file = results[0];
      if (!/\.(xlsx|xls|csv)$/i.test(file.name || '')) return Alert.alert('Wrong file', 'Choose an .xlsx, .xls or .csv file.');
      setBusy(true);
      const form = new FormData();
      form.append('file', { uri: file.uri, name: file.name, type: file.type || 'application/octet-stream' });
      const res = await api.upload('/products/bulk-upload', form);
      const d = res?.data || res || {};
      const errs = Array.isArray(d.errors) && d.errors.length
        ? `\n\nIssues:\n• ${d.errors.slice(0, 5).map((x) => (typeof x === 'string' ? x : `Row ${x.row}: ${x.message}`)).join('\n• ')}` : '';
      Alert.alert('Import complete', `Imported ${d.imported ?? 0} of ${d.total ?? 0}.${errs}`);
      await load(true);
    } catch (err) {
      if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) return;
      Alert.alert('Import failed', err?.data?.message || err?.message || 'Could not import the file.');
    } finally { setBusy(false); }
  };

  const top = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : insets.top;
  const title = isExt ? 'Partner Products' : 'Product Management';
  const sub = isExt
    ? 'Products added by wholesalers and retailers (read-only)'
    : 'Your complete product catalogue';

  const renderItem = ({ item }) => {
    const actions = productRowActions(item, { mode, perms, ...manageCtx });
    const id = idOf(item);
    return (
      <ProductRow
        item={item} mode={mode} actions={actions}
        selected={selected.has(id)} selectMode={selectMode}
        onPress={() => (selectMode ? toggleSelect(item) : navigation.navigate('ProductView', { productId: id, product: item, mode }))}
        onLongPress={() => toggleSelect(item)}
        onToggle={() => setActive(item, item.is_active === false)}
        onEdit={() => openEdit(item)}
        onDownload={() => download(item)}
      />
    );
  };

  return (
    <View style={s.screen}>
      <StatusBar barStyle="light-content" backgroundColor={NAV} />
      <View style={[s.header, { paddingTop: top + 10 }]}>
        <View style={s.headRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Icon name="arrow-left" size={22} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={s.title}>{title}</Text>
            <Text style={s.subTitle} numberOfLines={1}>{sub}</Text>
          </View>
          {!isExt && perms.viewDeleted ? (
            <TouchableOpacity style={s.headBtn} onPress={() => navigation.navigate('ProductRecycleBin')}>
              <Icon name="delete-restore" size={19} color="#fff" />
            </TouchableOpacity>
          ) : null}
          {!isExt && hasFeature('bulk_import') ? (
            <TouchableOpacity style={s.headBtn} onPress={importSheet}><Icon name="upload-outline" size={19} color="#fff" /></TouchableOpacity>
          ) : null}
          {!isExt && perms.create ? (
            <TouchableOpacity style={[s.headBtn, { backgroundColor: ACCENT }]} onPress={() => navigation.navigate('AddProduct')}>
              <Icon name="plus" size={20} color="#fff" />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={s.searchBar}>
          <Icon name="magnify" size={18} color={theme.colors.textDisabled} />
          <TextInput
            style={s.searchInput} placeholder="Search by name, code, brand, category…"
            placeholderTextColor={theme.colors.textDisabled}
            value={filters.search} onChangeText={(v) => setFilters((f) => ({ ...f, search: v }))}
          />
          {filters.search ? (
            <TouchableOpacity onPress={() => setFilters((f) => ({ ...f, search: '' }))}><Icon name="close-circle" size={16} color={theme.colors.textDisabled} /></TouchableOpacity>
          ) : null}
          <TouchableOpacity style={s.filterBtn} onPress={() => setFilterOpen(true)}>
            <Icon name="filter-variant" size={18} color={nFilters ? ACCENT : NAV} />
            {nFilters ? <View style={s.filterBadge}><Text style={s.filterBadgeText}>{nFilters}</Text></View> : null}
          </TouchableOpacity>
        </View>
      </View>

      <View style={s.statsRow}>
        {[
          { key: 'all', label: 'Total', val: stats.total, status: '' },
          { key: 'active', label: 'Active', val: stats.active, status: 'active' },
          { key: 'discontinued', label: 'Discontinued', val: stats.discontinued, status: 'discontinued' },
        ].map((t) => {
          const on = t.key === 'all' ? !filters.status : filters.status === t.status;
          const c = STAT_STYLE[t.key];
          return (
            <TouchableOpacity
              key={t.key} activeOpacity={0.85}
              onPress={() => setFilters((f) => ({ ...f, status: t.key === 'all' ? '' : (f.status === t.status ? '' : t.status) }))}
              style={[s.stat, { backgroundColor: c.bg, borderColor: on ? c.fg : c.border, borderWidth: on ? 2 : 1 }]}
            >
              <Text style={[s.statVal, { color: c.fg }]}>{t.val}</Text>
              <Text style={[s.statLabel, { color: c.fg }]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {nFilters > 0 || filters.search ? (
        <View style={s.resultRow}>
          <Text style={s.resultText}>{filtered.length} of {catalog.length} products</Text>
          <TouchableOpacity onPress={() => setFilters(EMPTY_PRODUCT_FILTERS)}><Text style={s.clear}>Clear filters</Text></TouchableOpacity>
        </View>
      ) : null}

      {error && !loading ? (
        <View style={s.errBox}>
          <Text style={s.errText}>{error}</Text>
          <TouchableOpacity onPress={() => load()}><Text style={s.clear}>Retry</Text></TouchableOpacity>
        </View>
      ) : null}

      {loading ? (
        <View style={s.center}><ActivityIndicator size="large" color={ACCENT} /></View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(p) => idOf(p)}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 12, paddingBottom: selectMode ? 90 : 24 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={[ACCENT]} />}
          initialNumToRender={8}
          ListEmptyComponent={(
            <View style={s.center}>
              <Icon name="package-variant" size={46} color={theme.colors.textDisabled} />
              <Text style={s.emptyTitle}>No products found</Text>
              <Text style={s.emptySub}>
                {nFilters || filters.search ? 'Try clearing the filters.' : (!isExt && perms.create ? 'Tap + to add your first product.' : 'Nothing to show here yet.')}
              </Text>
            </View>
          )}
        />
      )}

      {selectMode ? (
        <View style={s.bulkBar}>
          <Text style={s.bulkText}>{selected.size} selected</Text>
          {bulk.discontinue ? <TouchableOpacity style={[s.bulkBtn, { backgroundColor: '#DC2626' }]} disabled={busy} onPress={bulkDiscontinue}><Text style={s.bulkBtnText}>Discontinue</Text></TouchableOpacity> : null}
          {bulk.delete ? <TouchableOpacity style={[s.bulkBtn, { backgroundColor: '#7F1D1D' }]} disabled={busy} onPress={bulkDelete}><Text style={s.bulkBtnText}>Delete</Text></TouchableOpacity> : null}
          <TouchableOpacity onPress={() => setSelected(new Set(filtered.map(idOf)))}><Text style={s.bulkLink}>All</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => setSelected(new Set())}><Text style={s.bulkLink}>Clear</Text></TouchableOpacity>
        </View>
      ) : null}
      {busy ? <View style={s.busy}><ActivityIndicator color="#fff" /></View> : null}

      <FilterSheet visible={filterOpen} onClose={() => setFilterOpen(false)} filters={filters} setFilters={setFilters} opts={opts} mode={mode} />
    </View>
  );
}

const SHADOW = { shadowColor: '#1A0F40', shadowOpacity: 0.07, shadowOffset: { width: 0, height: 2 }, shadowRadius: 6, elevation: 3 };
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: NAV, paddingHorizontal: 14, paddingBottom: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: '#fff', fontSize: 18, fontWeight: '800' },
  subTitle: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 1 },
  headBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 10, marginTop: 12, gap: 6 },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: theme.colors.textPrimary },
  filterBtn: { padding: 6 },
  filterBadge: { position: 'absolute', top: 0, right: 0, minWidth: 14, height: 14, borderRadius: 7, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
  filterBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  statsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 12 },
  stat: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  statVal: { fontSize: 20, fontWeight: '800' },
  statLabel: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase', marginTop: 2 },
  resultRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 10 },
  resultText: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600' },
  clear: { fontSize: 12, color: ACCENT, fontWeight: '700' },
  errBox: { margin: 12, padding: 12, backgroundColor: '#FEF2F2', borderRadius: 10, borderWidth: 1, borderColor: '#FECACA', flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  errText: { flex: 1, color: '#991B1B', fontSize: 12 },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.textPrimary, marginTop: 10 },
  emptySub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4, textAlign: 'center' },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border, ...SHADOW },
  cardSel: { borderColor: ACCENT, backgroundColor: theme.colors.accentLight },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  thumb: { width: 54, height: 54, borderRadius: 10, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center', marginRight: 10, overflow: 'hidden' },
  thumbImg: { width: 54, height: 54 },
  name: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary },
  code: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 1 },
  meta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  owner: { fontSize: 11, color: '#1D4ED8', marginTop: 2, fontWeight: '600' },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, marginLeft: 6 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  specChip: { backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  specChipText: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '600' },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  priceCell: { fontSize: 11, color: theme.colors.textSecondary },
  priceVal: { fontSize: 12, fontWeight: '800', color: theme.colors.textPrimary },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  actBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actText: { fontSize: 12, fontWeight: '700' },
  bulkBar: { position: 'absolute', left: 12, right: 12, bottom: 16, backgroundColor: '#1E2D4A', borderRadius: 12, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  bulkText: { flex: 1, color: '#fff', fontWeight: '800', fontSize: 13 },
  bulkBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  bulkBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  bulkLink: { color: '#94A3B8', fontWeight: '700', fontSize: 12 },
  busy: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' },
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: '85%' },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  sheetTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.textPrimary },
  group: { marginBottom: 12 },
  groupLabel: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary, textTransform: 'uppercase', marginBottom: 6 },
  optWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  opt: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: '#fff' },
  optOn: { backgroundColor: theme.colors.accentLight, borderColor: ACCENT },
  optText: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600' },
  optTextOn: { color: theme.colors.accentDark, fontWeight: '800' },
  applyBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: ACCENT, borderRadius: 12, paddingVertical: 13, marginTop: 8 },
  applyText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
