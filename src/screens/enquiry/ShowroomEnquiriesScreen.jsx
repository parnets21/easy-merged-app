// src/screens/enquiry/ShowroomEnquiriesScreen.jsx
//
// "Showroom Sales Workflow" from the web Enquiry Management page:
//   customer visit -> item review -> approval -> bill
//   Draft -> Sent for Approval -> Approved -> Bill Generated
// Same endpoints as the web (/showroom-enquiries, /invoices). Approval and bill
// generation are limited to Super Admin / Company Owner / Accountant, exactly like
// the web and the backend.
// Not ported: the web's "Stone Calculation sheet" picker, which reads sheets saved
// in the browser's local storage and has no mobile counterpart.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, FlatList, Modal, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput,
  TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';
import { showroomService } from '../../services/productEnquiryService';
import useAuth from '../../hooks/useAuth';
import { theme } from '../../utils/theme';
import {
  canApproveShowroom, newShowroomItem, showroomDiscountTotals, showroomInvoiceItems, showroomStatusLabel,
  showroomTotals, validateShowroomDraft,
} from '../../utils/enquiryLogic';

const NAV = theme.colors.primary;
const ACCENT = theme.colors.accent;
const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const idOf = (r) => r?._id || r?.id;
const errMsg = (e, fallback) => e?.data?.message || e?.message || fallback;
const STATUS_STYLE = {
  accepted: { bg: '#ECFDF3', fg: '#027A48' }, converted: { bg: '#EFF6FF', fg: '#175CD3' },
  sent: { bg: '#FFF7ED', fg: '#C2410C' }, draft: { bg: '#F1F5F9', fg: '#475467' },
};

function Input({ label, ...props }) {
  return (
    <View style={{ marginBottom: 10 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput style={s.input} placeholderTextColor={theme.colors.textDisabled} {...props} />
    </View>
  );
}

export default function ShowroomEnquiriesScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const canApprove = canApproveShowroom(user);

  const [screen, setScreen] = useState('list');         // 'list' | 'compose'
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);       // review modal
  const [discount, setDiscount] = useState('0');
  const [editingDraft, setEditingDraft] = useState(null);
  const [customer, setCustomer] = useState({ customer_id: '', name: '', phone: '', email: '', address: '' });
  const [items, setItems] = useState([]);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [picker, setPicker] = useState(false);
  const [productQ, setProductQ] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try { setRows(await showroomService.list()); setError(''); }
    catch (e) { setError(errMsg(e, 'Could not load showroom enquiries.')); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    showroomService.products().then(setProducts).catch(() => {});
    showroomService.customers().then(setCustomers).catch(() => {});
  }, []);

  const totals = useMemo(() => showroomTotals(items), [items]);

  const startNew = () => {
    setEditingDraft(null); setItems([]); setError('');
    setCustomer({ customer_id: '', name: '', phone: '', email: '', address: '' });
    setScreen('compose');
  };
  const editDraft = (q) => {
    setEditingDraft(q);
    setCustomer({ customer_id: q.customer_id || '', name: q.customer_name || '', phone: q.customer_phone || '', email: q.customer_email || '', address: q.delivery_no || '' });
    setItems((q.items || []).map((i) => ({ ...newShowroomItem(), ...i })));
    setSelected(null); setError(''); setScreen('compose');
  };
  const patchItem = (i, changes) => setItems((cur) => cur.map((it, at) => (at === i ? { ...it, ...changes } : it)));
  const addProduct = (p) => {
    setItems((cur) => [...cur, {
      ...newShowroomItem(), source: 'product', product_id: idOf(p), product_name: p.name || '',
      product_code: p.code || '', unit: p.unit || 'Sq Ft', rate: Number(p.retail_price || p.mrp || 0),
      gst_percent: Number(p.gst_percent || 0), size: p.size || '', finish: p.finish || '', hsn_code: p.hsn_code || '',
    }]);
    setPicker(false); setProductQ('');
  };
  const pickCustomer = (c) => setCustomer({ customer_id: idOf(c), name: c.name || '', phone: c.mobile || '', email: c.email || '', address: c.address || '' });

  const save = async (status) => {
    setError('');
    const problem = validateShowroomDraft(customer, items);
    if (problem) { setError(problem); return; }
    setBusy(true);
    const calc = items.map((item, i) => ({
      ...item, product_id: item.product_id || null, qty: Number(item.qty), rate: Number(item.rate) || 0,
      gst_percent: Number(item.gst_percent) || 0, disc: 0, total: totals.lines[i].total,
    }));
    const payload = {
      source: 'Showroom Enquiry', created_by_type: user?.role || 'Admin', created_by_name: user?.name || '',
      customer_id: customer.customer_id || null, customer_name: customer.name.trim(),
      customer_phone: customer.phone.trim(), customer_email: customer.email.trim(), delivery_no: customer.address.trim(),
      items: calc, subtotal: totals.subtotal, gst_amount: totals.gst, grand_total: totals.grand,
      discount_amount: 0, remarks: 'Showroom sales enquiry', status,
    };
    try {
      const result = editingDraft
        ? await showroomService.update(idOf(editingDraft), payload)
        : await showroomService.create(payload);
      if (status === 'sent' && idOf(result)) await showroomService.updateStatus(idOf(result), 'sent');
      setEditingDraft(null); setScreen('list'); await refresh();
    } catch (e) { setError(errMsg(e, 'Could not save this enquiry.')); }
    finally { setBusy(false); }
  };

  const approve = async (q) => {
    if (!canApprove || busy) return;
    const t = showroomDiscountTotals(q, discount);
    setBusy(true); setError('');
    try {
      await showroomService.update(idOf(q), { discount_amount: t.amountOff, gst_amount: t.gst, grand_total: t.grand });
      await showroomService.updateStatus(idOf(q), 'accepted');
      setSelected(null); await refresh();
    } catch (e) { setError(errMsg(e, 'Could not approve enquiry.')); }
    finally { setBusy(false); }
  };

  const createBill = async (q) => {
    if (!canApprove || busy || q.invoice_id || q.invoice_no) return;
    const invoiceItems = showroomInvoiceItems(q);
    const amountOff = Number(q.discount_amount || 0);
    setBusy(true); setError('');
    try {
      const gst = invoiceItems.reduce((a, i) => a + i.gst_amount, 0);
      const total = invoiceItems.reduce((a, i) => a + i.total, 0);
      const inv = await showroomService.createInvoice({
        quotation_id: idOf(q), quotation_no: q.quotation_no, customer_id: q.customer_id || null,
        customer_name: q.customer_name, customer_phone: q.customer_phone, customer_email: q.customer_email,
        billing_address: q.delivery_no || '', shipping_address: q.delivery_no || '',
        invoice_date: new Date().toISOString(), items: invoiceItems,
        subtotal: Math.max(0, Number(q.subtotal || 0) - amountOff), discount_amount: amountOff,
        gst_amount: gst, grand_total: total, remarks: `Approved showroom enquiry ${q.quotation_no}`,
      });
      await showroomService.update(idOf(q), { invoice_id: idOf(inv), invoice_no: inv?.invoice_no || '' });
      await showroomService.updateStatus(idOf(q), 'converted');
      setSelected(null); await refresh();
    } catch (e) { setError(errMsg(e, 'Bill generation failed. Refresh before retrying to avoid duplicates.')); }
    finally { setBusy(false); }
  };

  const top = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : insets.top;
  const filteredProducts = useMemo(() => {
    const q = productQ.trim().toLowerCase();
    return q ? products.filter((p) => `${p.name} ${p.code}`.toLowerCase().includes(q)) : products;
  }, [products, productQ]);
  const matchCustomers = useMemo(() => {
    const q = customer.name.trim().toLowerCase();
    if (!q || customer.customer_id) return [];
    return customers.filter((c) => (c.name || '').toLowerCase().includes(q)).slice(0, 4);
  }, [customers, customer.name, customer.customer_id]);

  // Review modal figures
  const prev = selected ? (selected.status === 'sent'
    ? showroomDiscountTotals(selected, discount)
    : showroomDiscountTotals(selected, selected.discount_amount || 0)) : null;

  const headerTitle = screen === 'compose' ? (editingDraft ? `Edit Draft ${editingDraft.quotation_no || ''}` : 'New Showroom Enquiry') : 'Showroom Enquiries';

  return (
    <View style={s.screen}>
      <StatusBar barStyle="light-content" backgroundColor={NAV} />
      <View style={[s.header, { paddingTop: top + 10 }]}>
        <TouchableOpacity onPress={() => (screen === 'compose' ? setScreen('list') : navigation.goBack())} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Icon name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={s.title}>{headerTitle}</Text>
          <Text style={s.sub}>Customer visit → item review → approval → bill</Text>
        </View>
        {screen === 'list' ? (
          <>
            <TouchableOpacity style={s.headBtn} onPress={refresh}><Icon name="refresh" size={19} color="#fff" /></TouchableOpacity>
            <TouchableOpacity style={[s.headBtn, { backgroundColor: ACCENT }]} onPress={startNew}><Icon name="plus" size={20} color="#fff" /></TouchableOpacity>
          </>
        ) : null}
      </View>

      {error ? <View style={s.errBox}><Text style={s.errText}>{error}</Text></View> : null}

      {screen === 'list' ? (
        loading ? <View style={s.center}><ActivityIndicator color={ACCENT} /></View> : (
          <FlatList
            data={rows} keyExtractor={(q) => String(idOf(q))} contentContainerStyle={{ padding: 12 }}
            onRefresh={refresh} refreshing={false}
            ListEmptyComponent={<View style={s.center}><Text style={s.empty}>No showroom enquiries yet. Tap + to create one.</Text></View>}
            renderItem={({ item: q }) => {
              const st = STATUS_STYLE[q.status] || STATUS_STYLE.draft;
              const billed = q.status === 'converted' || q.invoice_no;
              return (
                <View style={s.card}>
                  <View style={s.rowBetween}>
                    <Text style={s.qNo}>{q.quotation_no || `ENQ-${String(idOf(q)).slice(-6)}`}</Text>
                    <View style={[s.pill, { backgroundColor: st.bg }]}><Text style={[s.pillText, { color: st.fg }]}>{showroomStatusLabel(q)}</Text></View>
                  </View>
                  <Text style={s.cust}>{q.customer_name}</Text>
                  <Text style={s.meta}>{q.customer_phone || q.customer_email || '—'} · {(q.items || []).length} item(s) · {new Date(q.created_at || q.quotation_date || Date.now()).toLocaleDateString()}</Text>
                  <View style={[s.rowBetween, { marginTop: 8 }]}>
                    <Text style={s.total}>{money(q.grand_total)}</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TouchableOpacity style={s.btnGhost} onPress={() => { setSelected(q); setDiscount(String(q.discount_amount || 0)); setError(''); }}>
                        <Text style={s.btnGhostText}>Review</Text>
                      </TouchableOpacity>
                      {billed && (q.invoice_id) ? (
                        <TouchableOpacity style={s.btnPrimary} onPress={() => navigation.navigate('InvoiceDetail', { invoiceId: q.invoice_id })}>
                          <Text style={s.btnPrimaryText}>View Bill</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                  {q.invoice_no ? <Text style={s.meta}>Bill {q.invoice_no}</Text> : null}
                </View>
              );
            }}
          />
        )
      ) : (
        <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <View style={s.section}>
            <Text style={s.sectionTitle}>1. Customer details</Text>
            <Input label="Customer name *" value={customer.name} placeholder="Name"
              onChangeText={(v) => setCustomer({ ...customer, customer_id: '', name: v })} />
            {matchCustomers.map((c) => (
              <TouchableOpacity key={idOf(c)} style={s.suggest} onPress={() => pickCustomer(c)}>
                <Icon name="account-outline" size={16} color={ACCENT} /><Text style={s.suggestText}>{c.name}{c.mobile ? ` · ${c.mobile}` : ''}</Text>
              </TouchableOpacity>
            ))}
            <Input label="Phone" value={customer.phone} keyboardType="phone-pad" onChangeText={(v) => setCustomer({ ...customer, phone: v })} />
            <Input label="Email" value={customer.email} keyboardType="email-address" autoCapitalize="none" onChangeText={(v) => setCustomer({ ...customer, email: v })} />
            <Input label="Address" value={customer.address} placeholder="Billing / delivery address" onChangeText={(v) => setCustomer({ ...customer, address: v })} />
          </View>

          <View style={s.section}>
            <Text style={s.sectionTitle}>2. Add items</Text>
            {!customer.name.trim() ? <Text style={s.warn}>Enter the customer name first. Items can be added only after that.</Text> : null}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              <TouchableOpacity style={[s.btnGhost, { flex: 1, opacity: customer.name.trim() ? 1 : 0.5 }]} disabled={!customer.name.trim()} onPress={() => setPicker(true)}>
                <Text style={s.btnGhostText}>Select from products</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btnGhost, { flex: 1, opacity: customer.name.trim() ? 1 : 0.5 }]} disabled={!customer.name.trim()} onPress={() => setItems((c) => [...c, newShowroomItem()])}>
                <Text style={s.btnGhostText}>Add manual item</Text>
              </TouchableOpacity>
            </View>
            {!items.length ? <Text style={s.empty}>Add items from the product list or enter one manually.</Text> : items.map((item, i) => (
              <View key={i} style={s.itemCard}>
                <View style={s.rowBetween}>
                  <Text style={s.itemNo}>Item {i + 1}</Text>
                  <TouchableOpacity onPress={() => setItems((c) => c.filter((_, at) => at !== i))}><Icon name="trash-can-outline" size={19} color={theme.colors.danger} /></TouchableOpacity>
                </View>
                <Input value={item.product_name} placeholder="Item name" onChangeText={(v) => patchItem(i, { product_name: v })} />
                <Input value={item.size || ''} placeholder="Dimensions / size (optional)" onChangeText={(v) => patchItem(i, { size: v })} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}><Input label="Qty" value={String(item.qty)} keyboardType="decimal-pad" onChangeText={(v) => patchItem(i, { qty: v })} /></View>
                  <View style={{ flex: 1 }}><Input label="Unit" value={item.unit} onChangeText={(v) => patchItem(i, { unit: v })} /></View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}><Input label="Price" value={String(item.rate)} keyboardType="decimal-pad" onChangeText={(v) => patchItem(i, { rate: v })} /></View>
                  <View style={{ flex: 1 }}><Input label="GST %" value={String(item.gst_percent)} keyboardType="decimal-pad" onChangeText={(v) => patchItem(i, { gst_percent: v })} /></View>
                </View>
                <Text style={s.lineTotal}>Amount {money(totals.lines[i]?.total)}</Text>
              </View>
            ))}
            <View style={s.totalsBox}>
              <View style={s.rowBetween}><Text style={s.tLabel}>Subtotal</Text><Text style={s.tVal}>{money(totals.subtotal)}</Text></View>
              <View style={s.rowBetween}><Text style={s.tLabel}>GST</Text><Text style={s.tVal}>{money(totals.gst)}</Text></View>
              <View style={s.rowBetween}><Text style={[s.tLabel, { fontSize: 15 }]}>Total</Text><Text style={[s.tVal, { fontSize: 15 }]}>{money(totals.grand)}</Text></View>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity style={[s.btnGhost, { flex: 1, alignItems: 'center' }]} disabled={busy} onPress={() => save('draft')}><Text style={s.btnGhostText}>Save Draft</Text></TouchableOpacity>
            <TouchableOpacity style={[s.btnPrimary, { flex: 1.4, justifyContent: 'center' }]} disabled={busy} onPress={() => save('sent')}>
              {busy ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="send" size={15} color="#fff" />}
              <Text style={s.btnPrimaryText}>{busy ? 'Saving…' : 'Send for Approval'}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}

      {/* Product picker */}
      <Modal visible={picker} animationType="slide" onRequestClose={() => setPicker(false)}>
        <View style={s.screen}>
          <View style={[s.header, { paddingTop: top + 10 }]}>
            <TouchableOpacity onPress={() => setPicker(false)}><Icon name="close" size={22} color="#fff" /></TouchableOpacity>
            <Text style={[s.title, { marginLeft: 12 }]}>Select product</Text>
          </View>
          <View style={s.searchBar}>
            <Icon name="magnify" size={18} color={theme.colors.textDisabled} />
            <TextInput style={s.searchInput} placeholder="Search products…" placeholderTextColor={theme.colors.textDisabled} value={productQ} onChangeText={setProductQ} />
          </View>
          <FlatList
            data={filteredProducts} keyExtractor={(p) => String(idOf(p))} contentContainerStyle={{ padding: 12 }}
            ListEmptyComponent={<Text style={s.empty}>No products found for this company yet. Use “Add manual item”.</Text>}
            renderItem={({ item: p }) => (
              <TouchableOpacity style={s.card} onPress={() => addProduct(p)}>
                <Text style={s.cust}>{p.name}{p.is_platform_product ? ' · EzyEnquiry' : ''}</Text>
                <Text style={s.meta}>{p.code} · {money(p.retail_price || p.mrp)} / {p.unit || 'unit'}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      </Modal>

      {/* Review */}
      <Modal visible={!!selected} animationType="slide" onRequestClose={() => setSelected(null)}>
        {selected ? (
          <View style={s.screen}>
            <View style={[s.header, { paddingTop: top + 10 }]}>
              <TouchableOpacity onPress={() => setSelected(null)}><Icon name="close" size={22} color="#fff" /></TouchableOpacity>
              <View style={{ marginLeft: 12, flex: 1 }}>
                <Text style={s.title}>Review {selected.quotation_no || 'Showroom Enquiry'}</Text>
                <Text style={s.sub}>{selected.customer_name} · {selected.customer_phone || 'No phone'} · {showroomStatusLabel(selected)}</Text>
              </View>
            </View>
            {error ? <View style={s.errBox}><Text style={s.errText}>{error}</Text></View> : null}
            <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40 }}>
              {(selected.items || []).map((item, i) => (
                <View key={i} style={s.card}>
                  <Text style={s.cust}>{item.product_name}</Text>
                  <Text style={s.meta}>{item.qty} {item.unit}{item.size ? ` · ${item.size}` : ''} · {money(item.rate)} · GST {item.gst_percent || 0}%</Text>
                  <Text style={s.lineTotal}>{money(item.total || Number(item.qty || 0) * Number(item.rate || 0) * (1 + Number(item.gst_percent || 0) / 100))}</Text>
                </View>
              ))}
              <View style={s.totalsBox}>
                <View style={s.rowBetween}><Text style={s.tLabel}>Subtotal</Text><Text style={s.tVal}>{money(selected.subtotal)}</Text></View>
                <View style={s.rowBetween}>
                  <Text style={s.tLabel}>Discount (₹)</Text>
                  {canApprove && selected.status === 'sent'
                    ? <TextInput style={[s.input, { width: 110, textAlign: 'right' }]} keyboardType="decimal-pad" value={discount} onChangeText={setDiscount} />
                    : <Text style={s.tVal}>{money(selected.discount_amount)}</Text>}
                </View>
                <View style={s.rowBetween}><Text style={s.tLabel}>GST after discount</Text><Text style={s.tVal}>{money(prev?.gst)}</Text></View>
                <View style={s.rowBetween}><Text style={[s.tLabel, { fontSize: 15 }]}>Final payable</Text><Text style={[s.tVal, { fontSize: 15 }]}>{money(prev?.grand)}</Text></View>
              </View>
              <View style={{ gap: 10, marginTop: 14 }}>
                {selected.status === 'draft' ? (
                  <TouchableOpacity style={[s.btnGhost, { alignItems: 'center' }]} onPress={() => editDraft(selected)}><Text style={s.btnGhostText}>Edit Draft</Text></TouchableOpacity>
                ) : null}
                {canApprove && selected.status === 'sent' ? (
                  <TouchableOpacity style={[s.btnPrimary, { justifyContent: 'center' }]} disabled={busy} onPress={() => approve(selected)}>
                    {busy ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="check" size={16} color="#fff" />}<Text style={s.btnPrimaryText}>Approve</Text>
                  </TouchableOpacity>
                ) : null}
                {canApprove && selected.status === 'accepted' && !selected.invoice_no && !selected.invoice_id ? (
                  <TouchableOpacity style={[s.btnPrimary, { justifyContent: 'center' }]} disabled={busy} onPress={() => createBill(selected)}>
                    {busy ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="receipt" size={16} color="#fff" />}<Text style={s.btnPrimaryText}>{busy ? 'Generating…' : 'Generate Bill'}</Text>
                  </TouchableOpacity>
                ) : null}
                {selected.invoice_no ? <Text style={s.billDone}>Bill {selected.invoice_no} generated</Text> : null}
                {selected.status === 'sent' && !canApprove ? <Text style={s.meta}>Awaiting Admin / Accounts review.</Text> : null}
              </View>
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: NAV, paddingHorizontal: 14, paddingBottom: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: '#fff', fontSize: 17, fontWeight: '800' },
  sub: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 1 },
  headBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  errBox: { margin: 12, marginBottom: 0, padding: 10, backgroundColor: '#FEF2F2', borderRadius: 10, borderWidth: 1, borderColor: '#FECACA' },
  errText: { color: '#B42318', fontSize: 12 },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 50 },
  empty: { color: theme.colors.textSecondary, fontSize: 13, textAlign: 'center', paddingVertical: 14 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  qNo: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary },
  cust: { fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary, marginTop: 4 },
  meta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  total: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary },
  pill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12 },
  pillText: { fontSize: 11, fontWeight: '800' },
  btnGhost: { backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 9 },
  btnGhostText: { color: theme.colors.primary, fontWeight: '700', fontSize: 13 },
  btnPrimary: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: ACCENT, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 9 },
  btnPrimaryText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  section: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 10 },
  label: { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary, marginBottom: 4 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, color: theme.colors.textPrimary },
  suggest: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: theme.colors.accentLight, borderRadius: 8, marginBottom: 6 },
  suggestText: { fontSize: 13, color: theme.colors.textPrimary },
  warn: { backgroundColor: '#FFF7ED', borderWidth: 1, borderColor: '#FED7AA', color: '#9A3412', fontSize: 12, padding: 8, borderRadius: 8, marginBottom: 10 },
  itemCard: { backgroundColor: '#F8FAFC', borderRadius: 10, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#EDF0F4' },
  itemNo: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary },
  lineTotal: { fontSize: 13, fontWeight: '800', color: theme.colors.textPrimary, marginTop: 4, textAlign: 'right' },
  totalsBox: { marginTop: 10, gap: 6, alignSelf: 'stretch' },
  tLabel: { fontSize: 13, color: theme.colors.textSecondary },
  tVal: { fontSize: 13, fontWeight: '800', color: theme.colors.textPrimary },
  billDone: { color: '#027A48', fontWeight: '800', textAlign: 'center' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', margin: 12, marginBottom: 0, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, gap: 6 },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: theme.colors.textPrimary },
});
