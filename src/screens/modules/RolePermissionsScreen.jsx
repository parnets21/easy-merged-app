// src/screens/modules/RolePermissionsScreen.jsx
// Roles & Permissions — same API as the web:
//   GET /role-permissions → { modules, roles:[{ role, locked, permissions }] }
//   PUT /role-permissions/:role  { permissions: { module: { action: bool } } }
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, ScrollView, StatusBar, StyleSheet, Switch, Text, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import usePermissions from '../../hooks/usePermissions';
import { call, unwrapObj } from '../../services/moduleService';
import { theme } from '../../utils/theme';

export default function RolePermissionsScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { canPerform } = usePermissions();
  const canManage = canPerform('users', 'manage_permissions');

  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [modules, setModules] = useState([]);
  const [roles, setRoles]     = useState([]);
  const [role, setRole]       = useState('');
  const [perms, setPerms]     = useState({});
  const [open, setOpen]       = useState({});
  const [saving, setSaving]   = useState(false);
  const [dirty, setDirty]     = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const d = unwrapObj(await call('GET', '/role-permissions'));
      setModules(d.modules || []);
      setRoles(d.roles || []);
      const first = (d.roles || []).find(r => !r.locked);
      if (first) { setRole(first.role); setPerms(JSON.parse(JSON.stringify(first.permissions || {}))); }
    } catch (e) { setError(e?.message || 'Could not load permissions.'); } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const pickRole = (r) => {
    if (dirty) { Alert.alert('Unsaved changes', 'Save or discard your changes first.'); return; }
    setRole(r.role);
    setPerms(JSON.parse(JSON.stringify(r.permissions || {})));
  };

  const toggle = (mk, ak) => {
    setPerms(p => ({ ...p, [mk]: { ...(p[mk] || {}), [ak]: !(p[mk] || {})[ak] } }));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const d = unwrapObj(await call('PUT', `/role-permissions/${encodeURIComponent(role)}`, { permissions: perms }));
      setRoles(rs => rs.map(r => (r.role === role ? { ...r, permissions: d.permissions || perms } : r)));
      setDirty(false);
      Alert.alert('Saved', `Permissions for ${role} updated.`);
    } catch (e) { Alert.alert('Error', e?.message || 'Could not save.'); } finally { setSaving(false); }
  };

  const categories = [...new Set(modules.map(m => m.category))];

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.primary} />
      <View style={[s.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back}><Icon name="arrow-left" size={22} color="#fff" /></TouchableOpacity>
        <Text style={s.title}>Roles & Permissions</Text>
      </View>

      {loading ? <ActivityIndicator style={{ marginTop: 40 }} size="large" color={theme.colors.accent} /> : error ? (
        <View style={s.center}><Text style={s.err}>{error}</Text><PrimaryButton title="Retry" onPress={load} style={{ marginTop: 12 }} /></View>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={s.roleRow}>
            {roles.filter(r => !r.locked).map(r => (
              <TouchableOpacity key={r.role} style={[s.chip, role === r.role && s.chipOn]} onPress={() => pickRole(r)}>
                <Text style={[s.chipText, role === r.role && s.chipTextOn]}>{r.role}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 100 }}>
            {!canManage ? <Text style={s.note}>You can view permissions but not change them.</Text> : null}
            {categories.map(cat => (
              <View key={cat}>
                <Text style={s.cat}>{cat}</Text>
                {modules.filter(m => m.category === cat).map(m => {
                  const isOpen = !!open[m.key];
                  const on = m.actions.filter(a => perms[m.key]?.[a.key]).length;
                  return (
                    <View key={m.key} style={s.card}>
                      <TouchableOpacity style={s.cardHead} onPress={() => setOpen(o => ({ ...o, [m.key]: !isOpen }))}>
                        <Text style={s.modName}>{m.label}</Text>
                        <Text style={s.count}>{on}/{m.actions.length}</Text>
                        <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={theme.colors.textDisabled} />
                      </TouchableOpacity>
                      {isOpen ? m.actions.map(a => (
                        <View key={a.key} style={s.actRow}>
                          <Text style={s.actName}>{a.label}</Text>
                          <Switch
                            value={!!perms[m.key]?.[a.key]}
                            disabled={!canManage}
                            onValueChange={() => toggle(m.key, a.key)}
                            trackColor={{ true: theme.colors.accent }}
                          />
                        </View>
                      )) : null}
                    </View>
                  );
                })}
              </View>
            ))}
          </ScrollView>

          {canManage ? (
            <View style={[s.footer, { paddingBottom: 12 + insets.bottom }]}>
              <PrimaryButton title={dirty ? `Save ${role} permissions` : 'No changes'} disabled={!dirty} loading={saving} onPress={save} />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: theme.colors.primary, paddingHorizontal: 12, paddingBottom: 14, flexDirection: 'row', alignItems: 'center' },
  back: { padding: 6, marginRight: 4 },
  title: { flex: 1, color: '#fff', fontSize: 18, fontWeight: '800' },
  center: { alignItems: 'center', marginTop: 50, paddingHorizontal: 24 },
  err: { color: theme.colors.danger, textAlign: 'center' },
  note: { color: theme.colors.textSecondary, fontSize: 12, marginBottom: 8 },
  roleRow: { padding: 14, alignItems: 'center' },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, marginRight: 8 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextOn: { color: '#fff' },
  cat: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary, marginTop: 10, marginBottom: 6, textTransform: 'uppercase' },
  card: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 8 },
  cardHead: { flexDirection: 'row', alignItems: 'center', padding: 12 },
  modName: { flex: 1, fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary },
  count: { fontSize: 12, color: theme.colors.textSecondary, marginRight: 8 },
  actRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 4, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  actName: { flex: 1, fontSize: 13, color: theme.colors.textPrimary },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: theme.colors.border },
});
