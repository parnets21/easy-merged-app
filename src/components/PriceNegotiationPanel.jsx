// src/components/PriceNegotiationPanel.jsx
//
// Mobile port of the web PriceNegotiation component.
//   Company price   : the seller's price when the enquiry was raised
//   Requested price : the buyer's suggested / counter price
//   Approved price  : what the seller approved (used for the PO)
// Buyer can send / re-send a requested price until a PO exists.
// Seller Company Owner / Manager / Super Admin approve or reject.
import React, { useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from './Icon';
import { productEnquiryService } from '../services/productEnquiryService';
import { priceNegotiationState } from '../utils/enquiryLogic';
import { theme } from '../utils/theme';

const inr = (n) => (Number(n) > 0 ? `₹${Number(n).toLocaleString('en-IN')}` : '—');

export default function PriceNegotiationPanel({ enquiry: e, user, onChanged, style }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [dialog, setDialog] = useState(null); // { kind: 'suggest' | 'reject', value }
  const st = priceNegotiationState(e, user);
  if (!st.isProduct) return null;

  const id = e._id || e.id;
  const run = async (fn) => {
    setBusy(true); setErr('');
    try { await fn(); await onChanged?.(); }
    catch (x) { setErr(x?.data?.message || x?.message || 'Action failed.'); }
    finally { setBusy(false); }
  };

  const submitDialog = () => {
    const d = dialog; setDialog(null);
    if (!d) return;
    if (d.kind === 'suggest') {
      const n = Number(d.value);
      if (!(n > 0)) { setErr('Enter a valid price.'); return; }
      run(() => productEnquiryService.suggestPrice(id, n));
    } else {
      run(() => productEnquiryService.decidePrice(id, 'reject', String(d.value || '')));
    }
  };

  return (
    <View style={[s.box, style]}>
      <Text style={s.title}>PRICE NEGOTIATION</Text>
      <View style={s.grid}>
        <View style={s.cell}><Text style={s.lbl}>Company price</Text><Text style={s.val}>{inr(e.list_price)}</Text></View>
        <View style={s.cell}><Text style={s.lbl}>Requested price</Text><Text style={s.val}>{inr(e.suggested_price)}</Text></View>
        <View style={s.cell}>
          <Text style={s.lbl}>Approved price</Text>
          <Text style={[s.val, e.approved_price > 0 && { color: '#047857' }]}>{inr(e.approved_price)}</Text>
        </View>
      </View>

      {st.meta ? (
        <View style={[s.pill, { backgroundColor: st.meta.bg }]}>
          <Text style={[s.pillText, { color: st.meta.color }]}>
            {st.meta.label}
            {e.price_decided_by && e.price_status !== 'pending' ? ` by ${e.price_decided_by}` : ''}
            {e.price_note ? ` · ${e.price_note}` : ''}
          </Text>
        </View>
      ) : null}

      {(st.canDecide || st.canSuggest) ? (
        <View style={s.btnRow}>
          {st.canDecide ? (
            <>
              <TouchableOpacity style={[s.btn, s.btnPrimary]} disabled={busy}
                onPress={() => run(() => productEnquiryService.decidePrice(id, 'approve'))}>
                <Icon name="check" size={14} color="#fff" /><Text style={s.btnPrimaryText}>Approve</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btn, s.btnGhost]} disabled={busy}
                onPress={() => setDialog({ kind: 'reject', value: '' })}>
                <Icon name="close" size={14} color={theme.colors.primary} /><Text style={s.btnGhostText}>Reject</Text>
              </TouchableOpacity>
            </>
          ) : null}
          {st.canSuggest ? (
            <TouchableOpacity style={[s.btn, s.btnGhost]} disabled={busy}
              onPress={() => setDialog({ kind: 'suggest', value: e.suggested_price ? String(e.suggested_price) : '' })}>
              <Icon name="tag-outline" size={14} color={theme.colors.primary} />
              <Text style={s.btnGhostText}>{e.suggested_price ? 'New price' : 'Suggest price'}</Text>
            </TouchableOpacity>
          ) : null}
          {busy ? <ActivityIndicator size="small" color={theme.colors.accent} /> : null}
        </View>
      ) : null}
      {err ? <Text style={s.err}>{err}</Text> : null}

      <Modal visible={!!dialog} transparent animationType="fade" onRequestClose={() => setDialog(null)}>
        <View style={s.overlay}>
          <View style={s.dialog}>
            <Text style={s.dTitle}>
              {dialog?.kind === 'suggest' ? `Your price per ${e.unit || 'unit'}` : 'Reason (optional)'}
            </Text>
            <Text style={s.dSub} numberOfLines={2}>
              {dialog?.kind === 'suggest'
                ? `${e.product_name || 'Product'} · company price ${inr(e.list_price)}`
                : 'Shown to the buyer with the decision.'}
            </Text>
            <TextInput
              style={s.input}
              value={dialog?.value || ''}
              onChangeText={(v) => setDialog((d) => ({ ...d, value: v }))}
              keyboardType={dialog?.kind === 'suggest' ? 'decimal-pad' : 'default'}
              placeholder={dialog?.kind === 'suggest' ? 'e.g. 42' : 'Reason'}
              placeholderTextColor={theme.colors.textDisabled}
              autoFocus
            />
            <View style={s.dBtns}>
              <TouchableOpacity style={[s.btn, s.btnGhost]} onPress={() => setDialog(null)}>
                <Text style={s.btnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btn, s.btnPrimary]} onPress={submitDialog}>
                <Text style={s.btnPrimaryText}>{dialog?.kind === 'suggest' ? 'Send' : 'Reject'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  box: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  title: { fontSize: 10, color: '#94A3B8', letterSpacing: 0.6, marginBottom: 8, fontWeight: '700' },
  grid: { flexDirection: 'row', gap: 12 },
  cell: { flex: 1 },
  lbl: { fontSize: 10, color: '#94A3B8' },
  val: { fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary, marginTop: 2 },
  pill: { alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12 },
  pillText: { fontSize: 11, fontWeight: '700' },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  btnPrimary: { backgroundColor: theme.colors.accent },
  btnPrimaryText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  btnGhost: { backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border },
  btnGhostText: { color: theme.colors.primary, fontSize: 12, fontWeight: '700' },
  err: { color: theme.colors.danger, fontSize: 12, marginTop: 6 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: '#fff', borderRadius: 14, padding: 18 },
  dTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary },
  dSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4, marginBottom: 10 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: theme.colors.textPrimary },
  dBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 14 },
});
