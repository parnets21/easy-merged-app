// src/screens/settings/SubscriptionPlanScreen.jsx
//
// Subscription plan change, same workflow and endpoints as the web "Subscription System":
//   GET  /subscriptions/plans    plans, prices, facilities, limits, modules (from the database)
//   GET  /subscriptions/current  current plan, expiry, payment status, usage against limits
//   GET  /subscriptions          billing history
//   POST /subscriptions          { plan, payment_done }  (Company Owner only)
//
// A plan is never activated by selecting it. For a paid plan the owner reviews the payment
// details and must complete the payment step; the app then re-reads /subscriptions/current and
// only reports success when the backend shows the new plan. The payment is recorded by the
// backend exactly as on the web (see the "test mode" note shown on the payment step).
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Modal, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import PrimaryButton from '../../components/PrimaryButton';
import useAuth from '../../hooks/useAuth';
import { fmtDate, inr } from '../../config/moduleKit';
import { subscriptionService } from '../../services/subscriptionService';
import {
  canChangePlan, durationText, isPaidPlan, limitText, moduleCount, planAction, styleOf,
} from '../../utils/subscriptionPlans';
import { theme } from '../../utils/theme';

const ACTION_LABEL = { renew: 'Renew Plan', upgrade: 'Upgrade', downgrade: 'Downgrade' };
const USAGE = [['Users', 'users'], ['Products', 'products'], ['Customers', 'customers'], ['Enquiries', 'enquiries']];

export default function SubscriptionPlanScreen() {
  const { user, refreshUser } = useAuth();
  const isOwner = canChangePlan(user);
  const [tab, setTab] = useState('plans');
  const [plans, setPlans] = useState([]);
  const [info, setInfo] = useState(null);          // GET /subscriptions/current
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);      // { kind: 'success'|'error'|'info', text }
  // payment dialog: { plan, stage: 'review' | 'processing' | 'failed', error }
  const [pay, setPay] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const [cur, pl] = await Promise.all([subscriptionService.current(), subscriptionService.plans()]);
      setInfo(cur); setPlans(pl);
      return cur;
    } catch (e) {
      setError(e?.message || 'Could not load subscription details.');
      return null;
    } finally { setLoading(false); setRefreshing(false); }
  }, []);

  const loadHistory = useCallback(async () => {
    try { setHistory(await subscriptionService.history()); } catch { setHistory([]); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (tab === 'history') loadHistory(); }, [tab, loadHistory]);

  const ent = info?.entitlements;
  const currentKey = ent?.plan_key || info?.plan || 'Free';
  const currentPlan = plans.find(p => p.key === currentKey) || { key: currentKey, name: currentKey, sort_order: 0 };
  const expired = !!ent?.is_expired;
  const st = styleOf(currentKey);

  const startChange = (plan) => {
    setNotice(null);
    setPay({ plan, stage: 'review', error: '' });
  };

  const cancelPayment = () => {
    if (pay?.stage === 'processing') return;
    if (pay && isPaidPlan(pay.plan)) setNotice({ kind: 'info', text: `Payment cancelled. Your plan is still ${currentPlan.name || currentKey}.` });
    setPay(null);
  };

  const confirm = async () => {
    const { plan } = pay;
    setPay(p => ({ ...p, stage: 'processing', error: '' }));
    try {
      await subscriptionService.changePlan({ plan: plan.key, paymentDone: isPaidPlan(plan) });
      // Do not trust the POST alone: read the subscription back and check the plan really changed.
      const cur = await load();
      const nowKey = cur?.entitlements?.plan_key || cur?.plan;
      if (nowKey !== plan.key) throw new Error('The payment was submitted but the plan did not change. Please check Billing History or try again.');
      await refreshUser?.().catch(() => {});      // reload module access + limits for the new plan
      setPay(null);
      setNotice({ kind: 'success', text: `Your plan is now ${plan.name}. Module access and limits were updated.` });
    } catch (e) {
      setPay(p => ({ ...p, stage: 'failed', error: e?.message || 'Plan change failed. Please try again.' }));
    }
  };

  if (loading) return <View style={s.screen}><ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} /></View>;
  if (error && !info) {
    return (
      <View style={[s.screen, s.center]}>
        <Text style={s.err}>{error}</Text>
        <PrimaryButton title="Retry" onPress={() => { setLoading(true); load(); }} style={s.retry} />
      </View>
    );
  }

  const target = pay?.plan;
  const targetPaid = isPaidPlan(target);
  const targetAction = target ? planAction(target, currentKey, currentPlan, expired) : null;

  return (
    <View style={s.screen}>
      <ScrollView
        contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        {notice ? (
          <View style={[s.notice, notice.kind === 'success' ? s.noticeOk : notice.kind === 'error' ? s.noticeErr : s.noticeInfo]}>
            <Text style={s.noticeText}>{notice.text}</Text>
          </View>
        ) : null}

        <View style={[s.currentBox, { backgroundColor: st.color }]}>
          <Text style={s.currentLabel}>Current Plan{expired ? ' · Expired' : ''}</Text>
          <Text style={s.currentPlan}>{currentPlan.name || currentKey}</Text>
          <Text style={s.currentSub}>
            {info?.company_name || 'Your company'}{ent?.expires_at ? ` · ${expired ? 'Expired' : 'Expires'} ${fmtDate(ent.expires_at)}` : ' · No expiry'}
          </Text>
          <Text style={s.currentSub}>Payment: {ent?.payment_status || 'Free'}</Text>
        </View>

        <View style={s.usageGrid}>
          {USAGE.map(([label, key]) => {
            const used = info?.usage?.[key] ?? 0;
            const limit = ent?.limits?.[key];
            const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
            return (
              <View key={key} style={s.usageCard}>
                <Text style={s.usageLabel}>{label}</Text>
                <Text style={s.usageValue}>{used} / {limitText(limit)}</Text>
                {limit > 0 ? <View style={s.bar}><View style={[s.barFill, { width: `${pct}%`, backgroundColor: pct >= 90 ? theme.colors.danger : theme.colors.primary }]} /></View> : null}
              </View>
            );
          })}
        </View>

        {!isOwner ? <Text style={s.ownerNote}>Only the Company Owner can change the subscription plan.</Text> : null}

        <View style={s.tabs}>
          {[['plans', 'Plans & Pricing'], ['history', 'Billing History']].map(([k, l]) => (
            <TouchableOpacity key={k} style={[s.tab, tab === k && s.tabOn]} onPress={() => setTab(k)}>
              <Text style={[s.tabText, tab === k && s.tabTextOn]}>{l}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === 'plans' ? plans.map(plan => {
          const ps = styleOf(plan.key);
          const action = planAction(plan, currentKey, currentPlan, expired);
          const mods = moduleCount(plan);
          return (
            <View key={plan.key} style={[s.planCard, { borderColor: ps.color }, action === 'current' && s.activePlan]}>
              <View style={s.planHeader}>
                <Text style={[s.planName, { color: ps.color }]}>{plan.name}</Text>
                <View style={s.priceBox}>
                  <Text style={s.planPrice}>{isPaidPlan(plan) ? inr(plan.price) : 'Free'}</Text>
                  {isPaidPlan(plan) ? <Text style={s.planPer}>{durationText(plan)}</Text> : null}
                </View>
              </View>
              {plan.description ? <Text style={s.desc}>{plan.description}</Text> : null}
              {(plan.facilities || []).map(f => (
                <View key={f} style={s.featureRow}>
                  <Text style={s.checkmark}>✓</Text>
                  <Text style={s.featureText}>{f}</Text>
                </View>
              ))}
              <View style={s.limits}>
                {USAGE.map(([label, key]) => (
                  <Text key={key} style={s.limitText}>{label}: {limitText(plan.limits?.[key])}</Text>
                ))}
                {mods ? <Text style={s.limitText}>Modules: {mods}</Text> : null}
                {(plan.features || []).length ? <Text style={s.limitText}>Features: {plan.features.length}</Text> : null}
              </View>
              {action === 'current' ? <Text style={s.activeBadge}>✓ Current Plan</Text> : (
                <TouchableOpacity
                  style={[s.upgradeBtn, { backgroundColor: ps.color }, !isOwner && s.btnOff]}
                  onPress={() => startChange(plan)} disabled={!isOwner} activeOpacity={0.85}
                >
                  <Text style={s.upgradeBtnText}>{ACTION_LABEL[action]} · {plan.name}</Text>
                </TouchableOpacity>
              )}
            </View>
          );
        }) : (
          history.length === 0 ? <Text style={s.empty}>No billing history yet.</Text> : history.map(h => (
            <View key={h._id} style={s.histCard}>
              <View style={s.planHeader}>
                <Text style={s.histPlan}>{h.plan_name || h.plan}</Text>
                <Text style={[s.histStatus, h.status === 'Active' && s.histActive]}>{h.status}</Text>
              </View>
              <Text style={s.histLine}>Price: {Number(h.price) > 0 ? inr(h.price) : 'Free'} · Payment: {h.payment_status || '—'}</Text>
              <Text style={s.histLine}>{fmtDate(h.starts_at)} → {h.expires_at ? fmtDate(h.expires_at) : 'No expiry'}</Text>
            </View>
          ))
        )}
      </ScrollView>

      <Modal visible={!!pay} transparent animationType="slide" onRequestClose={cancelPayment}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            {target ? (
              <>
                <Text style={s.modalTitle}>
                  {targetAction === 'renew' ? 'Renew' : targetAction === 'downgrade' ? 'Downgrade to' : 'Upgrade to'} {target.name} Plan
                </Text>
                {targetAction === 'downgrade' ? (
                  <Text style={s.modalWarn}>Modules not included in the {target.name} plan will be locked. Your data is kept and is available again if you upgrade.</Text>
                ) : null}
                <View style={s.payBox}>
                  {[['Plan', target.name], ['Amount', targetPaid ? inr(target.price) : 'Free'], ['Validity', Number(target.duration_days) ? `${target.duration_days} days` : 'No expiry'],
                    ['Current plan', currentPlan.name || currentKey]].map(([k, v]) => (
                    <View key={k} style={s.payRow}><Text style={s.payK}>{k}</Text><Text style={s.payV}>{v}</Text></View>
                  ))}
                </View>
                {targetPaid ? (
                  <Text style={s.testNote}>
                    Test mode. The payment step is the same as the web app: no money is charged and the backend records it as
                    "Test Paid (Simulated)", not as a verified payment. The plan changes only after you complete this step and the server confirms it.
                  </Text>
                ) : <Text style={s.modalWarn}>The Free plan needs no payment.</Text>}
                {pay.stage === 'processing' ? (
                  <View style={s.processing}><ActivityIndicator color={theme.colors.accent} /><Text style={s.processingText}>Waiting for the server to confirm…</Text></View>
                ) : null}
                {pay.stage === 'failed' ? <Text style={s.failText}>Payment failed: {pay.error}</Text> : null}
                <View style={s.btnRow}>
                  <PrimaryButton title="Cancel" variant="outline" style={s.flex} disabled={pay.stage === 'processing'} onPress={cancelPayment} />
                  <PrimaryButton
                    title={pay.stage === 'failed' ? 'Retry' : targetPaid ? 'Payment Done' : 'Confirm'}
                    style={s.flex} loading={pay.stage === 'processing'} onPress={confirm}
                  />
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  loader: { marginTop: 60 },
  err: { color: theme.colors.danger, textAlign: 'center', fontSize: 13 },
  retry: { marginTop: 10, paddingHorizontal: 24 },
  body: { padding: 16, paddingBottom: 40 },
  notice: { borderRadius: 10, padding: 12, marginBottom: 12, borderWidth: 1 },
  noticeOk: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  noticeErr: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  noticeInfo: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
  noticeText: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary },
  currentBox: { borderRadius: 12, padding: 16, marginBottom: 12 },
  currentLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  currentPlan: { color: '#fff', fontSize: 24, fontWeight: '800' },
  currentSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 },
  usageGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, marginBottom: 8 },
  usageCard: { width: '50%', padding: 4 },
  usageLabel: { fontSize: 11, color: theme.colors.textSecondary },
  usageValue: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary },
  bar: { height: 5, borderRadius: 3, backgroundColor: theme.colors.border, marginTop: 4 },
  barFill: { height: 5, borderRadius: 3 },
  ownerNote: { fontSize: 12.5, color: theme.colors.textSecondary, marginVertical: 8 },
  tabs: { flexDirection: 'row', gap: 8, marginVertical: 10 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: '#E8EDF3' },
  tabOn: { backgroundColor: theme.colors.primary },
  tabText: { fontSize: 12.5, fontWeight: '700', color: theme.colors.textSecondary },
  tabTextOn: { color: '#fff' },
  planCard: { backgroundColor: theme.colors.surface, borderRadius: 12, borderWidth: 1.5, padding: 16, marginBottom: 12, elevation: 1 },
  activePlan: { borderWidth: 2, elevation: 4 },
  planHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  planName: { fontSize: 18, fontWeight: '800' },
  priceBox: { alignItems: 'flex-end' },
  planPrice: { fontSize: 16, fontWeight: '800', color: theme.colors.textPrimary },
  planPer: { fontSize: 11, color: theme.colors.textSecondary },
  desc: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 8 },
  featureRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 4 },
  checkmark: { color: theme.colors.secondary, fontWeight: '700', marginRight: 8 },
  featureText: { flex: 1, fontSize: 13, color: theme.colors.textSecondary },
  limits: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9', flexDirection: 'row', flexWrap: 'wrap' },
  limitText: { width: '50%', fontSize: 12, color: theme.colors.textSecondary, paddingVertical: 1 },
  upgradeBtn: { marginTop: 12, paddingVertical: 11, borderRadius: 8, alignItems: 'center' },
  btnOff: { opacity: 0.45 },
  upgradeBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  activeBadge: { marginTop: 12, fontSize: 13, fontWeight: '700', color: theme.colors.secondary, textAlign: 'center' },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 30 },
  histCard: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 8 },
  histPlan: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary },
  histStatus: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  histActive: { color: theme.colors.success },
  histLine: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18 },
  modalTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 8 },
  modalWarn: { fontSize: 12.5, color: theme.colors.textSecondary, marginBottom: 8 },
  payBox: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: 12, marginBottom: 10 },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  payK: { fontSize: 13, color: theme.colors.textSecondary },
  payV: { fontSize: 13, fontWeight: '700', color: theme.colors.textPrimary },
  testNote: { fontSize: 12, color: '#1D4ED8', backgroundColor: '#EFF6FF', borderRadius: 8, padding: 10, marginBottom: 8 },
  processing: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 6 },
  processingText: { fontSize: 12.5, color: theme.colors.textSecondary },
  failText: { fontSize: 12.5, color: theme.colors.danger, fontWeight: '600', marginVertical: 6 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  flex: { flex: 1 },
});
