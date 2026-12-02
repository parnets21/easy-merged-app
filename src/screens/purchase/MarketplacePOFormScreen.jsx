// src/screens/purchase/MarketplacePOFormScreen.jsx
//
// Create / edit a Marketplace Purchase Order — same flow as the web "Create PO":
//   1. choose the seller whose enquiries are ready for a PO,
//   2. tick the enquiries, adjust quantity / discount per line,
//   3. add charges, delivery date, terms, address, notes,
//   4. prices, GST and totals come from POST /purchase-orders/marketplace/preview
//      (the server is the authority), then save / send to the seller.
// Owners and managers can send straight to the seller; other roles submit for approval.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text,
  TextInput, TouchableOpacity, View,
} from 'react-native';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import useAuth from '../../hooks/useAuth';
import { call, unwrapList, unwrapObj } from '../../services/moduleService';
import { inr } from '../../config/moduleKit';
import { theme } from '../../utils/theme';

const sid = (v) => String(v?._id || v || '');
const APPROVER_ROLES = ['Company Owner', 'Manager'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const sellerIdOf = (e) => sid(e?.seller_company_id || e?.company_id);
const sellerNameOf = (e) => e?.company_id?.name || e?.seller_name || 'Seller';

/** Same rule as the server / web: can the buyer put this enquiry on a new PO? */
function canRaisePO(e, user) {
  if (!e || !user?.company_id) return false;
  if (sid(e.buyer_company_id) !== sid(user.company_id)) return false;
  if (e.order_id || e.po_id) return false;
  if (e.status === 'Cancelled' || e.price_status === 'pending') return false;
  return ['Replied', 'Negotiation', 'Confirmed'].includes(e.status) || ['approved', 'rejected'].includes(e.price_status);
}

export default function MarketplacePOFormScreen({ route, navigation }) {
  const { user } = useAuth();
  const editing = route.params?.item || null;
  const approver = APPROVER_ROLES.includes(user?.role);

  const [loading, setLoading] = useState(!editing);
  const [loadErr, setLoadErr] = useState('');
  const [enquiries, setEnquiries] = useState([]);
  const [seller, setSeller] = useState(null);           // seller company id
  const [selected, setSelected] = useState(() => (editing ? (editing.items || []).map(i => sid(i.enquiry_id)) : []));
  const [edits, setEdits] = useState(() => (editing
    ? Object.fromEntries((editing.items || []).map(i => [sid(i.enquiry_id), { qty: String(i.quantity), discount: i.discount ? String(i.discount) : '' }]))
    : {}));
  const [extra, setExtra] = useState(() => ({
    freight_charges: editing ? String(editing.freight_charges || '') : '',
    other_charges: editing ? String(editing.other_charges || '') : '',
    expected_delivery_date: editing?.expected_delivery_date ? String(editing.expected_delivery_date).slice(0, 10) : '',
    payment_terms: editing ? editing.payment_terms || '' : 'Net 30',
    delivery_address: editing ? editing.delivery_address || '' : '',
    notes: editing ? editing.notes || '' : '',
  }));
  const [preview, setPreview] = useState(null);
  const [previewErr, setPreviewErr] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const reqNo = useRef(0);

  useEffect(() => {
    if (editing) return undefined;
    let alive = true;
    call('GET', '/enquiries', null, { limit: 200 })
      .then(res => { if (alive) setEnquiries(unwrapList(res)); })
      .catch(e => { if (alive) setLoadErr(e?.message || 'Could not load enquiries.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [editing]);

  const candidates = useMemo(() => enquiries.filter(e => canRaisePO(e, user)), [enquiries, user]);
  const sellers = useMemo(() => {
    const map = new Map();
    candidates.forEach(e => {
      const id = sellerIdOf(e);
      if (!map.has(id)) map.set(id, { id, name: sellerNameOf(e), count: 0 });
      map.get(id).count += 1;
    });
    return [...map.values()];
  }, [candidates]);

  const rows = useMemo(() => {
    if (editing) {
      return (editing.items || []).map(i => ({ id: sid(i.enquiry_id), code: i.enquiry_code, name: i.product_name, qty: i.quantity, unit: i.unit }));
    }
    return candidates.filter(e => sellerIdOf(e) === seller).map(e => ({ id: sid(e), code: e.enq_code, name: e.product_name, qty: e.qty, unit: e.unit }));
  }, [editing, candidates, seller]);

  const localProblem = useMemo(() => {
    if (!selected.length) return 'Select at least one product.';
    for (const id of selected) {
      const e = edits[id] || {};
      if (e.qty !== undefined && e.qty !== '' && !(Number(e.qty) > 0)) return 'Quantity must be greater than 0.';
      if (e.discount !== undefined && e.discount !== '' && !(Number(e.discount) >= 0 && Number(e.discount) <= 100)) return 'Discount must be between 0 and 100 %.';
    }
    if (extra.expected_delivery_date && !DATE_RE.test(extra.expected_delivery_date)) return 'Expected delivery must be YYYY-MM-DD.';
    return '';
  }, [selected, edits, extra.expected_delivery_date]);

  const payload = useMemo(() => ({
    enquiry_ids: selected,
    lines: selected.map(id => ({
      enquiry_id: id,
      ...(edits[id]?.qty !== undefined && edits[id]?.qty !== '' ? { qty: Number(edits[id].qty) } : {}),
      ...(edits[id]?.discount !== undefined && edits[id]?.discount !== '' ? { discount: Number(edits[id].discount) } : {}),
    })),
    freight_charges: Number(extra.freight_charges) || 0,
    other_charges: Number(extra.other_charges) || 0,
    expected_delivery_date: extra.expected_delivery_date || '',
    payment_terms: extra.payment_terms.trim(),
    delivery_address: extra.delivery_address.trim(),
    notes: extra.notes.trim(),
  }), [selected, edits, extra]);

  // Ask the server for prices and totals whenever the inputs change (debounced).
  useEffect(() => {
    if (localProblem) { setPreview(null); setPreviewErr(localProblem); return undefined; }
    const n = ++reqNo.current;
    const t = setTimeout(async () => {
      setPreviewing(true);
      try {
        const d = unwrapObj(await call('POST', '/purchase-orders/marketplace/preview', { ...payload, ...(editing ? { po_id: editing._id } : {}) }));
        if (n !== reqNo.current) return;
        setPreview(d); setPreviewErr('');
        setExtra(x => (x.delivery_address || !d?.delivery_address ? x : { ...x, delivery_address: d.delivery_address }));
      } catch (e) {
        if (n === reqNo.current) { setPreview(null); setPreviewErr(e?.message || 'Could not work out the PO.'); }
      } finally {
        if (n === reqNo.current) setPreviewing(false);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [payload, localProblem, editing]);

  const toggle = (id) => setSelected(sel => (sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]));
  const setEdit = (id, k, v) => setEdits(e => ({ ...e, [id]: { ...(e[id] || {}), [k]: v } }));
  const lineOf = (id) => (preview?.lines || []).find(l => sid(l.enquiry_id) === id);

  const submit = async (sendNow) => {
    if (localProblem) { Alert.alert('Please check', localProblem); return; }
    if (!preview) { Alert.alert('Please wait', previewErr || 'Prices are still loading.'); return; }
    setSaving(true);
    try {
      let res;
      if (editing) {
        res = await call('PUT', `/purchase-orders/marketplace/${editing._id}`, payload);
        if (sendNow) res = await call('PATCH', `/purchase-orders/marketplace/${editing._id}/send-to-seller`, { remarks: '' });
      } else {
        res = await call('POST', '/purchase-orders/marketplace', { ...payload, ...(sendNow ? { send_now: true } : {}) });
      }
      const doc = unwrapObj(res);
      Alert.alert('Saved', res?.message || 'Purchase order saved.', [{
        text: 'OK',
        onPress: () => (doc?._id
          ? navigation.replace('ModuleDetail', { moduleId: 'marketplacePOs', item: { ...(editing || {}), ...doc } })
          : navigation.goBack()),
      }]);
    } catch (e) {
      Alert.alert('Could not save the purchase order', e?.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const setX = (k) => (t) => setExtra(x => ({ ...x, [k]: t }));

  if (loading) return <View style={s.root}><ScreenHeader title="New Purchase Order" navigation={navigation} /><ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} /></View>;
  if (loadErr) return <View style={s.root}><ScreenHeader title="New Purchase Order" navigation={navigation} /><Text style={s.err}>{loadErr}</Text></View>;

  // Step 1 — pick the seller
  if (!editing && !seller) {
    return (
      <View style={s.root}>
        <ScreenHeader title="New Purchase Order" subtitle="Choose a seller" navigation={navigation} />
        <ScrollView contentContainerStyle={s.body}>
          <Text style={s.hint}>A purchase order is raised from your sent enquiries once the seller has replied or the price is decided. One PO covers one seller.</Text>
          {sellers.length === 0 ? <Text style={s.empty}>No enquiries are ready for a purchase order.</Text> : null}
          {sellers.map(x => (
            <TouchableOpacity key={x.id} style={s.sellerCard} onPress={() => { setSeller(x.id); setSelected(candidates.filter(e => sellerIdOf(e) === x.id).map(sid)); }}>
              <Text style={s.sellerName}>{x.name}</Text>
              <Text style={s.sellerSub}>{x.count} enquir{x.count === 1 ? 'y' : 'ies'} ready</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title={editing ? `Edit ${editing.po_number}` : 'New Purchase Order'} subtitle={preview?.seller?.name || ''} navigation={navigation} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {!approver ? <Text style={s.warn}>This PO will go to your Company Owner / Manager for approval before it is sent to the seller.</Text> : null}

        {preview ? (
          <View style={s.parties}>
            {[['Buyer', preview.buyer], ['Seller', preview.seller]].map(([t, p]) => (
              <View key={t} style={s.party}>
                <Text style={s.partyTag}>{t}</Text>
                <Text style={s.partyName}>{p?.name}{p?.company_code ? ` (${p.company_code})` : ''}</Text>
                <Text style={s.partySub}>{[p?.address, p?.city, p?.state, p?.pin_code].filter(Boolean).join(', ') || '—'}</Text>
                {p?.gst_number ? <Text style={s.partySub}>GSTIN {p.gst_number}</Text> : null}
              </View>
            ))}
          </View>
        ) : null}

        <Text style={s.section}>Products</Text>
        {rows.map(r => {
          const on = selected.includes(r.id);
          const l = on ? lineOf(r.id) : null;
          return (
            <View key={r.id} style={[s.card, !on && s.cardOff]}>
              <View style={s.cardHead}>
                <Switch value={on} onValueChange={() => toggle(r.id)} trackColor={{ true: theme.colors.accent }} />
                <View style={s.cardTitleWrap}>
                  <Text style={s.itemName}>{r.name}</Text>
                  <Text style={s.itemSub}>{[r.code, l?.product_code, l?.brand, l?.size, l?.surface].filter(Boolean).join(' · ')}</Text>
                </View>
              </View>
              <View style={s.row}>
                <View style={s.half}>
                  <Text style={s.subLabel}>Quantity ({r.unit})</Text>
                  <TextInput style={s.input} editable={on} keyboardType="decimal-pad" value={edits[r.id]?.qty ?? String(r.qty ?? '')} onChangeText={(t) => setEdit(r.id, 'qty', t)} />
                </View>
                <View style={s.half}>
                  <Text style={s.subLabel}>Discount %</Text>
                  <TextInput style={s.input} editable={on} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={theme.colors.textDisabled} value={edits[r.id]?.discount ?? ''} onChangeText={(t) => setEdit(r.id, 'discount', t)} />
                </View>
              </View>
              {l ? (
                <Text style={s.lineInfo}>
                  Rate {inr(l.rate)} · GST {l.gst_percent}% ({inr(l.gst_amount)}) · <Text style={s.bold}>{inr(l.amount)}</Text>
                  {l.price_source_label ? `\n${l.price_source_label}` : ''}
                </Text>
              ) : null}
            </View>
          );
        })}

        <Text style={s.section}>Delivery & charges</Text>
        <Text style={s.label}>Expected delivery (YYYY-MM-DD)</Text>
        <TextInput style={s.input} value={extra.expected_delivery_date} onChangeText={setX('expected_delivery_date')} placeholder="YYYY-MM-DD" placeholderTextColor={theme.colors.textDisabled} />
        <Text style={s.label}>Payment terms</Text>
        <TextInput style={s.input} value={extra.payment_terms} onChangeText={setX('payment_terms')} placeholder="e.g. Net 30, 50% advance" placeholderTextColor={theme.colors.textDisabled} />
        <View style={s.row}>
          <View style={s.half}>
            <Text style={s.label}>Freight (₹)</Text>
            <TextInput style={s.input} keyboardType="decimal-pad" value={extra.freight_charges} onChangeText={setX('freight_charges')} />
          </View>
          <View style={s.half}>
            <Text style={s.label}>Other charges (₹)</Text>
            <TextInput style={s.input} keyboardType="decimal-pad" value={extra.other_charges} onChangeText={setX('other_charges')} />
          </View>
        </View>
        <Text style={s.label}>Delivery address</Text>
        <TextInput style={[s.input, s.multi]} multiline value={extra.delivery_address} onChangeText={setX('delivery_address')} />
        <Text style={s.label}>Notes for the seller</Text>
        <TextInput style={[s.input, s.multi]} multiline value={extra.notes} onChangeText={setX('notes')} />

        <View style={s.totals}>
          <View style={s.totalHead}><Text style={s.bold}>Totals</Text>{previewing ? <ActivityIndicator size="small" color={theme.colors.accent} /> : null}</View>
          {previewErr && !previewing ? <Text style={s.err}>{previewErr}</Text> : null}
          {[
            ['Products', preview ? `${preview.lines.length} · ${preview.total_qty} qty` : '—'],
            ['Subtotal (after discount)', preview ? inr(preview.subtotal) : '—'],
            ['Discount', preview ? inr(preview.discount_total) : '—'],
            ['GST', preview ? inr(preview.gst_total) : '—'],
            ['Freight + other', preview ? inr(Number(preview.freight_charges) + Number(preview.other_charges)) : '—'],
          ].map(([k, v]) => <View key={k} style={s.totalRow}><Text style={s.totalK}>{k}</Text><Text style={s.totalV}>{v}</Text></View>)}
          <View style={[s.totalRow, s.grand]}><Text style={s.bold}>Grand total</Text><Text style={s.bold}>{preview ? inr(preview.grand_total) : '—'}</Text></View>
          <Text style={s.hint}>Prices and totals are calculated by the server from the approved enquiry prices.</Text>
        </View>

        {approver ? (
          <>
            <PrimaryButton title={editing ? 'Save changes' : 'Save as Draft'} variant="outline" loading={saving} disabled={!preview} onPress={() => submit(false)} style={s.btn} />
            <PrimaryButton title={editing ? 'Save & send to seller' : 'Create & send to seller'} loading={saving} disabled={!preview} onPress={() => submit(true)} style={s.btn} />
          </>
        ) : (
          <PrimaryButton title={editing ? 'Save changes' : 'Submit for approval'} loading={saving} disabled={!preview} onPress={() => submit(false)} style={s.btn} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  loader: { marginTop: 50 },
  err: { color: theme.colors.danger, fontSize: 12, marginVertical: 6 },
  body: { padding: 16, paddingBottom: 60 },
  hint: { fontSize: 12, color: theme.colors.textSecondary, marginVertical: 8, lineHeight: 18 },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 30 },
  warn: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1, borderRadius: 8, padding: 10, color: '#92400E', fontSize: 12, marginBottom: 12 },
  sellerCard: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 10 },
  sellerName: { fontSize: 15, fontWeight: '700', color: theme.colors.textPrimary },
  sellerSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 3 },
  parties: { marginBottom: 12 },
  party: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, padding: 10, marginBottom: 8 },
  partyTag: { fontSize: 11, color: theme.colors.textSecondary, fontWeight: '700' },
  partyName: { fontSize: 13, fontWeight: '800', color: theme.colors.textPrimary },
  partySub: { fontSize: 12, color: theme.colors.textSecondary },
  section: { fontSize: 13, fontWeight: '800', color: theme.colors.accent, marginTop: 14, marginBottom: 8, textTransform: 'uppercase' },
  card: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 10 },
  cardOff: { opacity: 0.55 },
  cardHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  cardTitleWrap: { flex: 1, marginLeft: 8 },
  itemName: { fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary },
  itemSub: { fontSize: 11, color: theme.colors.textSecondary },
  row: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  half: { flex: 1 },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginBottom: 5, marginTop: 8 },
  subLabel: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: theme.colors.textPrimary, backgroundColor: '#fff' },
  multi: { height: 70, textAlignVertical: 'top' },
  lineInfo: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 18 },
  bold: { fontWeight: '800', color: theme.colors.textPrimary },
  totals: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginTop: 14 },
  totalHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  totalK: { fontSize: 13, color: theme.colors.textSecondary },
  totalV: { fontSize: 13, color: theme.colors.textPrimary },
  grand: { borderTopWidth: 1, borderTopColor: theme.colors.border, marginTop: 6, paddingTop: 8 },
  btn: { marginTop: 12 },
});
