// src/screens/hr/PayrollScreen.jsx
//
// Salary / Payroll — same workflow as the web "Salary" tab of Employee Management:
//   pick a month → Generate payroll (the SERVER calculates PF / ESI / PT / LOP from
//   attendance and HR settings) → open a record to adjust bonus / TDS / other
//   deductions → mark it paid with date, mode and reference.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Modal, RefreshControl, ScrollView, StyleSheet, Text,
  TextInput, TouchableOpacity, View,
} from 'react-native';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import AccessDenied from '../../components/AccessDenied';
import usePermissions from '../../hooks/usePermissions';
import { call, unwrapList, unwrapObj } from '../../services/moduleService';
import { inr, nm, toneOf, EMP_LOOKUP } from '../../config/moduleKit';
import { theme } from '../../utils/theme';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MODES = ['Cash', 'Bank', 'UPI', 'Cheque'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const todayISO = () => new Date().toISOString().slice(0, 10);

const BREAKDOWN = [
  ['Basic', 'basic_salary'], ['HRA', 'hra'], ['Travel allowance', 'travel_allow'], ['Special allowance', 'special_allow'], ['Bonus', 'bonus'],
  ['Gross salary', 'gross_salary', true], ['PF (employee)', 'pf_deduction'], ['ESI (employee)', 'esi_deduction'], ['Professional tax', 'pt_deduction'],
  ['TDS', 'tds_deduction'], ['Absent deduction', 'absent_deduction'], ['Other deductions', 'other_deductions'],
  ['Total deductions', 'total_deductions', true], ['Net salary', 'net_salary', true], ['Employer cost', 'employer_cost'],
];

export default function PayrollScreen({ navigation }) {
  const { can, canPerform } = usePermissions();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);       // record in the detail modal
  const [mode, setMode] = useState('view');     // view | adjust | pay
  const [form, setForm] = useState({});
  const [genOpen, setGenOpen] = useState(false);
  const [emps, setEmps] = useState([]);
  const [picked, setPicked] = useState([]);

  const isFuture = year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth() + 1);
  const canGenerate = canPerform('employees', 'create');
  const canEdit = canPerform('employees', 'edit');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      setRows(unwrapList(await call('GET', '/employees/salary/records', null, { month, year, limit: 200 })));
    } catch (e) { setError(e?.message || 'Could not load payroll.'); } finally { setLoading(false); setRefreshing(false); }
  }, [month, year]);

  useEffect(() => { load(); }, [load]);

  const shift = (d) => {
    let m = month + d; let y = year;
    if (m < 1) { m = 12; y -= 1; } if (m > 12) { m = 1; y += 1; }
    setMonth(m); setYear(y);
  };

  const totals = useMemo(() => rows.reduce((t, r) => ({
    net: t.net + (Number(r.net_salary) || 0), paid: t.paid + (r.status === 'Paid' ? 1 : 0),
  }), { net: 0, paid: 0 }), [rows]);

  const openGenerate = async () => {
    setGenOpen(true);
    if (!emps.length) {
      try { setEmps(unwrapList(await call('GET', '/employees', null, EMP_LOOKUP.params))); } catch (_) { /* optional */ }
    }
  };

  const generate = async () => {
    if (isFuture) { Alert.alert('Not allowed', 'Salary cannot be processed for a future month.'); return; }
    setBusy(true);
    try {
      const res = await call('POST', '/employees/salary/records/generate', { month, year, ...(picked.length ? { employee_ids: picked } : {}) });
      setGenOpen(false); setPicked([]);
      Alert.alert('Payroll generated', res?.message || 'Done.');
      load(true);
    } catch (e) { Alert.alert('Could not generate payroll', e?.message || 'Please try again.'); } finally { setBusy(false); }
  };

  const openRecord = (r) => { setOpen(r); setMode('view'); setForm({ bonus: String(r.bonus || ''), tds_deduction: String(r.tds_deduction || ''), other_deductions: String(r.other_deductions || ''), payment_date: todayISO(), payment_mode: 'Bank', payment_reference: '' }); };

  const adjust = async () => {
    for (const k of ['bonus', 'tds_deduction', 'other_deductions']) {
      if (form[k] !== '' && (Number.isNaN(Number(form[k])) || Number(form[k]) < 0)) { Alert.alert('Invalid', 'Amounts must be 0 or more.'); return; }
    }
    setBusy(true);
    try {
      const res = unwrapObj(await call('PATCH', `/employees/salary/records/${open._id}/adjust`, {
        bonus: Number(form.bonus) || 0, tds_deduction: Number(form.tds_deduction) || 0, other_deductions: Number(form.other_deductions) || 0,
      }));
      setOpen(o => ({ ...o, ...(res && res._id ? res : {}) }));
      setMode('view'); load(true);
    } catch (e) { Alert.alert('Could not adjust', e?.message || 'Please try again.'); } finally { setBusy(false); }
  };

  const pay = async () => {
    if (!DATE_RE.test(form.payment_date)) { Alert.alert('Invalid', 'Payment date must be YYYY-MM-DD.'); return; }
    setBusy(true);
    try {
      await call('PATCH', `/employees/salary/records/${open._id}/pay`, {
        payment_date: form.payment_date, payment_mode: form.payment_mode, payment_reference: form.payment_reference.trim(),
      });
      setOpen(null); load(true);
      Alert.alert('Done', 'Salary marked as paid.');
    } catch (e) { Alert.alert('Could not mark as paid', e?.message || 'Please try again.'); } finally { setBusy(false); }
  };

  if (!can('employees')) return <AccessDenied navigation={navigation} />;

  return (
    <View style={s.root}>
      <ScreenHeader title="Salary / Payroll" navigation={navigation} />
      <View style={s.monthBar}>
        <TouchableOpacity onPress={() => shift(-1)} style={s.arrow}><Icon name="chevron-left" size={24} color={theme.colors.primary} /></TouchableOpacity>
        <Text style={s.monthText}>{MONTHS[month - 1]} {year}</Text>
        <TouchableOpacity onPress={() => shift(1)} style={s.arrow}><Icon name="chevron-right" size={24} color={theme.colors.primary} /></TouchableOpacity>
      </View>
      <View style={s.stats}>
        <View style={s.stat}><Text style={s.statV}>{rows.length}</Text><Text style={s.statK}>Records</Text></View>
        <View style={s.stat}><Text style={s.statV}>{totals.paid}/{rows.length}</Text><Text style={s.statK}>Paid</Text></View>
        <View style={s.stat}><Text style={s.statV}>{inr(totals.net)}</Text><Text style={s.statK}>Net payable</Text></View>
      </View>

      {loading ? <ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} /> : error ? (
        <View style={s.center}><Text style={s.err}>{error}</Text><PrimaryButton title="Retry" onPress={() => load()} style={s.retry} /></View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => String(r._id)}
          contentContainerStyle={s.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} colors={[theme.colors.accent]} />}
          ListEmptyComponent={<Text style={s.empty}>No salary records for this month. {canGenerate && !isFuture ? 'Tap "Generate payroll".' : ''}</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={s.card} onPress={() => openRecord(item)} activeOpacity={0.8}>
              <View style={s.cardMain}>
                <Text style={s.name}>{nm(item.employee_id) || 'Employee'}</Text>
                <Text style={s.sub}>{[item.employee_id?.emp_code, item.employee_id?.designation, `${item.paid_days ?? 0}/${item.working_days ?? 0} days`].filter(Boolean).join(' · ')}</Text>
              </View>
              <View style={s.right}>
                <Text style={s.net}>{inr(item.net_salary)}</Text>
                <Text style={[s.status, { color: toneOf(item.status) }]}>{item.status}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {canGenerate ? (
        <TouchableOpacity style={s.fab} onPress={openGenerate} activeOpacity={0.9}>
          <Icon name="cash-multiple" size={20} color="#fff" /><Text style={s.fabText}>Generate payroll</Text>
        </TouchableOpacity>
      ) : null}

      {/* Generate */}
      <Modal visible={genOpen} transparent animationType="slide" onRequestClose={() => setGenOpen(false)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Generate payroll — {MONTHS[month - 1]} {year}</Text>
            <Text style={s.hint}>Calculated by the server from attendance and HR settings. Records already paid are never changed. Leave everyone unselected to process all eligible employees.</Text>
            <ScrollView style={s.pickList}>
              {emps.map(e => {
                const on = picked.includes(e._id);
                return (
                  <TouchableOpacity key={e._id} style={s.pickRow} onPress={() => setPicked(p => (on ? p.filter(x => x !== e._id) : [...p, e._id]))}>
                    <Icon name={on ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color={on ? theme.colors.accent : theme.colors.textDisabled} />
                    <Text style={s.pickText}>{EMP_LOOKUP.label(e)}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <View style={s.btnRow}>
              <PrimaryButton title="Cancel" variant="outline" style={s.flex} onPress={() => setGenOpen(false)} />
              <PrimaryButton title={picked.length ? `Generate (${picked.length})` : 'Generate all'} style={s.flex} loading={busy} onPress={generate} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Record */}
      <Modal visible={!!open} transparent animationType="slide" onRequestClose={() => setOpen(null)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>{nm(open?.employee_id)} — {MONTHS[(open?.month || month) - 1]} {open?.year || year}</Text>
            <ScrollView style={s.pickList} keyboardShouldPersistTaps="handled">
              {mode === 'view' ? (
                <>
                  {BREAKDOWN.map(([label, key, bold]) => (
                    <View key={key} style={s.bRow}><Text style={[s.bK, bold && s.bold]}>{label}</Text><Text style={[s.bV, bold && s.bold]}>{inr(open?.[key])}</Text></View>
                  ))}
                  <Text style={s.hint}>
                    Working {open?.working_days} · Paid {open?.paid_days} · LOP {open?.lop_days} · Present {open?.present_days} · Absent {open?.absent_days} · Leave {open?.leave_days}
                  </Text>
                  {open?.status === 'Paid' ? <Text style={s.hint}>Paid on {open.payment_date ? new Date(open.payment_date).toLocaleDateString('en-IN') : '—'} by {open.payment_mode}{open.payment_reference ? ` · ${open.payment_reference}` : ''}</Text> : null}
                </>
              ) : mode === 'adjust' ? (
                <>
                  {[['Bonus (₹)', 'bonus'], ['TDS (₹)', 'tds_deduction'], ['Other deductions (₹)', 'other_deductions']].map(([l, k]) => (
                    <View key={k}><Text style={s.label}>{l}</Text><TextInput style={s.input} keyboardType="decimal-pad" value={form[k]} onChangeText={(t) => setForm(f => ({ ...f, [k]: t }))} /></View>
                  ))}
                  <Text style={s.hint}>Net pay is recalculated by the server.</Text>
                </>
              ) : (
                <>
                  <Text style={s.label}>Payment date (YYYY-MM-DD)</Text>
                  <TextInput style={s.input} value={form.payment_date} onChangeText={(t) => setForm(f => ({ ...f, payment_date: t }))} />
                  <Text style={s.label}>Payment mode</Text>
                  <View style={s.chips}>
                    {MODES.map(m => (
                      <TouchableOpacity key={m} style={[s.chip, form.payment_mode === m && s.chipOn]} onPress={() => setForm(f => ({ ...f, payment_mode: m }))}>
                        <Text style={[s.chipText, form.payment_mode === m && s.chipTextOn]}>{m}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={s.label}>Reference (optional)</Text>
                  <TextInput style={s.input} value={form.payment_reference} onChangeText={(t) => setForm(f => ({ ...f, payment_reference: t }))} />
                </>
              )}
            </ScrollView>
            <View style={s.btnRow}>
              {mode === 'view' ? (
                <>
                  <PrimaryButton title="Close" variant="outline" style={s.flex} onPress={() => setOpen(null)} />
                  {canEdit && open?.status !== 'Paid' ? <PrimaryButton title="Adjust" variant="outline" style={s.flex} onPress={() => setMode('adjust')} /> : null}
                  {canEdit && open?.status === 'Processed' ? <PrimaryButton title="Mark Paid" style={s.flex} onPress={() => setMode('pay')} /> : null}
                </>
              ) : (
                <>
                  <PrimaryButton title="Back" variant="outline" style={s.flex} onPress={() => setMode('view')} />
                  <PrimaryButton title={mode === 'adjust' ? 'Save' : 'Confirm Payment'} style={s.flex} loading={busy} onPress={mode === 'adjust' ? adjust : pay} />
                </>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', paddingVertical: 8 },
  arrow: { padding: 8 },
  monthText: { fontSize: 16, fontWeight: '800', color: theme.colors.textPrimary, minWidth: 170, textAlign: 'center' },
  stats: { flexDirection: 'row', padding: 12, gap: 10 },
  stat: { flex: 1, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 10, alignItems: 'center' },
  statV: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary },
  statK: { fontSize: 11, color: theme.colors.textSecondary },
  loader: { marginTop: 40 },
  center: { alignItems: 'center', margin: 24 },
  err: { color: theme.colors.danger, textAlign: 'center' },
  retry: { marginTop: 10, paddingHorizontal: 24 },
  list: { padding: 12, paddingBottom: 100 },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 40 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 10 },
  cardMain: { flex: 1 },
  name: { fontSize: 15, fontWeight: '700', color: theme.colors.textPrimary },
  sub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  right: { alignItems: 'flex-end' },
  net: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary },
  status: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  fab: { position: 'absolute', right: 16, bottom: 24, flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.accent, borderRadius: 28, paddingHorizontal: 18, paddingVertical: 12, elevation: 6 },
  fabText: { color: '#fff', fontWeight: '800', marginLeft: 6 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '88%' },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: 8, color: theme.colors.textPrimary },
  hint: { fontSize: 12, color: theme.colors.textSecondary, marginVertical: 8, lineHeight: 18 },
  pickList: { marginVertical: 6 },
  pickRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  pickText: { marginLeft: 10, fontSize: 14, color: theme.colors.textPrimary },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  flex: { flex: 1 },
  bRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  bK: { fontSize: 13, color: theme.colors.textSecondary },
  bV: { fontSize: 13, color: theme.colors.textPrimary },
  bold: { fontWeight: '800', color: theme.colors.textPrimary },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginTop: 10, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: theme.colors.textPrimary, backgroundColor: '#fff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, marginRight: 8, marginBottom: 8 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextOn: { color: '#fff' },
});
