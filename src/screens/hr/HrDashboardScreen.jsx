// src/screens/hr/HrDashboardScreen.jsx
// HR Dashboard — same single call as the web: GET /employees/hr-dashboard.
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import AccessDenied from '../../components/AccessDenied';
import usePermissions from '../../hooks/usePermissions';
import { call, unwrapObj } from '../../services/moduleService';
import { fmtDate, inr } from '../../config/moduleKit';
import { theme } from '../../utils/theme';

const dayLabel = (n) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `in ${n} days`);

function Stat({ label, value, sub, color }) {
  return (
    <View style={[s.stat, { borderLeftColor: color }]}>
      <Text style={s.statV}>{value}</Text>
      <Text style={s.statK}>{label}</Text>
      {sub ? <Text style={s.statSub}>{sub}</Text> : null}
    </View>
  );
}

function Panel({ title, count, empty, children }) {
  return (
    <View style={s.panel}>
      <Text style={s.panelTitle}>{title}{count != null ? `  (${count})` : ''}</Text>
      {count === 0 ? <Text style={s.empty}>{empty}</Text> : children}
    </View>
  );
}

const Row = ({ primary, secondary, right }) => (
  <View style={s.row}>
    <View style={s.rowMain}>
      <Text style={s.primary} numberOfLines={1}>{primary}</Text>
      {secondary ? <Text style={s.secondary} numberOfLines={1}>{secondary}</Text> : null}
    </View>
    {right ? <Text style={s.right}>{right}</Text> : null}
  </View>
);

const Bar = ({ label, n, total, color }) => (
  <View style={s.barWrap}>
    <View style={s.barHead}><Text style={s.barLabel}>{label}</Text><Text style={s.barN}>{n}</Text></View>
    <View style={s.track}><View style={[s.fill, { width: `${Math.min(100, (n / Math.max(1, total)) * 100)}%`, backgroundColor: color }]} /></View>
  </View>
);

export default function HrDashboardScreen({ navigation }) {
  const { can } = usePermissions();
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try { setD(unwrapObj(await call('GET', '/employees/hr-dashboard'))); } catch (e) { setError(e?.message || 'Could not load the HR dashboard.'); } finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!can('employees')) return <AccessDenied navigation={navigation} />;

  let body = null;
  if (loading && !d) body = <ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} />;
  else if (error) body = <View style={s.center}><Text style={s.err}>{error}</Text><PrimaryButton title="Retry" onPress={() => load()} style={s.retry} /></View>;
  else if (d) {
    const a = d.attendance_today; const totalActive = d.headcount.active || 1;
    const present = a.present + a.late + a.half_day;
    const maxDept = Math.max(1, ...d.departments.map(x => x.count));
    body = (
      <>
        <View style={s.stats}>
          <Stat color="#2563EB" label="Active employees" value={d.headcount.active} sub={`${d.headcount.on_probation} on probation · ${d.headcount.on_notice} on notice`} />
          <Stat color="#059669" label="Present today" value={present} sub={`${a.not_marked} not marked yet`} />
          <Stat color="#D97706" label="On leave today" value={d.leave.on_leave_today.length} sub={`${d.leave.pending_requests} request(s) pending`} />
          <Stat color="#7C3AED" label="Monthly payroll cost" value={inr(d.payroll.pending_monthly_cost)} sub={d.payroll.records ? `${d.payroll.paid}/${d.payroll.records} paid this month` : 'Not processed this month'} />
        </View>
        <Panel title="Today's attendance">
          {[['Present', a.present, '#059669'], ['Late', a.late, '#D97706'], ['Half day', a.half_day, '#2563EB'], ['On leave', a.on_leave, '#7C3AED'], ['Marked absent', a.absent_marked, '#DC2626'], ['Not marked', a.not_marked, '#94A3B8']]
            .map(([label, n, color]) => <Bar key={label} label={label} n={n} total={totalActive} color={color} />)}
        </Panel>
        <Panel title="Headcount by department" count={d.departments.length} empty="No employees yet">
          {d.departments.map(x => <Bar key={x.name} label={x.name} n={x.count} total={maxDept} color={theme.colors.primary} />)}
        </Panel>
        <Panel title="Who's on leave today" count={d.leave.on_leave_today.length} empty="Everyone is in">
          {d.leave.on_leave_today.map((l, i) => <Row key={i} primary={l.name} secondary={l.department} right={l.type} />)}
        </Panel>
        <Panel title="Probation ending (30 days)" count={d.probation_ending.length} empty="No probation ending soon">
          {d.probation_ending.map(p => <Row key={p._id} primary={p.name} secondary={`${p.designation || '—'} · ${p.department || '—'}`} right={p.days_left < 0 ? `${-p.days_left}d overdue` : p.days_left === 0 ? 'Today' : `${p.days_left}d left`} />)}
        </Panel>
        <Panel title="Birthdays (30 days)" count={d.birthdays.length} empty="No upcoming birthdays">
          {d.birthdays.map(b => <Row key={b._id} primary={b.name} secondary={b.department} right={dayLabel(b.in_days)} />)}
        </Panel>
        <Panel title="Work anniversaries (30 days)" count={d.anniversaries.length} empty="No upcoming anniversaries">
          {d.anniversaries.map(b => <Row key={b._id} primary={b.name} secondary={`${b.years} year${b.years > 1 ? 's' : ''} with the company`} right={dayLabel(b.in_days)} />)}
        </Panel>
        <Panel title="New joiners (30 days)" count={d.new_joiners.length} empty="No new joiners">
          {d.new_joiners.map(n => <Row key={n._id} primary={n.name} secondary={`${n.designation || '—'} · ${n.department || '—'}`} right={fmtDate(n.join_date)} />)}
          {d.onboarding.hired_without_case > 0 ? <Text style={s.warn}>{d.onboarding.hired_without_case} new joiner(s) have no onboarding checklist yet.</Text> : null}
        </Panel>
        <Panel title="Exits in progress" count={d.exits_in_progress.length} empty="No one is leaving">
          {d.exits_in_progress.map(x => <Row key={x._id} primary={x.name} secondary={x.department} right={`LWD ${fmtDate(x.last_working_day)}`} />)}
        </Panel>
      </>
    );
  }

  return (
    <View style={s.root}>
      <ScreenHeader title="HR Dashboard" subtitle="People, attendance, leave and payroll at a glance" navigation={navigation} />
      <ScrollView contentContainerStyle={s.body} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} colors={[theme.colors.accent]} />}>
        {body}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  body: { padding: 14, paddingBottom: 40 },
  loader: { marginTop: 40 },
  center: { alignItems: 'center', marginTop: 40 },
  err: { color: theme.colors.danger, textAlign: 'center' },
  retry: { marginTop: 12, paddingHorizontal: 24 },
  stats: { marginBottom: 6 },
  stat: { backgroundColor: '#fff', borderRadius: 10, borderLeftWidth: 4, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  statV: { fontSize: 20, fontWeight: '800', color: theme.colors.textPrimary },
  statK: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  statSub: { fontSize: 11, color: theme.colors.textDisabled, marginTop: 2 },
  panel: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 12 },
  panelTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 8 },
  empty: { fontSize: 13, color: theme.colors.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  rowMain: { flex: 1 },
  primary: { fontSize: 13, fontWeight: '700', color: theme.colors.textPrimary },
  secondary: { fontSize: 11, color: theme.colors.textSecondary },
  right: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary, marginLeft: 8 },
  warn: { marginTop: 8, fontSize: 12, color: '#92400E', backgroundColor: '#FFFBEB', padding: 8, borderRadius: 8 },
  barWrap: { marginBottom: 8 },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  barLabel: { fontSize: 12.5, fontWeight: '600', color: theme.colors.textPrimary },
  barN: { fontSize: 12.5, fontWeight: '800', color: theme.colors.textPrimary },
  track: { height: 6, borderRadius: 3, backgroundColor: '#EEF2F7' },
  fill: { height: 6, borderRadius: 3 },
});
