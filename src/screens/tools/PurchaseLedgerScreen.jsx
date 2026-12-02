// src/screens/tools/PurchaseLedgerScreen.jsx
//
// Purchase Ledger — supplier-wise ledger for Stone Calculator purchase sheets
// (same as the web Tools → Purchase Ledger):
//   · every saved Purchase Sheet is grouped by supplier,
//   · payments made to a supplier are recorded here,
//   · total purchase, total paid and outstanding balance with full history.
// Like the web, the data is kept on the device, scoped to the signed-in user.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, FlatList, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import AccessDenied from '../../components/AccessDenied';
import LocalDataImportBanner from '../../components/LocalDataImportBanner';
import usePermissions from '../../hooks/usePermissions';
import { purchaseLedgerService } from '../../services/purchaseLedgerService';
import { stoneService } from '../../services/stoneService';
import { sheetAmount } from '../../utils/purchaseCalc';
import { fmtDate, inr } from '../../config/moduleKit';
import { theme } from '../../utils/theme';

const PAYMENT_MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Other'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const keyOf = (name) => (name || '').trim().toLowerCase();
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const materialName = (s) => (s.product === 'custom' && s.custom_type ? s.custom_type : (s.product ? s.product.charAt(0).toUpperCase() + s.product.slice(1) : 'Stone'));

export default function PurchaseLedgerScreen({ navigation }) {
  const { can, canPerform } = usePermissions();
  const canSave = canPerform('stone_calc', 'create');
  const canDelete = canPerform('stone_calc', 'delete');

  const [sheets, setSheets] = useState([]);
  const [payments, setPayments] = useState([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [payFor, setPayFor] = useState(null);
  const [form, setForm] = useState({});
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  // Purchases (saved Purchase Sheets) and payments both come from the server, shared with the web.
  const load = useCallback(async () => {
    try {
      const [list, pay] = await Promise.all([stoneService.list('purchase'), purchaseLedgerService.list()]);
      setSheets(list.filter(x => x.sheetType === 'purchase'));
      setPayments(pay);
      setLoadError('');
    } catch (e) { setLoadError(e?.message || 'Could not load the ledger.'); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { load(); }, [load]);


  const suppliers = useMemo(() => {
    const map = new Map();
    const ensure = (name) => {
      const k = keyOf(name) || 'unknown';
      if (!map.has(k)) map.set(k, { key: k, name: (name || '').trim() || 'Unknown Supplier', phone: '', address: '', city: '', purchases: [], payments: [] });
      return map.get(k);
    };
    sheets.forEach(sh => {
      const sup = ensure(sh.party);
      sup.phone = sup.phone || sh.partyPhone || ''; sup.address = sup.address || sh.partyAddress || ''; sup.city = sup.city || sh.partyCity || '';
      sup.purchases.push({ ...sh, amount: sheetAmount(sh) });
    });
    payments.forEach(p => ensure(p.supplier).payments.push(p));
    return [...map.values()].map(sp => {
      const totalPurchase = sp.purchases.reduce((a, x) => a + x.amount, 0);
      const totalPaid = sp.payments.reduce((a, x) => a + (Number(x.amount) || 0), 0);
      const dates = [...sp.purchases.map(x => x.date), ...sp.payments.map(x => x.date)].filter(Boolean).sort();
      return { ...sp, totalPurchase, totalPaid, outstanding: Math.round((totalPurchase - totalPaid) * 100) / 100, lastDate: dates[dates.length - 1] || '' };
    }).sort((a, b) => (b.lastDate || '').localeCompare(a.lastDate || ''));
  }, [sheets, payments]);

  const totals = useMemo(() => suppliers.reduce((a, x) => ({ purchase: a.purchase + x.totalPurchase, paid: a.paid + x.totalPaid, due: a.due + Math.max(0, x.outstanding) }), { purchase: 0, paid: 0, due: 0 }), [suppliers]);
  const filtered = suppliers.filter(x => {
    const n = search.trim().toLowerCase();
    return !n || x.name.toLowerCase().includes(n) || x.phone.includes(n) || x.city.toLowerCase().includes(n);
  });
  const current = selected ? suppliers.find(x => x.key === selected) : null;

  // clientId is made once per form: a double tap or a retry cannot record the payment twice.
  const openPay = (sup) => { setForm({ amount: '', date: new Date().toISOString().slice(0, 10), mode: 'Cash', reference: '', note: '', clientId: uid() }); setPayFor(sup); };
  const addPayment = async () => {
    const amount = Number(form.amount);
    if (!(amount > 0)) return Alert.alert('Invalid', 'Enter an amount greater than 0.');
    if (!DATE_RE.test(form.date)) return Alert.alert('Invalid', 'Date must be YYYY-MM-DD.');
    if (saving) return;
    setSaving(true);
    try {
      await purchaseLedgerService.create({ supplier: payFor.name, date: form.date, amount, mode: form.mode, reference: form.reference.trim(), note: form.note.trim(), clientId: form.clientId });
      setPayFor(null);
      await load();
    } catch (e) { Alert.alert('Could not save the payment', e?.message || 'Please try again.'); } finally { setSaving(false); }
  };
  const deletePayment = (p) => Alert.alert('Delete payment', 'Delete this payment entry?', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await purchaseLedgerService.remove(p.id); await load(); } catch (e) { Alert.alert('Could not delete', e?.message || 'Please try again.'); }
    } },
  ]);

  if (!can('stone_calc')) return <AccessDenied navigation={navigation} />;

  // ── Supplier detail ──────────────────────────────────────────────
  if (current) {
    const entries = [
      ...current.purchases.map(p => ({ kind: 'purchase', id: p.id, date: p.date, label: `${materialName(p)} — ${p.name || p.party}`, debit: p.amount, credit: 0, sheet: p })),
      ...current.payments.map(p => ({ kind: 'payment', id: p.id, date: p.date, label: `Payment · ${p.mode}${p.reference ? ` · ${p.reference}` : ''}`, debit: 0, credit: Number(p.amount) || 0, pay: p })),
    ].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    let running = 0;
    const withBal = entries.map(e => { running += e.debit - e.credit; return { ...e, balance: Math.round(running * 100) / 100 }; });
    return (
      <View style={s.root}>
        <ScreenHeader title={current.name} subtitle={[current.phone, current.city].filter(Boolean).join(' · ')} navigation={{ goBack: () => setSelected(null) }} />
        <ScrollView contentContainerStyle={s.body}>
          <View style={s.stats}>
            <View style={s.stat}><Text style={s.statV}>{inr(current.totalPurchase)}</Text><Text style={s.statK}>Total purchase</Text></View>
            <View style={s.stat}><Text style={s.statV}>{inr(current.totalPaid)}</Text><Text style={s.statK}>Paid</Text></View>
            <View style={s.stat}><Text style={[s.statV, { color: current.outstanding > 0 ? theme.colors.danger : theme.colors.success }]}>{inr(current.outstanding)}</Text><Text style={s.statK}>Outstanding</Text></View>
          </View>
          {current.address ? <Text style={s.hint}>{current.address}</Text> : null}
          {canSave ? <PrimaryButton title="Record Payment" onPress={() => openPay(current)} style={s.btn} /> : null}
          <Text style={s.section}>Ledger</Text>
          {withBal.length === 0 ? <Text style={s.empty}>No entries yet.</Text> : withBal.map(e => (
            <TouchableOpacity key={e.id} style={s.entry} disabled={e.kind !== 'purchase'} onPress={() => navigation.navigate('PurchaseSheetForm', { sheet: e.sheet })}>
              <View style={s.entryMain}>
                <Text style={s.entryLabel}>{e.label}</Text>
                <Text style={s.entrySub}>{fmtDate(e.date)} · Balance {inr(e.balance)}</Text>
              </View>
              <Text style={[s.amt, { color: e.kind === 'purchase' ? theme.colors.danger : theme.colors.success }]}>{e.kind === 'purchase' ? '+' : '−'} {inr(e.kind === 'purchase' ? e.debit : e.credit)}</Text>
              {e.kind === 'payment' && canDelete ? <TouchableOpacity onPress={() => deletePayment(e.pay)} style={s.del} accessibilityLabel="Delete payment"><Icon name="delete-outline" size={20} color={theme.colors.danger} /></TouchableOpacity> : null}
            </TouchableOpacity>
          ))}
        </ScrollView>
        {payModal()}
      </View>
    );
  }

  function payModal() {
    return (
      <Modal visible={!!payFor} transparent animationType="slide" onRequestClose={() => setPayFor(null)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Payment to {payFor?.name}</Text>
            <Text style={s.label}>Amount (₹) *</Text>
            <TextInput style={s.input} keyboardType="decimal-pad" value={form.amount} onChangeText={(t) => setForm(f => ({ ...f, amount: t }))} />
            <Text style={s.label}>Date (YYYY-MM-DD)</Text>
            <TextInput style={s.input} value={form.date} onChangeText={(t) => setForm(f => ({ ...f, date: t }))} />
            <Text style={s.label}>Mode</Text>
            <View style={s.chips}>
              {PAYMENT_MODES.map(m => (
                <TouchableOpacity key={m} style={[s.chip, form.mode === m && s.chipOn]} onPress={() => setForm(f => ({ ...f, mode: m }))}>
                  <Text style={[s.chipText, form.mode === m && s.chipTextOn]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={s.label}>Reference</Text>
            <TextInput style={s.input} value={form.reference} onChangeText={(t) => setForm(f => ({ ...f, reference: t }))} />
            <Text style={s.label}>Note</Text>
            <TextInput style={s.input} value={form.note} onChangeText={(t) => setForm(f => ({ ...f, note: t }))} />
            <View style={s.btnRow}>
              <PrimaryButton title="Cancel" variant="outline" style={s.flex} onPress={() => setPayFor(null)} />
              <PrimaryButton title="Save" style={s.flex} loading={saving} onPress={addPayment} />
            </View>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <View style={s.root}>
      <ScreenHeader title="Purchase Ledger" subtitle="Supplier-wise purchases, payments and outstanding" navigation={navigation} />
      <View style={s.pad}><LocalDataImportBanner onImported={load} /></View>
      {loadError ? <TouchableOpacity onPress={load} style={s.errBox}><Text style={s.errText}>{loadError} Tap to retry.</Text></TouchableOpacity> : null}
      <View style={s.stats}>
        <View style={s.stat}><Text style={s.statV}>{inr(totals.purchase)}</Text><Text style={s.statK}>Purchase</Text></View>
        <View style={s.stat}><Text style={s.statV}>{inr(totals.paid)}</Text><Text style={s.statK}>Paid</Text></View>
        <View style={s.stat}><Text style={[s.statV, { color: theme.colors.danger }]}>{inr(totals.due)}</Text><Text style={s.statK}>Outstanding</Text></View>
      </View>
      <View style={s.searchWrap}>
        <Icon name="magnify" size={18} color={theme.colors.textDisabled} />
        <TextInput style={s.searchInput} placeholder="Search supplier, mobile or city…" placeholderTextColor={theme.colors.textDisabled} value={search} onChangeText={setSearch} />
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(x) => x.key}
        contentContainerStyle={s.list}
        ListEmptyComponent={<Text style={s.empty}>No purchase sheets yet. Tap "New Purchase Sheet" to add one — it appears here automatically.</Text>}
        renderItem={({ item }) => (
          <TouchableOpacity style={s.card} onPress={() => setSelected(item.key)} activeOpacity={0.8}>
            <View style={s.entryMain}>
              <Text style={s.entryLabel}>{item.name}</Text>
              <Text style={s.entrySub}>{[item.phone, item.city, `${item.purchases.length} bill(s)`].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={s.right}>
              <Text style={s.entryLabel}>{inr(item.totalPurchase)}</Text>
              <Text style={[s.entrySub, { color: item.outstanding > 0 ? theme.colors.danger : theme.colors.success }]}>Due {inr(item.outstanding)}</Text>
            </View>
          </TouchableOpacity>
        )}
      />
      <TouchableOpacity style={s.fab} onPress={() => navigation.navigate('PurchaseSheetForm')} activeOpacity={0.9}>
        <Icon name="plus" size={20} color="#fff" /><Text style={s.fabText}>New Purchase Sheet</Text>
      </TouchableOpacity>
      {payModal()}
    </View>
  );
}

const s = StyleSheet.create({
  pad: { paddingHorizontal: 12, paddingTop: 12 },
  errBox: { backgroundColor: '#FEF2F2', borderColor: '#FECACA', borderWidth: 1, borderRadius: 10, padding: 12, marginHorizontal: 12, marginTop: 8 },
  errText: { color: '#B91C1C', fontSize: 12.5, fontWeight: '600' },
  root: { flex: 1, backgroundColor: theme.colors.background },
  body: { padding: 14, paddingBottom: 50 },
  stats: { flexDirection: 'row', padding: 12, gap: 10 },
  stat: { flex: 1, backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 10, alignItems: 'center' },
  statV: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary },
  statK: { fontSize: 11, color: theme.colors.textSecondary },
  searchWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', marginHorizontal: 12, borderRadius: 10, paddingHorizontal: 10, borderWidth: 1, borderColor: theme.colors.border },
  searchInput: { flex: 1, paddingVertical: 9, paddingHorizontal: 8, fontSize: 14, color: theme.colors.textPrimary },
  list: { padding: 12, paddingBottom: 100 },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 40, paddingHorizontal: 20 },
  hint: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 8 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 10 },
  entry: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 8 },
  entryMain: { flex: 1 },
  entryLabel: { fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary },
  entrySub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  right: { alignItems: 'flex-end' },
  amt: { fontSize: 13, fontWeight: '800' },
  del: { marginLeft: 10, padding: 4 },
  section: { fontSize: 13, fontWeight: '800', color: theme.colors.accent, marginTop: 14, marginBottom: 8, textTransform: 'uppercase' },
  btn: { marginTop: 4 },
  fab: { position: 'absolute', right: 16, bottom: 24, flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.accent, borderRadius: 28, paddingHorizontal: 18, paddingVertical: 12, elevation: 6 },
  fabText: { color: '#fff', fontWeight: '800', marginLeft: 6 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18 },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: 6, color: theme.colors.textPrimary },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginTop: 10, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: theme.colors.textPrimary, backgroundColor: '#fff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, marginRight: 8, marginBottom: 8 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextOn: { color: '#fff' },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  flex: { flex: 1 },
});
