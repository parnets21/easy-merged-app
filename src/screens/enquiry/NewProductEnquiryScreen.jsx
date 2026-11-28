// src/screens/enquiry/NewProductEnquiryScreen.jsx
//
// Web "Enquiry Management > New Enquiry" (NewProductEnquiryModal):
//   Step 1  companies that gave this company access to their products
//   Step 2  that company's authorised products with live hold status
//           Select  -> backend holds the product for this user for 60 minutes
//           Submit  -> one enquiry per product goes to the owning company
// The hold lives in the database, so every user sees the same status. The list
// refreshes every 15 seconds; leaving the screen keeps the hold until it expires.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Platform, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';
import { productEnquiryService } from '../../services/productEnquiryService';
import { buildProductEnquiryPayload, heldByMe, holdCountdown } from '../../utils/enquiryLogic';
import { theme } from '../../utils/theme';

const NAV = theme.colors.primary;
const ACCENT = theme.colors.accent;
const money = (n) => (Number(n) > 0 ? `₹${Number(n).toLocaleString('en-IN')}` : '—');
const errText = (e, fallback) => e?.data?.message || e?.message || fallback;

function Countdown({ expiresAt }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!expiresAt) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [expiresAt]);
  return <Text style={s.countdown}>{holdCountdown(expiresAt, now).text}</Text>;
}

export default function NewProductEnquiryScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [companies, setCompanies] = useState(null);
  const [seller, setSeller] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState({});       // productId -> { qty, unit, suggested_price }
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    productEnquiryService.sellers()
      .then(setCompanies)
      .catch((e) => { setCompanies([]); setError(errText(e, 'Could not load companies.')); });
  }, []);

  const loadProducts = useCallback(async (companyId, quiet = false) => {
    if (!quiet) setLoading(true);
    try { setProducts(await productEnquiryService.sellerProducts(companyId)); }
    catch (e) { if (!quiet) setError(errText(e, 'Could not load products.')); }
    finally { if (!quiet) setLoading(false); }
  }, []);

  // Keep hold status in step with other users.
  useEffect(() => {
    if (!seller) return undefined;
    const t = setInterval(() => loadProducts(seller.company_id, true), 15000);
    return () => clearInterval(t);
  }, [seller, loadProducts]);

  const held = useMemo(() => heldByMe(products), [products]);
  const lineOf = (p) => lines[p._id] || { qty: '', unit: p.unit || 'Sq Ft', suggested_price: '' };
  const setLine = (p, patch) => setLines((l) => ({ ...l, [p._id]: { ...lineOf(p), ...patch } }));

  const openSeller = (c) => {
    setSeller(c); setError(''); setSearch(''); setProducts([]);
    loadProducts(c.company_id);
  };

  const select = async (p) => {
    setBusyId(p._id); setError('');
    try { await productEnquiryService.holdProduct(p._id); }
    catch (e) { setError(errText(e, 'Could not select this product.')); }
    finally { setBusyId(null); loadProducts(seller.company_id, true); }
  };

  const release = async (p) => {
    setBusyId(p._id);
    try { await productEnquiryService.releaseHold(p.hold.hold_id); } catch (_) { /* already closed */ }
    setBusyId(null);
    loadProducts(seller.company_id, true);
  };

  const submit = async () => {
    const built = buildProductEnquiryPayload(held, lines, remarks);
    if (built.error) { setError(built.error); return; }
    setSubmitting(true); setError('');
    try {
      // The backend returns { enquiries, failed } and rejects the call when none were created.
      const data = await productEnquiryService.submit(built.payload);
      const sent = data?.enquiries?.length || 0;
      const failed = data?.failed || [];
      const note = failed.length ? `\n\nNot sent: ${failed.map((f) => f.message).join(' ')}` : '';
      Alert.alert(
        'Enquiry sent',
        `${sent} enquir${sent === 1 ? 'y' : 'ies'} sent to ${seller.name}.${note}`,
        [{ text: 'OK', onPress: () => navigation.goBack() }],
      );
    } catch (e) {
      setError(errText(e, 'Could not send the enquiry.'));
      loadProducts(seller.company_id, true);
    } finally { setSubmitting(false); }
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q
      ? products.filter((p) => [p.name, p.code, p.size, p.finish, p.brand_name].some((v) => String(v || '').toLowerCase().includes(q)))
      : products;
  }, [products, search]);

  const top = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) : insets.top;

  const back = () => {
    if (seller) { setSeller(null); setError(''); } else navigation.goBack();
  };

  return (
    <View style={s.screen}>
      <StatusBar barStyle="light-content" backgroundColor={NAV} />
      <View style={[s.header, { paddingTop: top + 10 }]}>
        <TouchableOpacity onPress={back} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Icon name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={s.title}>{seller ? seller.name : 'New Enquiry'}</Text>
          <Text style={s.sub}>{seller ? 'Select products — each is held for you for 60 minutes' : 'Choose a company'}</Text>
        </View>
        {seller ? (
          <TouchableOpacity onPress={() => loadProducts(seller.company_id)} disabled={loading}>
            <Icon name="refresh" size={21} color="#fff" />
          </TouchableOpacity>
        ) : null}
      </View>

      {error ? <View style={s.errBox}><Text style={s.errText}>{error}</Text></View> : null}

      {/* Step 1 — companies */}
      {!seller ? (
        companies === null ? (
          <View style={s.center}><ActivityIndicator color={ACCENT} /></View>
        ) : (
          <FlatList
            data={companies}
            keyExtractor={(c) => String(c.company_id)}
            contentContainerStyle={{ padding: 12 }}
            ListEmptyComponent={<View style={s.center}><Text style={s.empty}>No company has given your company access to its products yet.</Text></View>}
            renderItem={({ item: c }) => (
              <TouchableOpacity style={s.company} onPress={() => openSeller(c)} activeOpacity={0.85}>
                <View style={s.companyIcon}><Icon name="domain" size={22} color={ACCENT} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.companyName}>{c.name}</Text>
                  <Text style={s.companyMeta}>{c.product_count} product{c.product_count === 1 ? '' : 's'}{c.city ? ` · ${c.city}` : ''}</Text>
                </View>
                <Icon name="chevron-right" size={20} color={theme.colors.textDisabled} />
              </TouchableOpacity>
            )}
          />
        )
      ) : (
        // Step 2 — authorised products
        <FlatList
          data={shown}
          keyExtractor={(p) => String(p._id)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 12, paddingBottom: 30 }}
          ListHeaderComponent={(
            <View>
              {held.length > 0 ? (
                <View style={s.heldBox}>
                  <View style={s.heldHead}>
                    <Icon name="lock" size={15} color="#C2410C" />
                    <Text style={s.heldTitle}>Selected products ({held.length})</Text>
                  </View>
                  {held.map((p) => {
                    const l = lineOf(p);
                    return (
                      <View key={p._id} style={s.heldItem}>
                        <View style={s.heldTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={s.pName} numberOfLines={1}>{p.name}</Text>
                            <Text style={s.pMeta}>{p.code} · Company price <Text style={s.bold}>{money(p.retail_price || p.mrp)}</Text></Text>
                          </View>
                          <Icon name="clock-outline" size={13} color="#C2410C" />
                          <Countdown expiresAt={p.hold.expires_at} />
                        </View>
                        <View style={s.heldInputs}>
                          <TextInput style={[s.input, { flex: 1 }]} placeholder="Qty *" keyboardType="decimal-pad"
                            placeholderTextColor={theme.colors.textDisabled} value={String(l.qty)} onChangeText={(v) => setLine(p, { qty: v })} />
                          <TextInput style={[s.input, { flex: 1 }]} placeholder="Unit"
                            placeholderTextColor={theme.colors.textDisabled} value={l.unit} onChangeText={(v) => setLine(p, { unit: v })} />
                          <TextInput style={[s.input, { flex: 1.4 }]} placeholder="Your price ₹ (optional)" keyboardType="decimal-pad"
                            placeholderTextColor={theme.colors.textDisabled} value={String(l.suggested_price || '')} onChangeText={(v) => setLine(p, { suggested_price: v })} />
                        </View>
                        <TouchableOpacity disabled={busyId === p._id || submitting} onPress={() => release(p)}>
                          <Text style={s.release}>Release</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                  <TextInput style={[s.input, { marginTop: 4 }]} placeholder="Remarks for the seller (optional)"
                    placeholderTextColor={theme.colors.textDisabled} value={remarks} onChangeText={setRemarks} />
                  <TouchableOpacity style={[s.submit, submitting && { opacity: 0.6 }]} disabled={submitting} onPress={submit}>
                    {submitting ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="send" size={15} color="#fff" />}
                    <Text style={s.submitText}>{submitting ? 'Sending…' : `Submit Enquiry (${held.length})`}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
              <View style={s.searchBar}>
                <Icon name="magnify" size={18} color={theme.colors.textDisabled} />
                <TextInput style={s.searchInput} placeholder="Search name, code, size…" placeholderTextColor={theme.colors.textDisabled}
                  value={search} onChangeText={setSearch} />
              </View>
              {loading ? <View style={s.center}><ActivityIndicator color={ACCENT} /></View> : null}
            </View>
          )}
          ListEmptyComponent={loading ? null : <View style={s.center}><Text style={s.empty}>No products.</Text></View>}
          renderItem={({ item: p }) => {
            const st = p.hold?.status;
            return (
              <View style={[s.pCard, st === 'held' && { opacity: 0.55 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.pName} numberOfLines={1}>{p.name}</Text>
                  <Text style={s.pMeta}>{p.code}{p.unit ? ` · ${p.unit}` : ''}</Text>
                  <Text style={s.pMeta}>{[p.size, p.finish].filter(Boolean).join(' · ') || '—'} · {money(p.retail_price || p.mrp)}</Text>
                  <View style={{ flexDirection: 'row', marginTop: 5 }}>
                    {st === 'mine' ? <View style={[s.pill, { backgroundColor: '#FFEDD5' }]}><Text style={[s.pillText, { color: '#C2410C' }]}>Held by you</Text></View> : null}
                    {st === 'held' ? <View style={[s.pill, { backgroundColor: '#F1F5F9' }]}><Text style={[s.pillText, { color: '#475569' }]}>Held</Text></View> : null}
                    {st === 'available' ? <View style={[s.pill, { backgroundColor: '#ECFDF5' }]}><Text style={[s.pillText, { color: '#047857' }]}>Available</Text></View> : null}
                  </View>
                </View>
                {st === 'available' ? (
                  <TouchableOpacity style={s.selectBtn} disabled={busyId === p._id} onPress={() => select(p)}>
                    {busyId === p._id ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.selectText}>Select</Text>}
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: NAV, paddingHorizontal: 14, paddingBottom: 14, flexDirection: 'row', alignItems: 'center' },
  title: { color: '#fff', fontSize: 18, fontWeight: '800' },
  sub: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 1 },
  errBox: { margin: 12, marginBottom: 0, padding: 10, backgroundColor: '#FEF2F2', borderRadius: 10, borderWidth: 1, borderColor: '#FECACA' },
  errText: { color: '#991B1B', fontSize: 12 },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, paddingHorizontal: 24 },
  empty: { color: theme.colors.textSecondary, fontSize: 13, textAlign: 'center' },
  company: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border, gap: 12 },
  companyIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: theme.colors.accentLight, alignItems: 'center', justifyContent: 'center' },
  companyName: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary },
  companyMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  heldBox: { borderWidth: 1, borderColor: '#FDBA74', backgroundColor: '#FFF7ED', borderRadius: 12, padding: 12, marginBottom: 12 },
  heldHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  heldTitle: { fontWeight: '800', color: theme.colors.textPrimary },
  heldItem: { backgroundColor: '#fff', borderRadius: 10, padding: 10, marginBottom: 8 },
  heldTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heldInputs: { flexDirection: 'row', gap: 6, marginTop: 8 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, color: theme.colors.textPrimary },
  release: { color: theme.colors.danger, fontSize: 12, fontWeight: '700', marginTop: 8, alignSelf: 'flex-end' },
  countdown: { color: '#C2410C', fontWeight: '800', fontSize: 12 },
  submit: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: ACCENT, borderRadius: 10, paddingVertical: 12, marginTop: 10 },
  submitText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 10, borderWidth: 1, borderColor: theme.colors.border, gap: 6, marginBottom: 10 },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 13, color: theme.colors.textPrimary },
  pCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border, gap: 10 },
  pName: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary },
  pMeta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  bold: { fontWeight: '800', color: theme.colors.textPrimary },
  pill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10 },
  pillText: { fontSize: 10, fontWeight: '800' },
  selectBtn: { backgroundColor: ACCENT, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 8, minWidth: 70, alignItems: 'center' },
  selectText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
