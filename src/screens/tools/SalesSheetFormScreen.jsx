// src/screens/tools/SalesSheetFormScreen.jsx
//
// Sales Sheet (Stone Calculator -> Sales), same workflow and calculations as the web:
//   customer details -> add slabs (from purchased blocks, or by hand) -> rates -> GST + charges.
//   Area = length x width in the output unit, Amount = Area x Rate, Final = Sub Total + GST + charges.
// Saved sheets are listed in the Stone Calculator ("My Sheets") where they can be viewed, edited,
// deleted and printed / shared as an A4 PDF. Slabs taken from a purchased block are locked so they
// cannot be sold twice.
import React, { useMemo, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import AccessDenied from '../../components/AccessDenied';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import { inr } from '../../config/moduleKit';
import usePermissions from '../../hooks/usePermissions';
import { stoneService } from '../../services/stoneService';
import { calcSales, validateSalesSheet } from '../../utils/salesCalc';
import { AREA_SYMBOL, STONE_PRODUCTS, UNITS, unitLabel } from '../../utils/stoneCalc';
import { theme } from '../../utils/theme';
import SalesBlockPicker from './SalesBlockPicker';

const numOnly = (v) => String(v).replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
const blankRow = () => ({ slabNo: '', blockNo: '', thickness: '', length: '', width: '', salesRate: '', remarks: '' });

export default function SalesSheetFormScreen({ route, navigation }) {
  const editing = route.params?.sheet || null;
  const { can, canPerform } = usePermissions();
  const [f, setF] = useState(() => ({
    party: editing?.party || '', partyPhone: editing?.customerDetails?.phone || editing?.partyPhone || '',
    partyAddress: editing?.customerDetails?.address || editing?.partyAddress || '', partyCity: editing?.customerDetails?.city || editing?.partyCity || '',
    date: editing?.date || new Date().toISOString().slice(0, 10), product: editing?.product || route.params?.product || 'granite', name: editing?.name || '',
    inputUnit: editing?.inputUnit || 'inch', outputUnit: editing?.outputUnit || 'feet',
    gstAmount: String(editing?.gstAmount ?? ''), loadingCharge: String(editing?.loadingCharge ?? ''), unloadingCharge: String(editing?.unloadingCharge ?? ''),
    transportCharge: String(editing?.transportCharge ?? ''), insuranceCharge: String(editing?.insuranceCharge ?? ''),
  }));
  const [rows, setRows] = useState(() => (editing?.rows?.length ? editing.rows.map(r => ({ ...blankRow(), ...r })) : []));
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (k) => (t) => setF(p => ({ ...p, [k]: t }));
  const setRow = (i, k, t) => setRows(rs => rs.map((r, idx) => (idx === i ? { ...r, [k]: t } : r)));
  const calc = useMemo(() => calcSales({ ...f, rows }), [f, rows]);
  const aSym = AREA_SYMBOL[f.outputUnit] || '';

  if (!can('stone_calc')) return <AccessDenied navigation={navigation} />;
  const canSave = canPerform('stone_calc', 'create');

  const save = async () => {
    if (!canSave) return Alert.alert('Not allowed', 'You do not have permission to save Stone Calculator sheets.');
    const used = rows.filter(r => r.length || r.width);
    const problem = validateSalesSheet(f, rows);
    if (problem) return Alert.alert('Check the sheet', problem);
    setSaving(true);
    try {
      const data = {
        product: f.product, name: f.name.trim(), party: f.party.trim(), date: f.date, sheetType: 'sales',
        customerDetails: { name: f.party.trim(), phone: f.partyPhone.trim(), address: f.partyAddress.trim(), city: f.partyCity.trim() },
        inputUnit: f.inputUnit, outputUnit: f.outputUnit,
        gstPct: null, gstAmount: calc.gst, subTotal: calc.subTotal,
        loadingCharge: f.loadingCharge, unloadingCharge: f.unloadingCharge, transportCharge: f.transportCharge, insuranceCharge: f.insuranceCharge,
        finalTotal: calc.finalTotal, rows: used, total: calc.totalArea,
      };
      // The server numbers the sheet, locks the purchased slabs this sale uses (a slab can be sold only
      // once, even if the web saves at the same moment) and gives back the ones removed from it.
      const saved = editing?.id ? await stoneService.update(editing.id, data, editing.version) : await stoneService.create(data);
      if (!saved) throw new Error('This sheet no longer exists.');
      Alert.alert('Saved', `Sales sheet ${saved.sheetNo || ''} saved.`, [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (e) { Alert.alert('Could not save', e?.message || 'Please try again.'); } finally { setSaving(false); }
  };

  const input = (label, key, props = {}) => (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput style={s.input} value={String(f[key] ?? '')} onChangeText={set(key)} accessibilityLabel={label} placeholderTextColor={theme.colors.textDisabled} {...props} />
    </View>
  );
  const chips = (list, key) => (
    <View style={s.chips}>
      {list.map(o => (
        <TouchableOpacity key={o.key} style={[s.chip, f[key] === o.key && s.chipOn]} onPress={() => setF(x => ({ ...x, [key]: o.key }))}>
          <Text style={[s.chipText, f[key] === o.key && s.chipTextOn]}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title={editing ? 'Edit Sales Sheet' : 'New Sales Sheet'} subtitle={editing?.sheetNo || 'Stone Calculator'} navigation={navigation} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Text style={s.section}>Customer</Text>
        {input('Customer name *', 'party')}
        {input('Mobile', 'partyPhone', { keyboardType: 'number-pad', maxLength: 10 })}
        {input('City', 'partyCity')}
        {input('Address', 'partyAddress')}

        <Text style={s.section}>Material</Text>
        {chips(STONE_PRODUCTS, 'product')}
        {input('Material name', 'name')}
        {input('Date (YYYY-MM-DD) *', 'date')}

        <Text style={s.section}>Units</Text>
        <Text style={s.label}>Measured in</Text>
        {chips(UNITS, 'inputUnit')}
        <Text style={s.label}>Area shown in</Text>
        {chips(UNITS, 'outputUnit')}

        <Text style={s.section}>Slabs ({unitLabel(f.inputUnit)} → {aSym})</Text>
        {rows.length === 0 ? <Text style={s.empty}>No slabs yet. Add them from a purchased block or add a row by hand.</Text> : null}
        {rows.map((r, i) => {
          const c = calc.rows[i];
          return (
            <View key={i} style={s.card}>
              <View style={s.cardHead}>
                <Text style={s.cardNo}>{r.blockNo ? `Block ${r.blockNo} · ` : ''}Slab {r.slabNo || i + 1}{r.srcSheetId ? ' · from purchase' : ''}</Text>
                <TouchableOpacity onPress={() => setRows(rs => rs.filter((_, x) => x !== i))} accessibilityLabel={`Delete slab ${i + 1}`}>
                  <Icon name="delete-outline" size={20} color={theme.colors.danger} />
                </TouchableOpacity>
              </View>
              {!r.srcSheetId ? (
                <View style={s.row}>
                  <View style={s.half}><Text style={s.subLabel}>Block no.</Text><TextInput style={s.input} value={r.blockNo} onChangeText={(t) => setRow(i, 'blockNo', t)} /></View>
                  <View style={s.half}><Text style={s.subLabel}>Slab no.</Text><TextInput style={s.input} keyboardType="number-pad" value={r.slabNo} onChangeText={(t) => setRow(i, 'slabNo', t.replace(/\D/g, ''))} /></View>
                </View>
              ) : null}
              <View style={s.row}>
                <View style={s.half}><Text style={s.subLabel}>Length ({unitLabel(f.inputUnit)})</Text><TextInput style={s.input} keyboardType="decimal-pad" value={String(r.length ?? '')} onChangeText={(t) => setRow(i, 'length', numOnly(t))} /></View>
                <View style={s.half}><Text style={s.subLabel}>Width ({unitLabel(f.inputUnit)})</Text><TextInput style={s.input} keyboardType="decimal-pad" value={String(r.width ?? '')} onChangeText={(t) => setRow(i, 'width', numOnly(t))} /></View>
              </View>
              <View style={s.row}>
                <View style={s.half}><Text style={s.subLabel}>Rate (₹ / {aSym})</Text><TextInput style={s.input} keyboardType="decimal-pad" value={String(r.salesRate ?? '')} onChangeText={(t) => setRow(i, 'salesRate', numOnly(t))} /></View>
                <View style={s.half}><Text style={s.subLabel}>Thickness</Text><TextInput style={s.input} value={String(r.thickness ?? '')} onChangeText={(t) => setRow(i, 'thickness', t)} /></View>
              </View>
              <Text style={s.subLabel}>Remarks</Text>
              <TextInput style={s.input} value={String(r.remarks ?? '')} onChangeText={(t) => setRow(i, 'remarks', t)} />
              {c ? <Text style={s.rowCalc}>Area {c.area} {aSym} · Amount {inr(c.amount)}</Text> : null}
            </View>
          );
        })}
        <View style={s.addRow}>
          <TouchableOpacity style={[s.add, s.flex]} onPress={() => setPicker(true)}>
            <Icon name="cube-outline" size={16} color={theme.colors.accent} /><Text style={s.addText}>Add from block</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.add, s.flex]} onPress={() => setRows(rs => [...rs, blankRow()])}>
            <Icon name="plus" size={16} color={theme.colors.accent} /><Text style={s.addText}>Add row</Text>
          </TouchableOpacity>
        </View>

        <Text style={s.section}>GST & charges</Text>
        {input('GST amount (₹)', 'gstAmount', { keyboardType: 'decimal-pad' })}
        {input('Loading (₹)', 'loadingCharge', { keyboardType: 'decimal-pad' })}
        {input('Unloading (₹)', 'unloadingCharge', { keyboardType: 'decimal-pad' })}
        {input('Transportation (₹)', 'transportCharge', { keyboardType: 'decimal-pad' })}
        {input('Insurance (₹)', 'insuranceCharge', { keyboardType: 'decimal-pad' })}

        <View style={s.totals}>
          {[['Slabs', String(calc.totalSlabs)], [`Total area (${aSym})`, String(calc.totalArea)], ['Sub total', inr(calc.subTotal)], ['GST', inr(calc.gst)], ['Additional charges', inr(calc.additional)]]
            .map(([k, v]) => <View key={k} style={s.tRow}><Text style={s.tK}>{k}</Text><Text style={s.tV}>{v}</Text></View>)}
          <View style={[s.tRow, s.tLast]}><Text style={s.bold}>Final total</Text><Text style={s.bold}>{inr(calc.finalTotal)}</Text></View>
        </View>
        <PrimaryButton title={editing ? 'Save Changes' : 'Save Sales Sheet'} loading={saving} disabled={!canSave} onPress={save} />
      </ScrollView>
      <SalesBlockPicker
        visible={picker}
        material={f.product}
        existingRows={rows}
        inputUnit={f.inputUnit}
        outputUnit={f.outputUnit}
        onClose={() => setPicker(false)}
        onAdd={(added) => { setRows(rs => [...rs, ...added]); setPicker(false); }}
      />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  body: { padding: 16, paddingBottom: 60 },
  section: { fontSize: 13, fontWeight: '800', color: theme.colors.accent, marginTop: 14, marginBottom: 8, textTransform: 'uppercase' },
  field: { marginBottom: 10 },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginBottom: 5 },
  subLabel: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: theme.colors.textPrimary, backgroundColor: '#fff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, marginRight: 8, marginBottom: 8 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextOn: { color: '#fff' },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginVertical: 14 },
  card: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 10 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  cardNo: { fontWeight: '800', color: theme.colors.accent, flex: 1 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  half: { flex: 1 },
  flex: { flex: 1 },
  rowCalc: { fontSize: 12, fontWeight: '700', color: theme.colors.textPrimary, marginTop: 6, textAlign: 'right' },
  addRow: { flexDirection: 'row', gap: 10 },
  add: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.colors.accent },
  addText: { color: theme.colors.accent, fontWeight: '700', marginLeft: 4 },
  totals: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginVertical: 14 },
  tRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  tLast: { borderTopWidth: 1, borderTopColor: theme.colors.border, marginTop: 6, paddingTop: 8 },
  tK: { fontSize: 13, color: theme.colors.textSecondary },
  tV: { fontSize: 13, color: theme.colors.textPrimary },
  bold: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary },
});
