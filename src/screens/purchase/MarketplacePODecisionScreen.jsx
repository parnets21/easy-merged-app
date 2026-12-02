// src/screens/purchase/MarketplacePODecisionScreen.jsx
// Seller side of a Marketplace PO: accept / reject the whole PO, or line by line.
// Same request as the web: PATCH /purchase-orders/incoming/:id/decision
//   { decision: 'accept' | 'reject', reason, lines: [{ line_id, accept, remarks }] }
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import { call, unwrapObj } from '../../services/moduleService';
import { fmtDate, inr } from '../../config/moduleKit';
import { theme } from '../../utils/theme';

export default function MarketplacePODecisionScreen({ route, navigation }) {
  const poId = route.params?.poId;
  const [po, setPo] = useState(null);
  const [err, setErr] = useState('');
  const [lines, setLines] = useState({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    call('GET', `/purchase-orders/incoming/${poId}`)
      .then(res => {
        if (!alive) return;
        const d = unwrapObj(res);
        setPo(d);
        setLines(Object.fromEntries((d.items || []).map(i => [i.line_id, { accept: true, remarks: '' }])));
      })
      .catch(e => { if (alive) setErr(e?.message || 'Could not load the purchase order.'); });
    return () => { alive = false; };
  }, [poId]);

  const accepted = Object.values(lines).filter(l => l.accept).length;

  const submit = async (decision) => {
    if (decision === 'reject' && !reason.trim()) { Alert.alert('Required', 'Enter a reason for rejecting the PO.'); return; }
    if (decision === 'accept' && !accepted) { Alert.alert('Required', 'Accept at least one line, or reject the whole PO.'); return; }
    setBusy(true);
    try {
      const body = decision === 'reject'
        ? { decision, reason: reason.trim() }
        : { decision, reason: reason.trim(), lines: Object.entries(lines).map(([line_id, l]) => ({ line_id, accept: l.accept, remarks: l.remarks })) };
      const res = await call('PATCH', `/purchase-orders/incoming/${poId}/decision`, body);
      Alert.alert('Saved', res?.message || 'Decision saved.', [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (e) {
      Alert.alert('Could not save the decision', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (err) return <View style={s.root}><ScreenHeader title="Accept / Reject PO" navigation={navigation} /><Text style={s.err}>{err}</Text></View>;
  if (!po) return <View style={s.root}><ScreenHeader title="Accept / Reject PO" navigation={navigation} /><ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} /></View>;

  return (
    <View style={s.root}>
      <ScreenHeader title={`Accept / Reject ${po.po_number}`} subtitle={po.buyer?.name} navigation={navigation} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Text style={s.hint}>
          Buyer: {po.buyer?.name || '—'} · Grand total {inr(po.grand_total)}{po.expected_delivery_date ? ` · Delivery ${fmtDate(po.expected_delivery_date)}` : ''}
        </Text>
        {(po.items || []).map(i => {
          const l = lines[i.line_id] || { accept: true, remarks: '' };
          return (
            <View key={i.line_id} style={[s.card, !l.accept && s.off]}>
              <View style={s.head}>
                <View style={s.titleWrap}>
                  <Text style={s.name}>{i.product_name}</Text>
                  <Text style={s.sub}>{i.quantity} {i.unit} · Rate {inr(i.rate)} · {inr(i.amount)}</Text>
                </View>
                <Switch value={l.accept} onValueChange={(v) => setLines(p => ({ ...p, [i.line_id]: { ...p[i.line_id], accept: v } }))} trackColor={{ true: theme.colors.accent }} />
              </View>
              <TextInput
                style={s.input}
                placeholder="Line remarks (optional)"
                placeholderTextColor={theme.colors.textDisabled}
                value={l.remarks}
                onChangeText={(t) => setLines(p => ({ ...p, [i.line_id]: { ...p[i.line_id], remarks: t } }))}
              />
            </View>
          );
        })}
        <Text style={s.label}>Remarks / reason (required to reject the whole PO)</Text>
        <TextInput style={[s.input, s.multi]} multiline value={reason} onChangeText={setReason} />
        <PrimaryButton
          title={accepted === (po.items || []).length ? 'Accept PO' : `Accept ${accepted} of ${(po.items || []).length} lines`}
          disabled={!accepted} loading={busy} onPress={() => submit('accept')} style={s.btn}
        />
        <PrimaryButton title="Reject whole PO" variant="outline" disabled={busy} onPress={() => submit('reject')} style={[s.btn, s.danger]} />
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  loader: { marginTop: 50 },
  err: { color: theme.colors.danger, textAlign: 'center', margin: 24 },
  body: { padding: 16, paddingBottom: 60 },
  hint: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 12, lineHeight: 18 },
  card: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 10 },
  off: { opacity: 0.6 },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  titleWrap: { flex: 1 },
  name: { fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary },
  sub: { fontSize: 12, color: theme.colors.textSecondary },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginTop: 10, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: theme.colors.textPrimary, backgroundColor: '#fff' },
  multi: { height: 80, textAlignVertical: 'top' },
  btn: { marginTop: 12 },
  danger: { borderColor: theme.colors.danger },
});
