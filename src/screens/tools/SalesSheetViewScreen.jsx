// src/screens/tools/SalesSheetViewScreen.jsx
// Read-only bill of a saved Sales Sheet (grouped by block) with PDF share / print, Edit and Delete.
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import AccessDenied from '../../components/AccessDenied';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import { fmtDate, inr } from '../../config/moduleKit';
import usePermissions from '../../hooks/usePermissions';
import { stoneService } from '../../services/stoneService';
import { calcSales } from '../../utils/salesCalc';
import { shareSalesSheetPdf } from '../../utils/salesSheetPdf';
import { AREA_SYMBOL, unitLabel } from '../../utils/stoneCalc';
import { theme } from '../../utils/theme';

export default function SalesSheetViewScreen({ route, navigation }) {
  const id = route.params?.sheetId;
  const { can, canPerform } = usePermissions();
  const [sheet, setSheet] = useState(undefined);   // undefined = loading, null = not found
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    let alive = true;
    stoneService.get(id).then(s => { if (alive) setSheet(s); }).catch(() => { if (alive) setSheet(null); });
    return () => { alive = false; };
  }, [id]));

  if (!can('stone_calc')) return <AccessDenied navigation={navigation} />;
  if (sheet === undefined) return <View style={s.root}><ScreenHeader title="Sales Sheet" navigation={navigation} /><ActivityIndicator style={s.loader} color={theme.colors.accent} size="large" /></View>;
  if (!sheet) return <View style={s.root}><ScreenHeader title="Sales Sheet" navigation={navigation} /><Text style={s.err}>This sheet was not found.</Text></View>;

  const c = calcSales(sheet);
  const aSym = AREA_SYMBOL[sheet.outputUnit || 'feet'] || '';
  const inLbl = unitLabel(sheet.inputUnit || 'inch');
  const cust = sheet.customerDetails || { name: sheet.party };
  const rows = sheet.rows || [];

  const share = async () => {
    setBusy(true);
    try { await shareSalesSheetPdf(sheet); } catch (e) { Alert.alert('Could not create the PDF', e?.message || 'Please try again.'); } finally { setBusy(false); }
  };
  const remove = () => Alert.alert('Delete sheet', `Delete sales sheet ${sheet.sheetNo || ''} for ${sheet.party}? Its slabs become available again.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await stoneService.remove(sheet.id); navigation.goBack(); }
      catch (e) { Alert.alert('Could not delete', e?.message || 'Please try again.'); }
    } },
  ]);

  return (
    <View style={s.root}>
      <ScreenHeader title={`Sales Sheet ${sheet.sheetNo || ''}`.trim()} subtitle={cust.name || sheet.party} navigation={navigation} />
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.card}>
          <Row k="Sheet no." v={sheet.sheetNo} />
          <Row k="Date" v={fmtDate(sheet.date)} />
          <Row k="Customer" v={cust.name || sheet.party} />
          <Row k="Mobile" v={cust.phone} />
          <Row k="Address" v={[cust.address, cust.city].filter(Boolean).join(', ')} />
          <Row k="Material" v={`${(sheet.product || '').replace(/^./, ch => ch.toUpperCase())}${sheet.name ? ` · ${sheet.name}` : ''}`} />
        </View>
        {c.groups.map(g => (
          <View key={g.blockNo || '__other'} style={s.card}>
            <Text style={s.section}>{g.blockNo ? `Block ${g.blockNo}` : 'Other slabs'}</Text>
            {g.idxs.map((i, n) => {
              const r = rows[i]; const k = c.rows[i];
              return (
                <View key={i} style={s.slab}>
                  <Text style={s.slabName}>{n + 1}. {r.slabNo ? `Slab ${r.slabNo}` : 'Slab'} · {r.length} × {r.width} {inLbl}</Text>
                  <Text style={s.sub}>Area {k.area} {aSym} × ₹{k.rate} = <Text style={s.bold}>{inr(k.amount)}</Text></Text>
                </View>
              );
            })}
            <Row k={`Block total · ${g.area} ${aSym}`} v={inr(g.amount)} bold />
          </View>
        ))}
        <View style={s.card}>
          <Row k="Slabs" v={String(c.totalSlabs)} />
          <Row k={`Total area (${aSym})`} v={String(c.totalArea)} />
          <Row k="Sub total" v={inr(c.subTotal)} />
          <Row k="GST" v={inr(c.gst)} />
          <Row k="Loading" v={inr(c.loading)} />
          <Row k="Unloading" v={inr(c.unloading)} />
          <Row k="Transportation" v={inr(c.transport)} />
          <Row k="Insurance" v={inr(c.insurance)} />
          <Row k="Final total" v={inr(c.finalTotal)} bold />
        </View>
        <PrimaryButton title="Print / Share PDF (A4)" loading={busy} onPress={share} style={s.btn} />
        {canPerform('stone_calc', 'create') ? <PrimaryButton title="Edit" variant="outline" style={s.btn} onPress={() => navigation.navigate('SalesSheetForm', { sheet })} /> : null}
        {canPerform('stone_calc', 'delete') ? <PrimaryButton title="Delete" variant="outline" style={[s.btn, s.danger]} onPress={remove} /> : null}
      </ScrollView>
    </View>
  );
}

function Row({ k, v, bold }) {
  if (v === undefined || v === null || v === '') return null;
  return (
    <View style={s.row}>
      <Text style={[s.k, bold && s.bold]}>{k}</Text>
      <Text style={[s.v, bold && s.bold]}>{String(v)}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  loader: { marginTop: 50 },
  err: { textAlign: 'center', color: theme.colors.danger, margin: 24 },
  body: { padding: 14, paddingBottom: 50 },
  card: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 12 },
  section: { fontSize: 14, fontWeight: '800', color: theme.colors.accent, marginBottom: 6 },
  slab: { paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  slabName: { fontSize: 13, fontWeight: '700', color: theme.colors.textPrimary },
  sub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  k: { flex: 1, fontSize: 12.5, color: theme.colors.textSecondary },
  v: { fontSize: 12.5, color: theme.colors.textPrimary, fontWeight: '600', textAlign: 'right', flexShrink: 1 },
  bold: { fontWeight: '800', color: theme.colors.textPrimary },
  btn: { marginTop: 10 },
  danger: { borderColor: theme.colors.danger },
});
