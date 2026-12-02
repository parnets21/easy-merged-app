// src/screens/hr/OnboardingDetailScreen.jsx
// Onboarding checklist for one employee (same API as the web):
//   GET   /employees/onboarding/:employeeId
//   PATCH /employees/onboarding/:employeeId/items/:docCode  { status: Pending|Issued|Signed|Waived, note }
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import usePermissions from '../../hooks/usePermissions';
import { call, unwrapObj } from '../../services/moduleService';
import { toneOf } from '../../config/moduleKit';
import { theme } from '../../utils/theme';

const STATUSES = ['Pending', 'Issued', 'Signed', 'Waived'];

export default function OnboardingDetailScreen({ route, navigation }) {
  const { employeeId, name } = route.params || {};
  const { canPerform } = usePermissions();
  const canEdit = canPerform('onboarding', 'edit');
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setError('');
    try { setDoc(unwrapObj(await call('GET', `/employees/onboarding/${employeeId}`))); } catch (e) { setError(e?.message || 'Could not load the checklist.'); }
  }, [employeeId]);
  useEffect(() => { load(); }, [load]);

  const setStatus = async (item, status) => {
    if (item.status === status) return;
    setBusy(item.doc_code);
    try {
      setDoc(unwrapObj(await call('PATCH', `/employees/onboarding/${employeeId}/items/${item.doc_code}`, { status })));
    } catch (e) { Alert.alert('Could not update', e?.message || 'Please try again.'); } finally { setBusy(''); }
  };

  const items = doc?.checklist || doc?.items || [];

  return (
    <View style={s.root}>
      <ScreenHeader title={name || 'Onboarding'} subtitle={doc?.progress != null ? `${doc.progress}% complete` : ''} navigation={navigation} />
      {error ? <View style={s.center}><Text style={s.err}>{error}</Text><PrimaryButton title="Retry" onPress={load} style={s.retry} /></View>
        : !doc ? <ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} /> : (
          <ScrollView contentContainerStyle={s.body}>
            {items.map(it => (
              <View key={it.doc_code} style={s.card}>
                <View style={s.head}>
                  <Text style={s.label}>{it.label || it.doc_code}</Text>
                  <Text style={[s.status, { color: toneOf(it.status) }]}>{it.status}</Text>
                </View>
                {it.issued_at ? <Text style={s.sub}>Updated {new Date(it.issued_at).toLocaleDateString('en-IN')}</Text> : null}
                {canEdit ? (
                  <View style={s.chips}>
                    {STATUSES.map(st => (
                      <TouchableOpacity key={st} disabled={busy === it.doc_code} style={[s.chip, it.status === st && s.chipOn]} onPress={() => setStatus(it, st)}>
                        <Text style={[s.chipText, it.status === st && s.chipTextOn]}>{st}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
                <TouchableOpacity onPress={() => navigation.navigate('EmployeeDocuments', { employeeId, docCode: it.doc_code })}>
                  <Text style={s.link}>Open this document in the vault ›</Text>
                </TouchableOpacity>
              </View>
            ))}
            {items.length === 0 ? <Text style={s.empty}>No checklist items.</Text> : null}
          </ScrollView>
        )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  loader: { marginTop: 50 },
  center: { alignItems: 'center', margin: 24 },
  err: { color: theme.colors.danger, textAlign: 'center' },
  retry: { marginTop: 10, paddingHorizontal: 24 },
  body: { padding: 14, paddingBottom: 40 },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 30 },
  card: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 10 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { flex: 1, fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary },
  status: { fontSize: 12, fontWeight: '800' },
  sub: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, marginRight: 8, marginBottom: 6 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextOn: { color: '#fff' },
  link: { color: theme.colors.accent, fontSize: 12, fontWeight: '700', marginTop: 4 },
});
