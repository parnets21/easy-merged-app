// src/screens/purchase/GRNFormScreen.jsx
//
// New / edit Goods Receipt (GRN) — same flow as the web GRN page:
//   pick a Purchase Order (internal supplier PO or accepted Marketplace PO) →
//   lines are pre-filled from the PO → enter received / short / damaged qty,
//   batch / lot / shade / caliber / grade → save as draft or submit for approval.
// Approving the GRN (detail screen) is what adds stock, exactly like the web.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import { call, unwrapList, unwrapObj } from '../../services/moduleService';
import { theme } from '../../utils/theme';

const RECEIVABLE = ['Accepted', 'Processing', 'Partially Dispatched', 'Dispatched'];
const CREATE_PRODUCT = '__create__';
const sid = (v) => String(v?._id || v || '');
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r3 = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
const today = () => new Date().toISOString().slice(0, 10);
const isMarketplace = (po) => po?.po_type === 'Marketplace';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Marketplace: accepted PO lines that still have something to receive.
const grnLinesFor = (po) => (po?.items || [])
  .filter(i => i.line_status === 'Accepted' && r3(num(i.quantity) - num(i.received_qty)) > 0)
  .map(i => ({
    po_line_id: i.line_id, product_name: i.product_name, product_code: i.product_code || '',
    buyer_product_id: sid(i.buyer_product_id), ordered_qty: num(i.quantity), already_received: num(i.received_qty),
    remaining: r3(num(i.quantity) - num(i.received_qty)), unit: i.unit || 'Box',
    received_qty: '', short_qty: '', damaged_qty: '', batch_no: '', lot_no: '', shade: '', caliber: '', grade: '', remarks: '',
  }));

const defaultReceiveProduct = (line, mine) => {
  if (line.buyer_product_id && mine.some(p => sid(p) === line.buyer_product_id)) return line.buyer_product_id;
  const code = String(line.product_code || '').trim().toLowerCase();
  if (!code) return '';
  const hits = mine.filter(p => String(p.code || '').trim().toLowerCase() === code);
  return hits.length === 1 ? sid(hits[0]) : '';
};

const internalLines = (po) => (po?.items || []).map(i => ({
  product_id: sid(i.product_id), product_name: i.product_name || i.product_id?.name || '',
  ordered_qty: num(i.quantity), unit: i.unit || 'Box', received_qty: '', short_qty: '', damaged_qty: '',
  batch_no: '', lot_no: '', shade: '', caliber: '', grade: '', remarks: '',
}));

export default function GRNFormScreen({ route, navigation }) {
  const editing = route.params?.item || null;
  const presetPoId = route.params?.poId || null;

  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [saving, setSaving]     = useState(false);
  const [pos, setPos]           = useState([]);
  const [mine, setMine]         = useState([]);
  const [warehouses, setWh]     = useState([]);
  const [po, setPo]             = useState(null);
  const [form, setForm]         = useState({
    grn_date: today(), supplier_invoice_no: '', supplier_invoice_date: '', warehouse_id: '', warehouse_name: '',
    vehicle_number: '', driver_name: '', remarks: '',
  });
  const [lines, setLines]       = useState([]);
  const [picker, setPicker]     = useState(null);   // 'po' | 'warehouse' | { line: idx }
  const [q, setQ]               = useState('');

  const market = isMarketplace(po) || lines.some(l => l.po_line_id);

  const selectPo = useCallback((p, mineList = mine) => {
    setPo(p);
    if (!p) { setLines([]); return; }
    if (isMarketplace(p)) {
      setLines(grnLinesFor(p).map(l => ({ ...l, receive_as: defaultReceiveProduct(l, mineList) })));
    } else {
      setLines(internalLines(p));
      setForm(f => ({ ...f, warehouse_id: sid(p.warehouse_id) || f.warehouse_id, warehouse_name: p.warehouse_name || f.warehouse_name }));
    }
  }, [mine]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [internal, marketplace, prods, wh] = await Promise.allSettled([
          call('GET', '/purchase-orders', null, { limit: 200, status: 'Approved,Sent,Partially Received' }),
          call('GET', '/purchase-orders/marketplace', null, { limit: 200, status: RECEIVABLE.join(',') }),
          call('GET', '/products', null, { limit: 1000 }),
          call('GET', '/warehouses', null, { limit: 200 }),
        ]);
        if (!alive) return;
        const list = [
          ...(internal.status === 'fulfilled' ? unwrapList(internal.value) : []),
          ...(marketplace.status === 'fulfilled' ? unwrapList(marketplace.value) : []),
        ];
        const myProducts = prods.status === 'fulfilled' ? unwrapList(prods.value) : [];
        setPos(list); setMine(myProducts);
        setWh(wh.status === 'fulfilled' ? unwrapList(wh.value) : []);

        if (editing) {
          const poId = sid(editing.po_id);
          let base = list.find(p => sid(p) === poId);
          if (!base && poId) base = unwrapObj(await call('GET', `/purchase-orders/${poId}`));
          setPo(base || null);
          setForm({
            grn_date: String(editing.grn_date || today()).slice(0, 10),
            supplier_invoice_no: editing.supplier_invoice_no || '',
            supplier_invoice_date: editing.supplier_invoice_date ? String(editing.supplier_invoice_date).slice(0, 10) : '',
            warehouse_id: sid(editing.warehouse_id), warehouse_name: editing.warehouse_name || '',
            vehicle_number: editing.vehicle_number || '', driver_name: editing.driver_name || '', remarks: editing.remarks || '',
          });
          if (isMarketplace(base)) {
            const due = new Map(grnLinesFor(base).map(l => [l.po_line_id, l]));
            setLines((editing.items || []).map(i => {
              const b = due.get(i.po_line_id) || { po_line_id: i.po_line_id, product_name: i.product_name, product_code: i.product_code, ordered_qty: i.ordered_qty, remaining: i.ordered_qty, unit: i.unit };
              return { ...b, received_qty: String(i.received_qty ?? ''), short_qty: String(i.short_qty ?? ''), damaged_qty: String(i.damaged_qty ?? ''), batch_no: i.batch_no || '', lot_no: i.lot_no || '', shade: i.shade || '', caliber: i.caliber || '', grade: i.grade || '', remarks: i.remarks || '', receive_as: sid(i.product_id) };
            }));
          } else {
            setLines((editing.items || []).map(i => ({
              product_id: sid(i.product_id), product_name: i.product_name, ordered_qty: num(i.ordered_qty), unit: i.unit || 'Box',
              received_qty: String(i.received_qty ?? ''), short_qty: String(i.short_qty ?? ''), damaged_qty: String(i.damaged_qty ?? ''),
              batch_no: i.batch_no || '', lot_no: i.lot_no || '', shade: i.shade || '', caliber: i.caliber || '', grade: i.grade || '', remarks: i.remarks || '',
            })));
          }
        } else if (presetPoId) {
          let p = list.find(x => sid(x) === presetPoId);
          if (!p) p = unwrapObj(await call('GET', `/purchase-orders/${presetPoId}`));
          selectPo(p, myProducts);
        }
      } catch (e) {
        if (alive) setError(e?.message || 'Could not load purchase orders.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLine = (idx, key, val) => setLines(ls => ls.map((l, i) => {
    if (i !== idx) return l;
    const next = { ...l, [key]: val };
    if (key === 'received_qty') {
      const basis = num(next.remaining ?? next.ordered_qty);
      next.short_qty = String(Math.max(0, r3(basis - num(val))));
    }
    return next;
  }));

  const validate = () => {
    if (!po) return 'Select a Purchase Order.';
    if (!DATE_RE.test(form.grn_date)) return 'GRN date must be YYYY-MM-DD.';
    if (form.supplier_invoice_date && !DATE_RE.test(form.supplier_invoice_date)) return 'Supplier invoice date must be YYYY-MM-DD.';
    const used = lines.filter(l => num(l.received_qty) > 0);
    if (!used.length) return 'Enter a received quantity for at least one product.';
    for (const l of lines) {
      for (const k of ['received_qty', 'short_qty', 'damaged_qty']) {
        if (l[k] !== '' && (Number.isNaN(Number(l[k])) || Number(l[k]) < 0)) return `${l.product_name}: ${k.replace('_', ' ')} must be 0 or more.`;
      }
    }
    if (market) {
      for (const l of used) {
        if (num(l.received_qty) > l.remaining) return `${l.product_name}: only ${l.remaining} ${l.unit} still to receive.`;
        if (!l.receive_as) return `${l.product_name}: choose which of your products it is received as.`;
      }
    }
    return '';
  };

  const save = async (status) => {
    const problem = validate();
    if (problem) { Alert.alert('Please check', problem); return; }
    setSaving(true);
    try {
      const items = market
        ? lines.filter(l => num(l.received_qty) > 0).map(l => ({
          po_line_id: l.po_line_id, received_qty: num(l.received_qty),
          ...(l.short_qty !== '' ? { short_qty: num(l.short_qty) } : {}),
          ...(l.damaged_qty !== '' ? { damaged_qty: num(l.damaged_qty) } : {}),
          batch_no: l.batch_no, lot_no: l.lot_no, shade: l.shade, caliber: l.caliber, grade: l.grade, remarks: l.remarks,
          ...(l.receive_as === CREATE_PRODUCT ? { create_product: true } : { receive_product_id: l.receive_as }),
        }))
        : lines.map(l => ({
          product_id: l.product_id || undefined, product_name: l.product_name, ordered_qty: l.ordered_qty, unit: l.unit,
          received_qty: num(l.received_qty), short_qty: num(l.short_qty), damaged_qty: num(l.damaged_qty),
          batch_no: l.batch_no, lot_no: l.lot_no, shade: l.shade, caliber: l.caliber, grade: l.grade, remarks: l.remarks,
        }));
      const body = {
        grn_date: form.grn_date, po_id: sid(po), supplier_invoice_no: form.supplier_invoice_no.trim(),
        ...(form.supplier_invoice_date ? { supplier_invoice_date: form.supplier_invoice_date } : {}),
        warehouse_id: form.warehouse_id || null, warehouse_name: form.warehouse_name || '',
        vehicle_number: form.vehicle_number.trim(), driver_name: form.driver_name.trim(), remarks: form.remarks.trim(),
        status, items,
      };
      const res = editing ? await call('PUT', `/grns/${editing._id}`, body) : await call('POST', '/grns', body);
      const doc = unwrapObj(res);
      Alert.alert('Saved', status === 'Pending' ? 'GRN submitted for approval.' : 'GRN saved as draft.', [{
        text: 'OK',
        onPress: () => (doc?._id
          ? navigation.replace('ModuleDetail', { moduleId: 'grns', item: { ...(editing || {}), ...doc } })
          : navigation.goBack()),
      }]);
    } catch (e) {
      Alert.alert('Could not save the GRN', e?.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const poRows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return pos.filter(p => !n || `${p.po_number} ${p.supplier_name || ''} ${p.seller?.name || ''}`.toLowerCase().includes(n));
  }, [pos, q]);

  if (loading) return <View style={s.root}><ScreenHeader title="GRN" navigation={navigation} /><ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} /></View>;
  if (error) return <View style={s.root}><ScreenHeader title="GRN" navigation={navigation} /><Text style={s.err}>{error}</Text></View>;

  const field = (label, key, props = {}) => (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput style={s.input} value={String(form[key] ?? '')} onChangeText={(t) => setForm(f => ({ ...f, [key]: t }))} placeholderTextColor={theme.colors.textDisabled} {...props} />
    </View>
  );
  const sub = (label, idx, key, props = {}) => (
    <View style={s.half}>
      <Text style={s.subLabel}>{label}</Text>
      <TextInput style={s.input} value={String(lines[idx][key] ?? '')} onChangeText={(t) => setLine(idx, key, t)} placeholderTextColor={theme.colors.textDisabled} {...props} />
    </View>
  );

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title={editing ? `Edit ${editing.grn_number}` : 'New GRN'} subtitle={po ? po.po_number : 'Select a purchase order'} navigation={navigation} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Text style={s.label}>Purchase Order *</Text>
        <TouchableOpacity style={[s.input, s.select]} disabled={!!editing} onPress={() => { setQ(''); setPicker('po'); }}>
          <Text style={po ? s.selText : s.selPh} numberOfLines={1}>
            {po ? `${po.po_number} · ${po.supplier_name || po.seller?.name || ''}${isMarketplace(po) ? ' (Marketplace)' : ''}` : 'Select Purchase Order'}
          </Text>
          {!editing ? <Icon name="chevron-down" size={18} color={theme.colors.textDisabled} /> : null}
        </TouchableOpacity>
        {pos.length === 0 && !po ? <Text style={s.hint}>No approved or accepted purchase orders are waiting for goods.</Text> : null}

        <View style={s.gap} />
        {field('GRN Date * (YYYY-MM-DD)', 'grn_date')}
        {field('Supplier Invoice No.', 'supplier_invoice_no')}
        {field('Supplier Invoice Date (YYYY-MM-DD)', 'supplier_invoice_date')}
        <Text style={s.label}>Warehouse</Text>
        <TouchableOpacity style={[s.input, s.select]} onPress={() => { setQ(''); setPicker('warehouse'); }}>
          <Text style={form.warehouse_id ? s.selText : s.selPh} numberOfLines={1}>{form.warehouse_name || (form.warehouse_id ? 'Selected' : 'No warehouse')}</Text>
          <Icon name="chevron-down" size={18} color={theme.colors.textDisabled} />
        </TouchableOpacity>
        <View style={s.gap} />
        {field('Vehicle Number', 'vehicle_number', { autoCapitalize: 'characters' })}
        {field('Driver Name', 'driver_name')}
        {field('Remarks', 'remarks', { multiline: true })}

        <Text style={s.section}>Items to receive</Text>
        {!po ? <Text style={s.hint}>Select a purchase order to load its items.</Text> : null}
        {po && lines.length === 0 ? <Text style={s.hint}>Nothing is left to receive on this purchase order.</Text> : null}
        {lines.map((l, idx) => (
          <View key={l.po_line_id || `${l.product_id}-${idx}`} style={s.card}>
            <Text style={s.itemName}>{l.product_name}</Text>
            <Text style={s.itemSub}>
              Ordered {l.ordered_qty} {l.unit}{l.remaining !== undefined ? ` · ${l.already_received || 0} received · ${l.remaining} left` : ''}
            </Text>
            <View style={s.row}>
              {sub('Received *', idx, 'received_qty', { keyboardType: 'decimal-pad' })}
              {sub('Short', idx, 'short_qty', { keyboardType: 'decimal-pad' })}
            </View>
            <View style={s.row}>
              {sub('Damaged', idx, 'damaged_qty', { keyboardType: 'decimal-pad' })}
              {sub('Batch No', idx, 'batch_no')}
            </View>
            <View style={s.row}>
              {sub('Lot No', idx, 'lot_no')}
              {sub('Shade', idx, 'shade')}
            </View>
            <View style={s.row}>
              {sub('Caliber', idx, 'caliber')}
              {sub('Grade', idx, 'grade')}
            </View>
            {market ? (
              <>
                <Text style={s.subLabel}>Receive into my product *</Text>
                <TouchableOpacity style={[s.input, s.select]} onPress={() => { setQ(''); setPicker({ line: idx }); }}>
                  <Text style={l.receive_as ? s.selText : s.selPh} numberOfLines={1}>
                    {l.receive_as === CREATE_PRODUCT ? 'Create in my products' : (mine.find(p => sid(p) === l.receive_as)?.name || (l.receive_as ? 'Selected' : 'Choose product'))}
                  </Text>
                  <Icon name="chevron-down" size={18} color={theme.colors.textDisabled} />
                </TouchableOpacity>
              </>
            ) : null}
            <View style={s.gap} />
            {sub('Line remarks', idx, 'remarks')}
          </View>
        ))}

        <PrimaryButton title="Save as Draft" variant="outline" loading={saving} onPress={() => save('Draft')} style={s.btn} />
        <PrimaryButton title="Save & Submit for Approval" loading={saving} onPress={() => save('Pending')} style={s.btn} />
      </ScrollView>

      <Modal visible={!!picker} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>{picker === 'po' ? 'Purchase Order' : picker === 'warehouse' ? 'Warehouse' : 'Receive into my product'}</Text>
            <TextInput style={s.input} placeholder="Search…" placeholderTextColor={theme.colors.textDisabled} value={q} onChangeText={setQ} />
            <FlatList
              style={s.list}
              keyboardShouldPersistTaps="handled"
              data={(() => {
                const n = q.trim().toLowerCase();
                if (picker === 'po') return poRows;
                if (picker === 'warehouse') return [{ _id: '', name: 'No warehouse' }, ...warehouses].filter(w => !n || w.name.toLowerCase().includes(n));
                return [{ _id: CREATE_PRODUCT, name: 'Create in my products' }, ...mine].filter(p => !n || `${p.name} ${p.code || ''}`.toLowerCase().includes(n));
              })()}
              keyExtractor={(r, i) => String(r._id ?? i)}
              ListEmptyComponent={<Text style={s.hint}>Nothing found.</Text>}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={s.opt}
                  onPress={() => {
                    if (picker === 'po') selectPo(item);
                    else if (picker === 'warehouse') setForm(f => ({ ...f, warehouse_id: item._id, warehouse_name: item._id ? item.name : '' }));
                    else setLine(picker.line, 'receive_as', item._id);
                    setPicker(null);
                  }}
                >
                  <Text style={s.optText}>
                    {picker === 'po' ? `${item.po_number} · ${item.supplier_name || item.seller?.name || ''}${isMarketplace(item) ? ' (Marketplace)' : ''}` : `${item.name}${item.code ? ` (${item.code})` : ''}`}
                  </Text>
                  {picker === 'po' ? <Text style={s.optSub}>{item.status}</Text> : null}
                </TouchableOpacity>
              )}
            />
            <PrimaryButton title="Close" variant="outline" onPress={() => setPicker(null)} style={s.btn} />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  loader: { marginTop: 50 },
  err: { color: theme.colors.danger, textAlign: 'center', margin: 24 },
  body: { padding: 16, paddingBottom: 60 },
  field: { marginBottom: 12 },
  gap: { height: 10 },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginBottom: 5 },
  subLabel: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: theme.colors.textPrimary, backgroundColor: '#fff' },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selText: { flex: 1, fontSize: 14, color: theme.colors.textPrimary },
  selPh: { flex: 1, fontSize: 14, color: theme.colors.textDisabled },
  hint: { fontSize: 12, color: theme.colors.textSecondary, marginVertical: 8 },
  section: { fontSize: 14, fontWeight: '800', color: theme.colors.accent, marginTop: 16, marginBottom: 8, textTransform: 'uppercase' },
  card: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 12 },
  itemName: { fontSize: 15, fontWeight: '700', color: theme.colors.textPrimary },
  itemSub: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 8 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  half: { flex: 1 },
  btn: { marginTop: 10 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '80%' },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: 10, color: theme.colors.textPrimary },
  list: { marginTop: 8 },
  opt: { paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  optText: { fontSize: 14, color: theme.colors.textPrimary },
  optSub: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
});
