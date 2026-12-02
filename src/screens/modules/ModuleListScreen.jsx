// src/screens/modules/ModuleListScreen.jsx
// List screen for the web-parity modules defined in config/modules.js:
// search, status filter chips, optional tabs, pull-to-refresh, create button.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, RefreshControl, ScrollView, StatusBar, StyleSheet,
  Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';
import AccessDenied from '../../components/AccessDenied';
import useAuth from '../../hooks/useAuth';
import usePermissions from '../../hooks/usePermissions';
import { call, unwrapList } from '../../services/moduleService';
import { MODULES } from '../../config/modules';
import { theme } from '../../utils/theme';

const ACCENT = theme.colors.accent;

export default function ModuleListScreen({ route, navigation }) {
  const mod = MODULES[route.params?.moduleId];
  const { user } = useAuth();
  const { can, canPerform } = usePermissions();
  const insets = useSafeAreaInsets();

  const [items, setItems]           = useState([]);
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]           = useState('');
  const [search, setSearch]         = useState('');
  const [status, setStatus]         = useState('');
  const [tab, setTab]               = useState(0);

  const tabs = mod?.list?.tabs || null;
  const activeTab = tabs ? tabs[tab] : null;
  const canCreate = !!(mod?.create || mod?.createOptions) && !mod.readOnly && canPerform(mod.perm, 'create')
    && (!activeTab || activeTab.canCreate !== false);

  const load = useCallback(async (silent = false) => {
    if (!mod) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const params = {
        limit: 200,
        ...(mod.list.defaultParams ? mod.list.defaultParams() : {}),
        ...(status ? { [mod.list.statusParam || 'status']: status } : {}),
        ...(activeTab?.params || {}),
      };
      const path = activeTab ? activeTab.path(user) : mod.list.path(user);
      const rows = unwrapList(await call('GET', path, null, params));
      setItems(mod.list.group ? mod.list.group(rows) : rows);
    } catch (e) {
      setError(e?.message || 'Could not load data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [mod, user, status, activeTab]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => navigation.addListener('focus', () => load(true)), [navigation, load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(it => `${mod.titleOf(it)} ${mod.subtitleOf?.(it) || ''}`.toLowerCase().includes(q));
  }, [items, search, mod]);

  if (!mod) return <View style={s.root}><Text style={s.err}>Unknown module.</Text></View>;
  if (mod.perm && !can(mod.perm)) return <AccessDenied navigation={navigation} />;

  const runHeaderAction = () => {
    const a = mod.headerAction;
    Alert.alert(a.label, a.confirm || 'Continue?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Yes',
        onPress: async () => {
          try {
            const res = await call(a.method, a.path(user), a.body?.());
            Alert.alert('Done', res?.message || `${a.label} completed.`);
            load(true);
          } catch (e) { Alert.alert('Error', e?.message || 'Failed.'); }
        },
      },
    ]);
  };

  const onCreate = () => {
    if (mod.createRoute) { navigation.navigate(mod.createRoute, { moduleId: mod.id }); return; }
    if (!mod.createOptions) { navigation.navigate('ModuleForm', { moduleId: mod.id }); return; }
    Alert.alert('Create', 'What do you want to create?', [
      ...mod.createOptions.map(o => ({ text: o.label, onPress: () => navigation.navigate(o.route || 'ModuleForm', { moduleId: o.moduleId }) })),
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const renderItem = ({ item }) => {
    const b = mod.badgeOf?.(item);
    return (
      <TouchableOpacity
        style={s.card}
        activeOpacity={0.8}
        onPress={() => navigation.navigate('ModuleDetail', { moduleId: activeTab?.moduleId || mod.id, item })}
      >
        <View style={s.cardMain}>
          <Text style={s.cardTitle} numberOfLines={1}>{mod.titleOf(item) || '—'}</Text>
          {mod.subtitleOf?.(item) ? <Text style={s.cardSub} numberOfLines={2}>{mod.subtitleOf(item)}</Text> : null}
        </View>
        {b ? (
          <View style={[s.badge, { backgroundColor: `${b.color}1A` }]}>
            <Text style={[s.badgeText, { color: b.color }]} numberOfLines={1}>{b.text}</Text>
          </View>
        ) : null}
        <Icon name="chevron-right" size={18} color={theme.colors.textDisabled} />
      </TouchableOpacity>
    );
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.primary} />
      <View style={[s.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back}>
          <Icon name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <Text style={s.title} numberOfLines={1}>{mod.title}</Text>
        {mod.headerAction && canPerform(mod.perm, mod.headerAction.perm || 'create') ? (
          <TouchableOpacity onPress={runHeaderAction} style={s.headBtn}>
            <Text style={s.headBtnText}>{mod.headerAction.label}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {tabs ? (
        <View style={s.tabs}>
          {tabs.map((tb, i) => (
            <TouchableOpacity key={tb.label} style={[s.tab, tab === i && s.tabOn]} onPress={() => { setTab(i); setStatus(''); }}>
              <Text style={[s.tabText, tab === i && s.tabTextOn]}>{tb.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      <View style={s.searchWrap}>
        <Icon name="magnify" size={18} color={theme.colors.textDisabled} />
        <TextInput
          style={s.searchInput}
          placeholder={`Search ${mod.title.toLowerCase()}…`}
          placeholderTextColor={theme.colors.textDisabled}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {mod.statuses?.length ? (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {['', ...mod.statuses].map(st => (
              <TouchableOpacity key={st || 'all'} style={[s.chip, status === st && s.chipOn]} onPress={() => setStatus(st)}>
                <Text style={[s.chipText, status === st && s.chipTextOn]}>{st || 'All'}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {loading ? (
        <ActivityIndicator style={s.loader} color={ACCENT} size="large" />
      ) : error ? (
        <View style={s.center}>
          <Text style={s.err}>{error}</Text>
          <TouchableOpacity style={s.retry} onPress={() => load()}><Text style={s.retryText}>Retry</Text></TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(it, i) => String(it._id || it.id || it.bill_code || i)}
          renderItem={renderItem}
          contentContainerStyle={s.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} colors={[ACCENT]} />}
          ListEmptyComponent={<Text style={s.empty}>No records found.</Text>}
        />
      )}

      {canCreate ? (
        <TouchableOpacity style={[s.fab, { bottom: 20 + insets.bottom }]} activeOpacity={0.9} onPress={onCreate}>
          <Icon name="plus" size={22} color="#fff" />
          <Text style={s.fabText}>{mod.createLabel || 'Add'}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: theme.colors.primary, paddingHorizontal: 12, paddingBottom: 14, flexDirection: 'row', alignItems: 'center' },
  back: { padding: 6, marginRight: 4 },
  title: { flex: 1, color: '#fff', fontSize: 18, fontWeight: '800' },
  headBtn: { backgroundColor: ACCENT, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  headBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  tabs: { flexDirection: 'row', marginHorizontal: 14, marginTop: 10, backgroundColor: '#E2E8F0', borderRadius: 10, padding: 3 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  tabOn: { backgroundColor: '#fff' },
  tabText: { fontSize: 13, fontWeight: '700', color: theme.colors.textSecondary },
  tabTextOn: { color: theme.colors.primary },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', margin: 14, marginBottom: 6,
    borderRadius: 10, paddingHorizontal: 10, borderWidth: 1, borderColor: theme.colors.border,
  },
  searchInput: { flex: 1, paddingVertical: 9, paddingHorizontal: 8, fontSize: 14, color: theme.colors.textPrimary },
  chips: { paddingHorizontal: 14, paddingVertical: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, marginRight: 8 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextOn: { color: '#fff' },
  list: { padding: 14, paddingBottom: 100 },
  loader: { marginTop: 40 },
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 14,
    marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border,
  },
  cardMain: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.textPrimary },
  cardSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 3 },
  badge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, marginHorizontal: 8, maxWidth: 120 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  center: { alignItems: 'center', marginTop: 50, paddingHorizontal: 24 },
  err: { color: theme.colors.danger, textAlign: 'center', fontSize: 13 },
  retry: { marginTop: 12, backgroundColor: theme.colors.primary, borderRadius: 8, paddingHorizontal: 18, paddingVertical: 9 },
  retryText: { color: '#fff', fontWeight: '700' },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 40 },
  fab: {
    position: 'absolute', right: 18, flexDirection: 'row', alignItems: 'center', backgroundColor: ACCENT,
    borderRadius: 28, paddingHorizontal: 18, paddingVertical: 12, elevation: 6,
  },
  fabText: { color: '#fff', fontWeight: '800', marginLeft: 6 },
});
