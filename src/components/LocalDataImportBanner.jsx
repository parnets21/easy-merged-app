// src/components/LocalDataImportBanner.jsx
//
// Shown when sheets or ledger payments exist only on this phone (saved by an older version of the
// app). One tap sends them to the server so they also appear on the web and on other phones.
// The copies on the phone are kept.
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import usePermissions from '../hooks/usePermissions';
import useAuth from '../hooks/useAuth';
import { importLocalData, pendingLocalData } from '../utils/stoneImport';
import { theme } from '../utils/theme';

export default function LocalDataImportBanner({ onImported }) {
  const { user } = useAuth();
  const { canPerform } = usePermissions();
  const [pending, setPending] = useState({ sheets: 0, payments: 0 });
  const [busy, setBusy] = useState(false);
  const userId = user?._id;

  const check = useCallback(async () => {
    try { setPending(await pendingLocalData(userId)); } catch { setPending({ sheets: 0, payments: 0 }); }
  }, [userId]);
  useEffect(() => { check(); }, [check]);

  if (!pending.sheets && !pending.payments) return null;
  if (!canPerform('stone_calc', 'create')) return null;

  const run = async () => {
    setBusy(true);
    try {
      const r = await importLocalData(userId);
      const failed = r.sheets.failed.length + r.payments.failed.length;
      const lines = [
        `Sheets: ${r.sheets.created} imported, ${r.sheets.existing} already on the server.`,
        `Payments: ${r.payments.created} imported, ${r.payments.existing} already on the server.`,
      ];
      if (r.warnings.length) lines.push(`${r.warnings.length} slab link(s) could not be kept (the slab was already sold elsewhere or its purchase sheet was missing).`);
      if (failed) lines.push(`${failed} item(s) could not be imported: ${[...r.sheets.failed, ...r.payments.failed].slice(0, 3).map(f => f.reason).join(' ')}`);
      lines.push('Your copies on this phone were kept.');
      Alert.alert('Import finished', lines.join('\n'));
      await check();
      onImported?.();
    } catch (e) {
      Alert.alert('Import failed', e?.message || 'Please check your connection and try again. Nothing was removed from this phone.');
    } finally { setBusy(false); }
  };

  const confirm = () => Alert.alert(
    'Share with web and other phones?',
    `${pending.sheets} sheet(s) and ${pending.payments} payment(s) are saved only on this phone. Import them to the server so they show everywhere? Your copies on this phone are kept.`,
    [{ text: 'Not now', style: 'cancel' }, { text: 'Import', onPress: run }],
  );

  return (
    <View style={s.box}>
      <View style={s.text}>
        <Text style={s.title}>Saved only on this phone</Text>
        <Text style={s.sub}>{pending.sheets} sheet(s), {pending.payments} payment(s)</Text>
      </View>
      <TouchableOpacity style={s.btn} onPress={confirm} disabled={busy} activeOpacity={0.85}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Import</Text>}
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF7ED', borderColor: '#FED7AA', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 14 },
  text: { flex: 1 },
  title: { fontSize: 13.5, fontWeight: '800', color: theme.colors.textPrimary },
  sub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  btn: { backgroundColor: theme.colors.accent, borderRadius: 8, paddingHorizontal: 18, paddingVertical: 9, minWidth: 80, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
