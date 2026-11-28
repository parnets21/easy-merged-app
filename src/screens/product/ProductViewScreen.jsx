// src/screens/product/ProductViewScreen.jsx
//
// "View Full Details" for a product, mirroring the web ProductViewModal:
// GET /products/:id (includes stock per warehouse). Shared platform products
// (Partner Products) show only the list row, exactly as on the web, because the
// backend hides cost / dealer price for another company's catalogue item.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, Platform, ScrollView, Share, StatusBar, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';
import { BASE_URL } from '../../services/api';
import { webProductService } from '../../services/webProductService';
import useAuth from '../../hooks/useAuth';
import usePermissions from '../../hooks/usePermissions';
import { theme } from '../../utils/theme';
import { canManageProduct, creatorLabelOf, productSheetText } from '../../utils/productLogic';

const NAV = theme.colors.primary;
const IMG_HOST = BASE_URL.replace(/\/api\/?$/, '');
const resolveImg = (u) => (!u ? null : /^https?:\/\//.test(u) ? u : `${IMG_HOST}${u}`);
const money = (n) => (Number(n) > 0 ? `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '');
const refName = (ref, fallback) => (ref && typeof ref === 'object' ? ref.name : '') || fallback || '';
const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';

function Section({ title, rows }) {
  const shown = rows.filter(([, v]) => has(v));
  if (!shown.length) return null;
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      {shown.map(([k, v]) => (
        <View key={k} style={s.kv}>
          <Text style={s.k}>{k}</Text>
          <Text style={s.v}>{String(v)}</Text>
        </View>
      ))}
    </View>
  );
}

export default function ProductViewScreen({ navigation, route }) {
  const { productId, product: listRow, mode } = route.params || {};
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { canPerform } = usePermissions();
  const [p, setP] = useState(listRow || null);
  const [loading, setLoading] = useState(!listRow?.is_platform_product);

  const load = useCallback(async () => {
    if (listRow?.is_platform_product) return;   // list row is all this company may see
    setLoading(true);
    try {
      const full = await webProductService.get(productId);
      if (full) setP(full);
    } catch (_) { /* keep showing list data */ }
    finally { setLoading(false); }
  }, [productId, listRow]);

  useEffect(() => { load(); }, [load]);

  const companyId = String(user?.company_id?._id || user?.company_id || '');
  const isSuperAdmin = user?.role === 'Super Admin';
  const canEdit = mode !== 'external' && canPerform('products', 'edit') && canManageProduct(p, { isSuperAdmin, companyId });
  const canExport = canPerform('products', 'export');
  const top = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : insets.top;

  if (!p) {
    return (
      <View style={s.screen}>
        <View style={[s.header, { paddingTop: top + 10 }]}>
          <TouchableOpacity onPress={() => navigation.goBack()}><Icon name="arrow-left" size={22} color="#fff" /></TouchableOpacity>
          <Text style={s.hTitle}>Product</Text>
        </View>
        <View style={s.center}><ActivityIndicator color={theme.colors.accent} /></View>
      </View>
    );
  }

  const images = (p.image_urls || []).filter(Boolean).map(resolveImg);
  const active = p.is_active !== false;
  const stockRows = Array.isArray(p.inventory) ? p.inventory : [];
  const warehouseRows = stockRows.length
    ? stockRows.map((i) => [
      i.warehouse_id?.name || 'Warehouse',
      `Available ${i.available_stock ?? 0} · Physical ${i.physical_stock ?? 0} · Reserved ${i.reserved_stock ?? 0}`,
    ])
    : [];

  return (
    <View style={s.screen}>
      <StatusBar barStyle="light-content" backgroundColor={NAV} />
      <View style={[s.header, { paddingTop: top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Icon name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={s.hTitle} numberOfLines={1}>{p.name || 'Product'}</Text>
          <Text style={s.hSub}>{p.code || ''}</Text>
        </View>
        {loading ? <ActivityIndicator color="#fff" /> : null}
      </View>

      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 30 }}>
        {images.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
            {images.map((u) => <Image key={u} source={{ uri: u }} style={s.photo} resizeMode="cover" />)}
          </ScrollView>
        ) : null}

        <View style={s.topCard}>
          <View style={[s.badge, { backgroundColor: active ? '#ECFDF5' : '#FEF2F2' }]}>
            <Text style={[s.badgeText, { color: active ? '#047857' : '#B91C1C' }]}>{active ? 'Active' : 'Discontinued'}</Text>
          </View>
          <Text style={s.priceBig}>{money(p.mrp) || '—'}</Text>
          <Text style={s.priceSub}>MRP{p.unit ? ` per ${p.unit}` : ''}</Text>
        </View>

        <Section title="General" rows={[
          ['Product Code', p.code], ['Alias', p.alias], ['Brand', refName(p.brand_id, p.brand_name)],
          ['Category', refName(p.category_id, p.category_name)],
          ['Sub Category', refName(p.sub_category_id, p.sub_category_name)],
          ['Added By', creatorLabelOf(p)],
          ['Owner', p.company_id && typeof p.company_id === 'object' ? `${p.company_id.name || ''}${p.company_id.company_code ? ` (${p.company_id.company_code})` : ''}` : p.company_name],
        ]} />
        <Section title="Specifications" rows={[
          ['Size', p.size], ['Finish', p.finish], ['Surface', p.surface], ['Thickness', p.thickness],
          ['Grade', p.grade], ['Colour', p.color], ['Type', p.tile_type], ['Application', p.application],
          ['Anti-skid', p.anti_skid], ['Origin', p.origin], ['Manufacturer', p.manufacturer],
          ['Design', p.design], ['Collection', p.collection],
        ]} />
        <Section title="Packing" rows={[
          ['Unit', p.unit], ['Pcs / Box', p.pcs_per_box], ['Sqft / Box', p.sqft_per_box], ['Weight / Box', p.weight_per_box],
        ]} />
        <Section title="Tax" rows={[['GST %', p.gst_percent], ['HSN Code', p.hsn_code]]} />
        <Section title="Pricing" rows={[
          ['MRP', money(p.mrp)], ['Retail Rate', money(p.retail_rate || p.retail_price)],
          ['Wholesale Rate', money(p.wholesale_rate)], ['Selling Price', money(p.selling_price)],
          ['Purchase Price', money(p.purchase_price)], ['Landing Cost', money(p.landing_cost)],
        ]} />
        {warehouseRows.length ? (
          <Section title="Stock by Warehouse" rows={[
            ['Total Available', p.available_stock], ['Total Physical', p.physical_stock], ['Total Reserved', p.reserved_stock],
            ...warehouseRows,
          ]} />
        ) : null}
        <Section title="Inventory Alerts" rows={[['Min Stock', p.min_stock_level], ['Reorder Level', p.reorder_level]]} />
        <Section title="Description" rows={[['Details', p.description]]} />

        <View style={s.actions}>
          {canEdit ? (
            <TouchableOpacity style={[s.btn, { backgroundColor: theme.colors.accent }]} onPress={() => navigation.navigate('AddProduct', { product: p })}>
              <Icon name="pencil-outline" size={16} color="#fff" /><Text style={s.btnText}>Edit</Text>
            </TouchableOpacity>
          ) : null}
          {canExport ? (
            <TouchableOpacity
              style={[s.btn, { backgroundColor: '#0891B2' }]}
              onPress={() => Share.share({ title: p.name || 'Product', message: `${p.name || 'Product'}\n\n${productSheetText(p)}` })
                .catch(() => Alert.alert('Could not share', 'Try again.'))}
            >
              <Icon name="download-outline" size={16} color="#fff" /><Text style={s.btnText}>Download Sheet</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: NAV, paddingHorizontal: 14, paddingBottom: 14, flexDirection: 'row', alignItems: 'center' },
  hTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  hSub: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  photo: { width: 220, height: 160, borderRadius: 12, marginRight: 10, backgroundColor: '#E2E8F0' },
  topCard: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  priceBig: { fontSize: 24, fontWeight: '800', color: theme.colors.textPrimary, marginTop: 8 },
  priceSub: { fontSize: 11, color: theme.colors.textSecondary },
  section: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border },
  sectionTitle: { fontSize: 11, fontWeight: '800', color: theme.colors.accentDark, textTransform: 'uppercase', marginBottom: 8, letterSpacing: 0.5 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#F1F5F9', gap: 12 },
  k: { fontSize: 12, color: theme.colors.textSecondary, flex: 1 },
  v: { fontSize: 12, fontWeight: '700', color: theme.colors.textPrimary, flex: 1.4, textAlign: 'right' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 10 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
