// src/screens/invoice/InvoiceDocumentScreen.jsx
//
// Invoice detail + Tax Invoice (same data as the web):
//   GET   /invoices/:id                         invoice, payments, balance
//   GET   /invoices/:id/tax-invoice             printed-bill document + editable header details
//   PATCH /invoices/:id/tax-invoice-details     Delivery Note, vehicle no., consignee …
//   POST  /invoices/:id/payment                 record a payment
// The bill is laid out like the web Tax Invoice and shared as a PDF (save / print / WhatsApp …).
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import PaymentOtpModal from '../../components/PaymentOtpModal';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import usePermissions from '../../hooks/usePermissions';
import { call, unwrapObj } from '../../services/moduleService';
import { fmtDate, inr, toneOf, num } from '../../config/moduleKit';
import { buildTaxInvoiceHtml } from '../../utils/taxInvoiceHtml';
import { htmlToPdfAndShare } from '../../utils/pdfShare';
import { theme } from '../../utils/theme';

const DETAIL_FIELDS = [
  ['delivery_note', 'Delivery Note'], ['mode_of_payment', 'Mode/Terms of Payment'],
  ['reference_no', 'Reference No.'], ['reference_date', 'Reference Date (YYYY-MM-DD)'],
  ['other_references', 'Other References'], ['buyers_order_no', "Buyer's Order No."],
  ['buyers_order_date', "Buyer's Order Date (YYYY-MM-DD)"], ['dispatch_doc_no', 'Dispatch Doc No.'],
  ['delivery_note_date', 'Delivery Note Date (YYYY-MM-DD)'], ['dispatched_through', 'Dispatched through'],
  ['destination', 'Destination'], ['bill_of_lading', 'Bill of Lading/LR-RR No.'],
  ['vehicle_no', 'Motor Vehicle No.'], ['terms_of_delivery', 'Terms of Delivery'],
  ['buyer_gstin', 'Buyer GSTIN'], ['consignee_name', 'Consignee name (if different)'],
];
const DATE_KEYS = ['reference_date', 'buyers_order_date', 'delivery_note_date'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PAY_MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card'];

export default function InvoiceDocumentScreen({ route, navigation }) {
  const invoiceId = route.params?.invoiceId || route.params?.invoice?._id;
  const { canPerform } = usePermissions();
  const [inv, setInv] = useState(null);
  const [tax, setTax] = useState(null);         // { document, details }
  const [error, setError] = useState('');
  const [taxError, setTaxError] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null);       // details form
  const [pay, setPay] = useState(null);         // payment form
  const [verifyEntry, setVerifyEntry] = useState(null); // payment waiting for OTP verification

  const load = useCallback(async () => {
    setError(''); setTaxError('');
    try { setInv(unwrapObj(await call('GET', `/invoices/${invoiceId}`))); } catch (e) { setError(e?.message || 'Could not load the invoice.'); return; }
    try { setTax(unwrapObj(await call('GET', `/invoices/${invoiceId}/tax-invoice`))); } catch (e) { setTaxError(e?.message || 'Could not build the tax invoice.'); }
  }, [invoiceId]);
  useEffect(() => { load(); }, [load]);

  const doc = tax?.document;

  const sharePdf = async () => {
    if (!doc) return;
    setBusy(true);
    try {
      await htmlToPdfAndShare(buildTaxInvoiceHtml(doc), `Invoice-${doc.header?.invoice_no || invoiceId}`, { width: 612, height: 792, title: `Invoice ${doc.header?.invoice_no || ''}` });
    } catch (e) { Alert.alert('Could not create the PDF', e?.message || 'Please try again.'); } finally { setBusy(false); }
  };

  const saveDetails = async () => {
    for (const k of DATE_KEYS) {
      if (edit[k] && !DATE_RE.test(edit[k])) { Alert.alert('Invalid date', 'Use the format YYYY-MM-DD.'); return; }
    }
    setBusy(true);
    try {
      await call('PATCH', `/invoices/${invoiceId}/tax-invoice-details`, edit);
      setEdit(null); await load();
    } catch (e) { Alert.alert('Could not save', e?.message || 'Please try again.'); } finally { setBusy(false); }
  };

  const recordPayment = async () => {
    const amount = Number(pay.amount);
    const balance = num(inv.balance_due ?? (num(inv.grand_total) - num(inv.paid_amount)));
    if (!(amount > 0)) { Alert.alert('Invalid', 'Payment amount must be greater than 0.'); return; }
    if (amount > balance + 0.009) { Alert.alert('Too much', `The balance due is ${inr(balance)}.`); return; }
    if (pay.date && !DATE_RE.test(pay.date)) { Alert.alert('Invalid date', 'Use the format YYYY-MM-DD.'); return; }
    setBusy(true);
    try {
      await call('POST', `/invoices/${invoiceId}/payment`, { amount, payment_mode: pay.mode, payment_date: pay.date, reference_no: pay.reference.trim(), note: pay.note.trim() });
      setPay(null); await load();
      Alert.alert('Payment recorded', 'The payment stays "awaiting verification" until it is confirmed with an OTP.');
    } catch (e) { Alert.alert('Could not record the payment', e?.message || 'Please try again.'); } finally { setBusy(false); }
  };

  if (error) return <View style={s.root}><ScreenHeader title="Invoice" navigation={navigation} /><View style={s.center}><Text style={s.err}>{error}</Text><PrimaryButton title="Retry" onPress={load} style={s.retry} /></View></View>;
  if (!inv) return <View style={s.root}><ScreenHeader title="Invoice" navigation={navigation} /><ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} /></View>;

  const balance = num(inv.balance_due ?? (num(inv.grand_total) - num(inv.paid_amount)));
  const payTone = toneOf(inv.status === 'cancelled' ? 'cancelled' : inv.payment_status);
  const canPay = canPerform('invoices', 'payment') && inv.status !== 'cancelled' && balance > 0;
  const canEditDetails = canPerform('invoices', 'edit');
  const canVerify = canPerform('payments', 'collect');

  return (
    <View style={s.root}>
      <ScreenHeader title={inv.invoice_no || 'Invoice'} subtitle={inv.customer_name} navigation={navigation} />
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.card}>
          <View style={s.rowHead}>
            <Text style={s.big}>{inr(inv.grand_total)}</Text>
            <Text style={[s.badge, { color: payTone, borderColor: payTone }]}>{inv.status === 'cancelled' ? 'cancelled' : (inv.payment_status || inv.status)}</Text>
          </View>
          {[['Invoice date', fmtDate(inv.invoice_date)], ['Due date', fmtDate(inv.due_date)], ['Customer', inv.customer_name], ['Phone', inv.customer_phone], ['GSTIN', inv.gstin],
            ['Taxable amount', inr(inv.subtotal)], ['GST', inr(inv.gst_amount)], ['Freight + other', inr(num(inv.freight_charges) + num(inv.other_charges))], ['Discount', inr(inv.discount_amount)],
            ['Paid', inr(inv.paid_amount)], ['Balance due', inr(balance)]].map(([k, v]) => (v ? (
              <View key={k} style={s.row}><Text style={s.k}>{k}</Text><Text style={s.v}>{v}</Text></View>) : null))}
        </View>

        <View style={s.card}>
          <Text style={s.section}>Items</Text>
          {(inv.items || []).map((it, i) => (
            <View key={i} style={s.item}>
              <Text style={s.itemName}>{i + 1}. {it.product_name}</Text>
              <Text style={s.itemSub}>{it.qty} {it.unit} × {inr(it.rate)}{num(it.disc) ? ` − ${it.disc}%` : ''} · GST {it.gst_percent ?? 18}% · <Text style={s.bold}>{inr(it.total)}</Text></Text>
            </View>
          ))}
        </View>

        {(inv.payment_history || []).length ? (
          <View style={s.card}>
            <Text style={s.section}>Payments</Text>
            {inv.payment_history.map((p, i) => {
              const vs = p.verification_status || 'Pending';
              const tone = vs === 'Verified' ? '#059669' : vs === 'OTP Sent' ? '#2563EB' : '#D97706';
              return (
                <View key={p._id || i} style={s.payItem}>
                  <View style={s.payRow}>
                    <Text style={s.k}>{fmtDate(p.payment_date)} · {p.payment_mode}{p.received_by_name ? ` · ${p.received_by_name}` : ''}</Text>
                    <Text style={s.v}>{inr(p.amount)}</Text>
                  </View>
                  <View style={s.payRow}>
                    <Text style={[s.badge, { color: tone, borderColor: tone }]}>{vs === 'Verified' ? 'Verified' : `${vs} · awaiting verification`}</Text>
                    {vs !== 'Verified' && canVerify && p._id ? (
                      <TouchableOpacity onPress={() => setVerifyEntry({
                        invoice_id: invoiceId, payment_id: p._id, amount: p.amount, invoice_no: inv.invoice_no,
                        received_by_name: p.received_by_name, verification_status: vs,
                      })}>
                        <Text style={s.verifyLink}>{vs === 'OTP Sent' ? 'Enter OTP' : 'Verify with OTP'}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={s.card}>
          <Text style={s.section}>Tax Invoice</Text>
          {taxError ? <Text style={s.err}>{taxError}</Text> : doc ? (
            <>
              <Text style={s.itemSub}>Seller: {doc.seller?.name}{doc.seller?.gstin ? ` · GSTIN ${doc.seller.gstin}` : ''}</Text>
              <Text style={s.itemSub}>Buyer: {doc.buyer?.name}{doc.buyer?.gstin ? ` · GSTIN ${doc.buyer.gstin}` : ''}</Text>
              {(doc.tax_lines || []).map(t => <View key={t.label} style={s.row}><Text style={s.k}>{t.label}</Text><Text style={s.v}>{inr(t.amount)}</Text></View>)}
              <View style={s.row}><Text style={[s.k, s.bold]}>Total</Text><Text style={[s.v, s.bold]}>₹ {Number(doc.total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text></View>
              <Text style={s.words}>{doc.total_words}</Text>
            </>
          ) : <ActivityIndicator color={theme.colors.accent} />}
        </View>

        <PrimaryButton title="Share / Print Tax Invoice (PDF)" disabled={!doc} loading={busy} onPress={sharePdf} style={s.btn} />
        {canEditDetails && doc ? <PrimaryButton title="Edit bill details (delivery note, vehicle …)" variant="outline" onPress={() => setEdit({ ...(tax.details || {}) })} style={s.btn} /> : null}
        {canPay ? <PrimaryButton title="Record Payment" variant="outline" onPress={() => setPay({ amount: String(balance), mode: 'Cash', date: new Date().toISOString().slice(0, 10), reference: '', note: '' })} style={s.btn} /> : null}
      </ScrollView>

      <PaymentOtpModal
        visible={!!verifyEntry}
        entry={verifyEntry}
        onClose={() => setVerifyEntry(null)}
        onChanged={load}
        onVerified={(r) => {
          setVerifyEntry(null);
          Alert.alert('Payment verified', `${inr(r.payment_amount)} has been verified.`);
          load();
        }}
      />
      <Modal visible={!!edit} transparent animationType="slide" onRequestClose={() => setEdit(null)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Bill details</Text>
            <Text style={s.hint}>These fill the right-hand box of the printed bill. Leave a field empty to keep it blank.</Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              {DETAIL_FIELDS.map(([k, l]) => (
                <View key={k}>
                  <Text style={s.label}>{l}</Text>
                  <TextInput style={s.input} value={edit?.[k] || ''} onChangeText={(t) => setEdit(e => ({ ...e, [k]: t }))} />
                </View>
              ))}
            </ScrollView>
            <View style={s.btnRow}>
              <PrimaryButton title="Cancel" variant="outline" style={s.flex} onPress={() => setEdit(null)} />
              <PrimaryButton title="Save" style={s.flex} loading={busy} onPress={saveDetails} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!pay} transparent animationType="slide" onRequestClose={() => setPay(null)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Record payment · balance {inr(balance)}</Text>
            <Text style={s.label}>Amount (₹) *</Text>
            <TextInput style={s.input} keyboardType="decimal-pad" value={pay?.amount} onChangeText={(t) => setPay(p => ({ ...p, amount: t }))} />
            <Text style={s.label}>Mode</Text>
            <View style={s.chips}>
              {PAY_MODES.map(m => (
                <TouchableOpacity key={m} style={[s.chip, pay?.mode === m && s.chipOn]} onPress={() => setPay(p => ({ ...p, mode: m }))}>
                  <Text style={[s.chipText, pay?.mode === m && s.chipTextOn]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={s.label}>Date (YYYY-MM-DD)</Text>
            <TextInput style={s.input} value={pay?.date} onChangeText={(t) => setPay(p => ({ ...p, date: t }))} />
            <Text style={s.label}>Reference no.</Text>
            <TextInput style={s.input} value={pay?.reference} onChangeText={(t) => setPay(p => ({ ...p, reference: t }))} />
            <Text style={s.label}>Note</Text>
            <TextInput style={s.input} value={pay?.note} onChangeText={(t) => setPay(p => ({ ...p, note: t }))} />
            <View style={s.btnRow}>
              <PrimaryButton title="Cancel" variant="outline" style={s.flex} onPress={() => setPay(null)} />
              <PrimaryButton title="Record" style={s.flex} loading={busy} onPress={recordPayment} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  loader: { marginTop: 50 },
  center: { alignItems: 'center', margin: 24 },
  err: { color: theme.colors.danger, textAlign: 'center', fontSize: 13 },
  retry: { marginTop: 10, paddingHorizontal: 24 },
  body: { padding: 14, paddingBottom: 50 },
  card: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 12 },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  big: { fontSize: 22, fontWeight: '800', color: theme.colors.textPrimary },
  badge: { fontSize: 12, fontWeight: '800', borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 3, textTransform: 'capitalize' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  payItem: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 2 },
  verifyLink: { color: theme.colors.accent, fontWeight: '800', fontSize: 12.5 },
  k: { flex: 1, fontSize: 12.5, color: theme.colors.textSecondary },
  v: { fontSize: 12.5, color: theme.colors.textPrimary, fontWeight: '600', textAlign: 'right', flexShrink: 1 },
  bold: { fontWeight: '800', color: theme.colors.textPrimary },
  section: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 8 },
  item: { paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  itemName: { fontSize: 13, fontWeight: '700', color: theme.colors.textPrimary },
  itemSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  words: { fontSize: 12, fontWeight: '700', color: theme.colors.textPrimary, marginTop: 8 },
  btn: { marginTop: 10 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '88%' },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: 6, color: theme.colors.textPrimary },
  hint: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 6 },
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
