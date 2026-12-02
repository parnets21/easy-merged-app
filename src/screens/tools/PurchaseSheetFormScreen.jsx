// src/screens/tools/PurchaseSheetFormScreen.jsx
//
// Purchase Sheet (Stone Calculator → Purchase) — supplier details, measurement
// rows with rate, GST and loading / unloading / transport / insurance charges.
// Saved sheets feed the Purchase Ledger, exactly like the web Stone Calculator.
import React, { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import { stoneService } from '../../services/stoneService';
import { UNITS, STONE_PRODUCTS, AREA_SYMBOL, unitLabel } from '../../utils/stoneCalc';
import { calcPurchase } from '../../utils/purchaseCalc';
import { inr } from '../../config/moduleKit';
import { theme } from '../../utils/theme';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const blankRow = () => ({ length: '', width: '', pieces: '1', purchaseRate: '', remarks: '' });

export default function PurchaseSheetFormScreen({ route, navigation }) {
  const editing = route.params?.sheet || null;
  const [f, setF] = useState(() => ({
    party: editing?.party || '', partyPhone: editing?.partyPhone || '', partyAddress: editing?.partyAddress || '', partyCity: editing?.partyCity || '',
    date: editing?.date || new Date().toISOString().slice(0, 10), product: editing?.product || 'granite', name: editing?.name || '',
    blockNo: editing?.blockNo || '', thickness: editing?.thickness || '',
    inputUnit: editing?.inputUnit || 'inch', outputUnit: editing?.outputUnit || 'feet',
    gstAmount: String(editing?.gstAmount ?? ''), loadingCharge: String(editing?.loadingCharge ?? ''), unloadingCharge: String(editing?.unloadingCharge ?? ''),
    transportCharge: String(editing?.transportCharge ?? ''), insuranceCharge: String(editing?.insuranceCharge ?? ''),
  }));
  const [rows, setRows] = useState(() => (editing?.rows?.length ? editing.rows.map(r => ({ ...blankRow(), ...r })) : [blankRow()]));
  const [saving, setSaving] = useState(false);

  const set = (k) => (t) => setF(p => ({ ...p, [k]: t }));
  const setRow = (i, k, t) => setRows(rs => rs.map((r, idx) => (idx === i ? { ...r, [k]: t } : r)));
  const calc = useMemo(() => calcPurchase({ ...f, rows }), [f, rows]);
  const areaSym = AREA_SYMBOL[f.outputUnit] || '';

  const save = async () => {
    if (!f.party.trim()) return Alert.alert('Required', 'Supplier name is required.');
    if (!/^\d{10}$/.test(f.partyPhone)) return Alert.alert('Required', 'Supplier mobile number must be exactly 10 digits.');
    if (!f.partyAddress.trim()) return Alert.alert('Required', 'Supplier address is required.');
    if (!DATE_RE.test(f.date)) return Alert.alert('Invalid', 'Date must be YYYY-MM-DD.');
    const used = rows.filter(r => r.length || r.width);
    if (!used.length) return Alert.alert('Required', 'Add at least one measurement row.');
    const bad = used.findIndex(r => !(parseFloat(r.length) > 0) || !(parseFloat(r.width) > 0));
    if (bad >= 0) return Alert.alert('Check row', `Row ${bad + 1}: length and width must be greater than 0.`);
    for (const k of ['gstAmount', 'loadingCharge', 'unloadingCharge', 'transportCharge', 'insuranceCharge']) {
      if (f[k] !== '' && (Number.isNaN(Number(f[k])) || Number(f[k]) < 0)) return Alert.alert('Invalid', 'Charges must be 0 or more.');
    }
    setSaving(true);
    try {
      const data = {
        ...f, party: f.party.trim(), partyPhone: f.partyPhone.trim(), partyAddress: f.partyAddress.trim(), partyCity: f.partyCity.trim(),
        sheetType: 'purchase', quantityOption: true, rows: used, total: calc.totalArea,
      };
      if (editing?.id) await stoneService.update(editing.id, data, editing.version); else await stoneService.create(data);
      Alert.alert('Saved', 'Purchase sheet saved. It now appears in the Purchase Ledger.', [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (e) { Alert.alert('Could not save', e?.message || 'Please try again.'); } finally { setSaving(false); }
  };

  const input = (label, key, props = {}) => (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput style={s.input} value={String(f[key] ?? '')} onChangeText={set(key)} placeholderTextColor={theme.colors.textDisabled} {...props} />
    </View>
  );

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title={editing ? 'Edit Purchase Sheet' : 'New Purchase Sheet'} subtitle="Feeds the Purchase Ledger" navigation={navigation} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Text style={s.section}>Supplier</Text>
        {input('Supplier name *', 'party')}
        {input('Mobile *', 'partyPhone', { keyboardType: 'number-pad', maxLength: 10 })}
        {input('Address *', 'partyAddress')}
        {input('City', 'partyCity')}

        <Text style={s.section}>Material</Text>
        <View style={s.chips}>
          {STONE_PRODUCTS.map(p => (
            <TouchableOpacity key={p.key} style={[s.chip, f.product === p.key && s.chipOn]} onPress={() => setF(x => ({ ...x, product: p.key }))}>
              <Text style={[s.chipText, f.product === p.key && s.chipTextOn]}>{p.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {input('Material name', 'name')}
        {input('Block no.', 'blockNo')}
        {input('Thickness', 'thickness')}
        {input('Date (YYYY-MM-DD) *', 'date')}

        <Text style={s.section}>Units</Text>
        <Text style={s.label}>Measured in</Text>
        <View style={s.chips}>
          {UNITS.map(u => (
            <TouchableOpacity key={u.key} style={[s.chip, f.inputUnit === u.key && s.chipOn]} onPress={() => setF(x => ({ ...x, inputUnit: u.key }))}>
              <Text style={[s.chipText, f.inputUnit === u.key && s.chipTextOn]}>{u.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={s.label}>Area shown in</Text>
        <View style={s.chips}>
          {UNITS.map(u => (
            <TouchableOpacity key={u.key} style={[s.chip, f.outputUnit === u.key && s.chipOn]} onPress={() => setF(x => ({ ...x, outputUnit: u.key }))}>
              <Text style={[s.chipText, f.outputUnit === u.key && s.chipTextOn]}>{u.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={s.section}>Measurements ({unitLabel(f.inputUnit)} → {areaSym})</Text>
        {rows.map((r, i) => {
          const c = calc.rows[i];
          return (
            <View key={i} style={s.card}>
              <View style={s.cardHead}>
                <Text style={s.cardNo}>Row {i + 1}</Text>
                {rows.length > 1 ? <TouchableOpacity onPress={() => setRows(rs => rs.filter((_, x) => x !== i))}><Icon name="delete-outline" size={20} color={theme.colors.danger} /></TouchableOpacity> : null}
              </View>
              <View style={s.row}>
                <View style={s.half}><Text style={s.subLabel}>Length</Text><TextInput style={s.input} keyboardType="decimal-pad" value={r.length} onChangeText={(t) => setRow(i, 'length', t)} /></View>
                <View style={s.half}><Text style={s.subLabel}>Width</Text><TextInput style={s.input} keyboardType="decimal-pad" value={r.width} onChangeText={(t) => setRow(i, 'width', t)} /></View>
              </View>
              <View style={s.row}>
                <View style={s.half}><Text style={s.subLabel}>Pieces</Text><TextInput style={s.input} keyboardType="number-pad" value={r.pieces} onChangeText={(t) => setRow(i, 'pieces', t)} /></View>
                <View style={s.half}><Text style={s.subLabel}>Rate (₹ / {areaSym})</Text><TextInput style={s.input} keyboardType="decimal-pad" value={r.purchaseRate} onChangeText={(t) => setRow(i, 'purchaseRate', t)} /></View>
              </View>
              <Text style={s.subLabel}>Remarks</Text>
              <TextInput style={s.input} value={r.remarks} onChangeText={(t) => setRow(i, 'remarks', t)} />
              {c ? <Text style={s.rowCalc}>Area {c.totalArea} {areaSym} · Amount {inr(c.amount)}</Text> : null}
            </View>
          );
        })}
        <TouchableOpacity style={s.add} onPress={() => setRows(rs => [...rs, blankRow()])}>
          <Icon name="plus" size={16} color={theme.colors.accent} /><Text style={s.addText}>Add row</Text>
        </TouchableOpacity>

        <Text style={s.section}>Taxes & charges</Text>
        {input('GST amount (₹)', 'gstAmount', { keyboardType: 'decimal-pad' })}
        {input('Loading (₹)', 'loadingCharge', { keyboardType: 'decimal-pad' })}
        {input('Unloading (₹)', 'unloadingCharge', { keyboardType: 'decimal-pad' })}
        {input('Transportation (₹)', 'transportCharge', { keyboardType: 'decimal-pad' })}
        {input('Insurance (₹)', 'insuranceCharge', { keyboardType: 'decimal-pad' })}

        <View style={s.totals}>
          {[['Total area', `${calc.totalArea} ${areaSym}`], ['Total pieces', String(calc.totalPieces)], ['Sub total', inr(calc.subTotal)], ['GST', inr(calc.gst)], ['Additional charges', inr(calc.additional)]]
            .map(([k, v]) => <View key={k} style={s.tRow}><Text style={s.tK}>{k}</Text><Text style={s.tV}>{v}</Text></View>)}
          <View style={[s.tRow, s.tLast]}><Text style={s.bold}>Final total</Text><Text style={s.bold}>{inr(calc.finalTotal)}</Text></View>
        </View>
        <PrimaryButton title="Save Purchase Sheet" loading={saving} onPress={save} />
      </ScrollView>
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
  card: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 10 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  cardNo: { fontWeight: '800', color: theme.colors.accent },
  row: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  half: { flex: 1 },
  rowCalc: { fontSize: 12, fontWeight: '700', color: theme.colors.textPrimary, marginTop: 6, textAlign: 'right' },
  add: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.colors.accent },
  addText: { color: theme.colors.accent, fontWeight: '700', marginLeft: 4 },
  totals: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginVertical: 14 },
  tRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  tLast: { borderTopWidth: 1, borderTopColor: theme.colors.border, marginTop: 6, paddingTop: 8 },
  tK: { fontSize: 13, color: theme.colors.textSecondary },
  tV: { fontSize: 13, color: theme.colors.textPrimary },
  bold: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary },
});
