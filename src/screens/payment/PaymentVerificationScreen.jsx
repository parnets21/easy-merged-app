// src/screens/payment/PaymentVerificationScreen.jsx
// Invoice payments waiting for OTP verification (web: Payment Management > Invoice Collections).
//   GET /invoices/pending-verification?status=pending|verified|all
// Verification itself happens in PaymentOtpModal (send OTP / verify / resend).
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import EmptyState from '../../components/EmptyState';
import ErrorMessage from '../../components/ErrorMessage';
import LoadingSpinner from '../../components/LoadingSpinner';
import PaymentOtpModal from '../../components/PaymentOtpModal';
import ScreenHeader from '../../components/ScreenHeader';
import usePermissions from '../../hooks/usePermissions';
import { fmtDate, inr } from '../../config/moduleKit';
import { invoiceService } from '../../services/invoiceService';
import { theme } from '../../utils/theme';

const FILTERS = [['pending', 'Pending'], ['verified', 'Verified'], ['all', 'All']];
const TONE = { Verified: '#059669', 'OTP Sent': '#2563EB', Pending: '#D97706' };

export default function PaymentVerificationScreen({ navigation }) {
  const { canPerform } = usePermissions();
  const canVerify = canPerform('payments', 'collect');
  const [filter, setFilter] = useState('pending');
  const [data, setData] = useState({ collections: [], pending: 0, verified: 0, total_amount: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [active, setActive] = useState(null);

  const load = useCallback(async (silent) => {
    if (!silent) setLoading(true);
    setError('');
    try { setData(await invoiceService.pendingVerification(filter)); }
    catch (e) { setError(e?.message || 'Could not load payments.'); }
    finally { setLoading(false); setRefreshing(false); }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const renderItem = ({ item }) => {
    const st = item.verification_status || 'Pending';
    const tone = TONE[st] || TONE.Pending;
    return (
      <TouchableOpacity style={s.card} activeOpacity={0.85} onPress={() => navigation.navigate('InvoiceDetail', { invoiceId: item.invoice_id })}>
        <View style={s.top}>
          <View style={s.flex}>
            <Text style={s.name} numberOfLines={1}>{item.customer_name || '—'}</Text>
            <Text style={s.meta}>{item.invoice_no} · payment {item.payment_seq}/{item.payment_count}</Text>
          </View>
          <View style={s.right}>
            <Text style={s.amount}>{inr(item.amount)}</Text>
            <Text style={[s.badge, { color: tone, borderColor: tone }]}>{st}</Text>
          </View>
        </View>
        <Text style={s.meta}>
          {fmtDate(item.payment_date)} · {item.payment_mode}{item.reference_no ? ` · Ref ${item.reference_no}` : ''}
        </Text>
        <Text style={s.meta}>
          Collected by {item.received_by_name || '—'} · Balance after {inr(item.balance_after)}
        </Text>
        {st === 'Verified' ? (
          <Text style={s.verified}>Verified by {item.verified_by_name || 'admin'}{item.verified_at ? ` on ${fmtDate(item.verified_at)}` : ''}</Text>
        ) : canVerify ? (
          <TouchableOpacity style={s.verifyBtn} onPress={() => setActive(item)} activeOpacity={0.8}>
            <Text style={s.verifyText}>{st === 'OTP Sent' ? 'Enter OTP' : 'Verify with OTP'}</Text>
          </TouchableOpacity>
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={s.root}>
      <ScreenHeader title="Payment Verification" subtitle={`${data.pending} pending · ${data.verified} verified`} navigation={navigation} />
      <View style={s.filters}>
        {FILTERS.map(([k, l]) => (
          <TouchableOpacity key={k} style={[s.pill, filter === k && s.pillOn]} onPress={() => setFilter(k)} activeOpacity={0.8}>
            <Text style={[s.pillText, filter === k && s.pillTextOn]}>{l}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {loading ? <LoadingSpinner /> : error ? <ErrorMessage message={error} onRetry={() => load()} /> : (
        <FlatList
          data={data.collections}
          keyExtractor={(i) => i.payment_id}
          renderItem={renderItem}
          contentContainerStyle={s.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} />}
          ListEmptyComponent={<EmptyState icon="✅" title={filter === 'pending' ? 'No payments waiting for verification' : 'No payments found'} />}
        />
      )}
      <PaymentOtpModal
        visible={!!active}
        entry={active}
        onClose={() => setActive(null)}
        onChanged={() => load(true)}
        onVerified={(r) => {
          setActive(null);
          Alert.alert('Payment verified', `${inr(r.payment_amount)} collected by ${r.received_by || 'staff'} is now verified.`);
          load(true);
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },
  filters: { flexDirection: 'row', padding: 12, gap: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  pill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, backgroundColor: '#F0F2F8' },
  pillOn: { backgroundColor: theme.colors.primary },
  pillText: { fontSize: 12.5, fontWeight: '700', color: theme.colors.textSecondary },
  pillTextOn: { color: '#fff' },
  list: { padding: 12, paddingBottom: 40, flexGrow: 1 },
  card: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 13, marginBottom: 10 },
  top: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  right: { alignItems: 'flex-end' },
  name: { fontSize: 14.5, fontWeight: '800', color: theme.colors.textPrimary },
  amount: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary },
  badge: { fontSize: 11, fontWeight: '800', borderWidth: 1, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 1, marginTop: 3 },
  meta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  verified: { fontSize: 12, color: '#059669', fontWeight: '700', marginTop: 6 },
  verifyBtn: { marginTop: 10, backgroundColor: theme.colors.accent, borderRadius: 8, paddingVertical: 9, alignItems: 'center' },
  verifyText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
