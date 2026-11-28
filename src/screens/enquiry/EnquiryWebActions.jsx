// src/screens/enquiry/EnquiryWebActions.jsx
//
// Web Enquiry Management actions that the mobile detail screen did not have:
//   • Price negotiation (suggest / approve / reject)         — product enquiries
//   • Create Purchase Order                                   — buyer side
//   • Convert Confirmed enquiry to Order (with branch)        — wholesaler side
//   • Edit enquiry / Delete enquiry
// Rendered as one card inside EnquiryDetailScreen; every rule comes from
// utils/enquiryLogic.js, which mirrors EzyEnquiryCrm-frontend.
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import Icon from '../../components/Icon';
import PriceNegotiationPanel from '../../components/PriceNegotiationPanel';
import api from '../../services/api';
import { orderService } from '../../services/orderService';
import { productEnquiryService } from '../../services/productEnquiryService';
import {
  canConvertToOrder, canCreatePurchaseOrder, enquiryToForm, enquiryUpdatePayload,
  isProductEnquiry, purchaseOrderRate, validateEnquiryForm,
} from '../../utils/enquiryLogic';
import { theme } from '../../utils/theme';

const UNITS = ['Boxes', 'Sq Ft', 'Sq Mtr', 'Pieces', 'Pallets'];
const SPEC_FIELDS = [
  ['category', 'Category'], ['brand', 'Brand'], ['size', 'Size'], ['finish', 'Finish'],
  ['color', 'Colour'], ['material', 'Material'], ['surface', 'Surface'], ['grade', 'Grade'],
  ['thickness', 'Thickness'], ['tile_type', 'Tile Type'], ['details', 'More details'],
];

function Field({ label, error, ...props }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={s.fLabel}>{label}</Text>
      <TextInput style={[s.input, error && { borderColor: theme.colors.danger }]}
        placeholderTextColor={theme.colors.textDisabled} {...props} />
      {error ? <Text style={s.fErr}>{error}</Text> : null}
    </View>
  );
}

export default function EnquiryWebActions({ enquiry, user, navigation, onChanged, onDeleted }) {
  const [busy, setBusy] = useState('');
  const [branches, setBranches] = useState([]);
  const [branch, setBranch] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const id = enquiry._id || enquiry.id;
  const convertible = canConvertToOrder(enquiry, user);

  // Branch list is best-effort: users without Company access simply see no picker.
  useEffect(() => {
    if (!convertible || !user?.company_id) return;
    let alive = true;
    api.get(`/companies/${user.company_id}/branches`)
      .then((r) => {
        const list = r?.data?.branches ?? r?.data ?? r?.branches ?? [];
        if (alive && Array.isArray(list)) setBranches(list.map((b) => b.name || b).filter(Boolean));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [convertible, user?.company_id]);

  const createPO = () => {
    const rate = purchaseOrderRate(enquiry);
    Alert.alert(
      'Create purchase order?',
      `${enquiry.product_name || 'This product'} × ${enquiry.qty} ${enquiry.unit || ''} at ₹${rate.toLocaleString('en-IN')}`
        + `${enquiry.price_status === 'approved' ? ' (approved price)' : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Create PO',
          onPress: async () => {
            setBusy('po');
            try {
              const order = await productEnquiryService.createPurchaseOrder(id);
              Alert.alert('Purchase order sent',
                `Order ${order?.order_code || ''} sent to ${enquiry.company_id?.name || 'the seller'}.`);
              await onChanged?.();
            } catch (e) {
              Alert.alert('Could not create PO', e?.data?.message || e?.message || 'Try again.');
            } finally { setBusy(''); }
          },
        },
      ],
    );
  };

  const convert = async () => {
    setBusy('convert');
    try {
      const r = await orderService.createFromEnquiry({
        enquiry_id: id,
        rate: Number(enquiry.offered_price || 0) || undefined,
        gst_percent: parseFloat(enquiry.gst_percent || 18),
        branch_name: branch || '',
        delivery_address: enquiry.location || '',
        notes: enquiry.remarks || '',
      });
      const order = r?.data ?? r;
      const total = Number(order?.total_amount || 0);
      Alert.alert('Order created',
        `Order ${order?.order_code || ''}${total ? ` · Total ₹${total.toLocaleString('en-IN')} (incl. GST)` : ''}`,
        [
          { text: 'View Order', onPress: () => order?._id && navigation.navigate('OrderDetail', { orderId: order._id }) },
          { text: 'OK' },
        ]);
      await onChanged?.();
    } catch (e) {
      const existing = e?.data?.data;
      if (existing?.order_code) {
        Alert.alert('Order already exists', `Order ${existing.order_code} already exists for this enquiry.`);
        await onChanged?.();
      } else {
        Alert.alert('Could not create order', e?.data?.message || e?.message || 'Try again.');
      }
    } finally { setBusy(''); }
  };

  const openEdit = () => { setForm(enquiryToForm(enquiry)); setErrors({}); setEditOpen(true); };
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const saveEdit = async () => {
    const errs = validateEnquiryForm(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await productEnquiryService.update(id, enquiryUpdatePayload(form));
      setEditOpen(false);
      Alert.alert('Saved', `Enquiry ${enquiry.enq_code || ''} updated.`);
      await onChanged?.();
    } catch (e) {
      Alert.alert('Update failed', e?.data?.message || e?.message || 'Could not update the enquiry.');
    } finally { setSaving(false); }
  };

  const confirmDelete = () => {
    Alert.alert(
      'Delete enquiry?',
      `Delete ${enquiry.enq_code || 'this enquiry'}? This also removes the linked order, and every recipient copy of a broadcast.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            setBusy('delete');
            try {
              await productEnquiryService.remove(id);
              onDeleted?.();
            } catch (e) {
              Alert.alert('Delete failed', e?.data?.message || e?.message || 'Could not delete the enquiry.');
            } finally { setBusy(''); }
          },
        },
      ],
    );
  };

  return (
    <View style={s.card}>
      {isProductEnquiry(enquiry) ? (
        <PriceNegotiationPanel enquiry={enquiry} user={user} onChanged={onChanged} style={{ marginTop: 0, paddingTop: 0, borderTopWidth: 0 }} />
      ) : null}

      <View style={s.row}>
        {canCreatePurchaseOrder(enquiry, user) ? (
          <TouchableOpacity style={[s.btn, s.primary]} disabled={!!busy} onPress={createPO}>
            {busy === 'po' ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="file-document-outline" size={15} color="#fff" />}
            <Text style={s.primaryText}>Create PO</Text>
          </TouchableOpacity>
        ) : null}
        {enquiry.order_id ? (
          <View style={s.orderBadge}>
            <Icon name="check-circle" size={13} color="#047857" />
            <Text style={s.orderBadgeText}>{enquiry.order_code || 'Ordered'}</Text>
          </View>
        ) : null}
      </View>

      {convertible ? (
        <View style={s.convert}>
          <Text style={s.fLabel}>Convert to order</Text>
          {branches.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
              {['', ...branches].map((b) => (
                <TouchableOpacity key={b || 'none'} onPress={() => setBranch(b)}
                  style={[s.chip, branch === b && s.chipActive]}>
                  <Text style={[s.chipText, branch === b && s.chipTextActive]}>{b || 'No branch'}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}
          <TouchableOpacity style={[s.btn, s.primary]} disabled={!!busy} onPress={convert}>
            {busy === 'convert' ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="arrow-right" size={15} color="#fff" />}
            <Text style={s.primaryText}>Convert to Order</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={[s.row, { marginTop: 12 }]}>
        <TouchableOpacity style={[s.btn, s.ghost]} disabled={!!busy} onPress={openEdit}>
          <Icon name="pencil-outline" size={15} color={theme.colors.primary} /><Text style={s.ghostText}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[s.btn, s.danger]} disabled={!!busy} onPress={confirmDelete}>
          {busy === 'delete' ? <ActivityIndicator size="small" color={theme.colors.danger} /> : <Icon name="trash-can-outline" size={15} color={theme.colors.danger} />}
          <Text style={s.dangerText}>Delete</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={editOpen} animationType="slide" onRequestClose={() => setEditOpen(false)}>
        <View style={s.modal}>
          <View style={s.modalHead}>
            <Text style={s.modalTitle}>Edit {enquiry.enq_code || 'enquiry'}</Text>
            <TouchableOpacity onPress={() => setEditOpen(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Icon name="close" size={22} color={theme.colors.primary} />
            </TouchableOpacity>
          </View>
          {form ? (
            <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
              <Field label="Retailer name *" value={form.retailer} onChangeText={set('retailer')} error={errors.retailer} />
              <Field label="Mobile *" value={form.mobile} onChangeText={set('mobile')} keyboardType="number-pad" maxLength={10} error={errors.mobile} />
              <Field label="Email" value={form.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" />
              <Field label="Product *" value={form.product} onChangeText={set('product')} error={errors.product} />
              {SPEC_FIELDS.map(([k, label]) => (
                <Field key={k} label={label} value={form[k]} onChangeText={set(k)} multiline={k === 'details'} />
              ))}
              <Field label="Quantity *" value={form.qty} onChangeText={set('qty')} keyboardType="decimal-pad" error={errors.qty} />
              <Text style={s.fLabel}>Unit</Text>
              <View style={s.unitRow}>
                {UNITS.map((u) => (
                  <TouchableOpacity key={u} onPress={() => set('unit')(u)} style={[s.chip, form.unit === u && s.chipActive]}>
                    <Text style={[s.chipText, form.unit === u && s.chipTextActive]}>{u}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Field label="Location" value={form.location} onChangeText={set('location')} />
              <Field label="Notes" value={form.remarks} onChangeText={set('remarks')} multiline />
              <TouchableOpacity style={[s.btn, s.primary, { justifyContent: 'center', marginTop: 6 }]} disabled={saving} onPress={saveEdit}>
                {saving ? <ActivityIndicator size="small" color="#fff" /> : null}
                <Text style={s.primaryText}>{saving ? 'Saving…' : 'Save changes'}</Text>
              </TouchableOpacity>
            </ScrollView>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginTop: 12, borderWidth: 1, borderColor: theme.colors.border },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 9 },
  primary: { backgroundColor: theme.colors.accent },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  ghost: { backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border },
  ghostText: { color: theme.colors.primary, fontWeight: '700', fontSize: 13 },
  danger: { backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA' },
  dangerText: { color: theme.colors.danger, fontWeight: '700', fontSize: 13 },
  orderBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ECFDF5', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  orderBadgeText: { color: '#047857', fontSize: 12, fontWeight: '700' },
  convert: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, marginRight: 6, marginBottom: 6, backgroundColor: '#fff' },
  chipActive: { backgroundColor: theme.colors.accentLight, borderColor: theme.colors.accent },
  chipText: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600' },
  chipTextActive: { color: theme.colors.accentDark },
  unitRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 },
  modal: { flex: 1, backgroundColor: theme.colors.background },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, paddingTop: 44, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  modalTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.textPrimary },
  fLabel: { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary, marginBottom: 4 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: theme.colors.textPrimary },
  fErr: { color: theme.colors.danger, fontSize: 11, marginTop: 2 },
});
