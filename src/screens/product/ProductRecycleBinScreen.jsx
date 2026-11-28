// src/screens/product/ProductRecycleBinScreen.jsx
//
// Recycle Bin for deleted products (web RecycleBinModal).
//   GET  /products/recycle-bin?search=   (permission: products.view_deleted)
//   POST /products/:id/restore           (permission: products.restore)
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, Platform, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';
import { BASE_URL } from '../../services/api';
import { webProductService } from '../../services/webProductService';
import usePermissions from '../../hooks/usePermissions';
import { theme } from '../../utils/theme';
import { idOf } from '../../utils/productLogic';

const NAV = theme.colors.primary;
const IMG_HOST = BASE_URL.replace(/\/api\/?$/, '');
const resolveImg = (u) => (!u ? null : /^https?:\/\//.test(u) ? u : `${IMG_HOST}${u}`);
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const refName = (ref, fallback) => (ref && typeof ref === 'object' ? ref.name : '') || fallback || '';

export default function ProductRecycleBinScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { canPerform } = usePermissions();
  const canView = canPerform('products', 'view_deleted');
  const canRestore = canPerform('products', 'restore');

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await webProductService.recycleBin(search.trim() ? { search: search.trim() } : {})); }
    catch (_) { setItems([]); }
    finally { setLoading(false); }
  }, [search]);

  useEffect(() => {
    if (!canView) return undefined;
    const t = setTimeout(load, 300);   // debounce typing
    return () => clearTimeout(t);
  }, [load, canView]);

  const restore = async (p) => {
    if (!canRestore) return;
    setBusyId(idOf(p));
    try {
      await webProductService.restore(idOf(p));
      setItems((prev) => prev.filter((x) => idOf(x) !== idOf(p)));
    } catch (e) {
      Alert.alert('Restore failed', e?.data?.message || e?.message || 'Could not restore the product.');
    } finally { setBusyId(null); }
  };

  const top = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : insets.top;

  return (
    <View style={s.screen}>
      <StatusBar barStyle="light-content" backgroundColor={NAV} />
      <View style={[s.header, { paddingTop: top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Icon name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={s.title}>Recycle Bin</Text>
          <Text style={s.sub}>{items.length} deleted product{items.length === 1 ? '' : 's'}</Text>
        </View>
      </View>

      {!canView ? (
        <View style={s.center}>
          <Icon name="lock-outline" size={40} color={theme.colors.accent} />
          <Text style={s.emptyTitle}>Access restricted</Text>
          <Text style={s.emptySub}>You do not have permission to view deleted products.</Text>
        </View>
      ) : (
        <>
          <View style={s.searchBar}>
            <Icon name="magnify" size={18} color={theme.colors.textDisabled} />
            <TextInput
              style={s.searchInput} placeholder="Search deleted products…"
              placeholderTextColor={theme.colors.textDisabled} value={search} onChangeText={setSearch}
            />
          </View>
          {loading ? (
            <View style={s.center}><ActivityIndicator color={theme.colors.accent} /></View>
          ) : (
            <FlatList
              data={items}
              keyExtractor={idOf}
              contentContainerStyle={{ padding: 12 }}
              ListEmptyComponent={(
                <View style={s.center}>
                  <Icon name="delete-empty-outline" size={46} color={theme.colors.textDisabled} />
                  <Text style={s.emptyTitle}>Recycle Bin is empty</Text>
                  <Text style={s.emptySub}>Deleted products appear here and can be restored.</Text>
                </View>
              )}
              renderItem={({ item }) => {
                const img = resolveImg((item.image_urls || []).filter(Boolean)[0]);
                const busy = busyId === idOf(item);
                return (
                  <View style={s.card}>
                    <View style={s.thumb}>
                      {img ? <Image source={{ uri: img }} style={s.thumbImg} /> : <Icon name="image-outline" size={24} color={theme.colors.textDisabled} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.name} numberOfLines={1}>{item.name}</Text>
                      <Text style={s.meta}>{item.code || '—'} · {[refName(item.brand_id, item.brand_name), refName(item.category_id, item.category_name)].filter(Boolean).join(' · ') || '—'}</Text>
                      <Text style={s.meta}>Deleted {fmtDate(item.deleted_at)}</Text>
                    </View>
                    {canRestore ? (
                      <TouchableOpacity style={s.restoreBtn} disabled={busy} onPress={() => restore(item)}>
                        {busy ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="restore" size={16} color="#fff" />}
                        <Text style={s.restoreText}>Restore</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              }}
            />
          )}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: NAV, paddingHorizontal: 14, paddingBottom: 14, flexDirection: 'row', alignItems: 'center' },
  title: { color: '#fff', fontSize: 18, fontWeight: '800' },
  sub: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 1 },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', margin: 12, marginBottom: 0, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, gap: 6 },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: theme.colors.textPrimary },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, paddingHorizontal: 30 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.textPrimary, marginTop: 10 },
  emptySub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4, textAlign: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 10, gap: 10, borderWidth: 1, borderColor: theme.colors.border },
  thumb: { width: 48, height: 48, borderRadius: 8, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbImg: { width: 48, height: 48 },
  name: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary },
  meta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  restoreBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#059669', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  restoreText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
