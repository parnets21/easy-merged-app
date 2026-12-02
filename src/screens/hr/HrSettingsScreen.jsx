// src/screens/hr/HrSettingsScreen.jsx
// HR & Payroll Settings — same API as the web: GET / PUT /employees/hr-settings
// (weekly off, working days, salary structure, PF / ESI / professional tax, defaults).
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import AccessDenied from '../../components/AccessDenied';
import usePermissions from '../../hooks/usePermissions';
import { call, unwrapObj } from '../../services/moduleService';
import { inr } from '../../config/moduleKit';
import { theme } from '../../utils/theme';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PT_MODES = [['karnataka', 'Karnataka'], ['maharashtra', 'Maharashtra'], ['custom', 'Custom'], ['none', 'None']];

// Same split the server uses (utils/payrollCalc buildSalaryStructure) — preview only.
function previewStructure(gross, st) {
  const basic = Math.round(gross * (st.basic_pct / 100) * 100) / 100;
  const hra = Math.round(basic * (st.hra_pct / 100) * 100) / 100;
  const conveyance = Math.min(st.conveyance, Math.max(0, gross - basic - hra));
  return { basic, hra, conveyance, special: Math.max(0, Math.round((gross - basic - hra - conveyance) * 100) / 100) };
}

function Section({ title, hint, children }) {
  return (
    <View style={s.section}>
      <Text style={s.sTitle}>{title}</Text>
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

function Chips({ options, value, onChange, disabled }) {
  return (
    <View style={s.chips}>
      {options.map(([v, l]) => (
        <TouchableOpacity key={v} disabled={disabled} style={[s.chip, value === v && s.chipOn]} onPress={() => onChange(v)}>
          <Text style={[s.chipText, value === v && s.chipTextOn]}>{l}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function HrSettingsScreen({ navigation }) {
  const { can, canPerform } = usePermissions();
  const editable = canPerform('hr_settings', 'edit');
  const [st, setSt] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sample, setSample] = useState('30000');

  useEffect(() => {
    call('GET', '/employees/hr-settings').then(r => setSt(unwrapObj(r))).catch(e => setError(e?.message || 'Could not load HR settings.'));
  }, []);

  const up = (path, value) => setSt(prev => {
    const next = JSON.parse(JSON.stringify(prev));
    const keys = path.split('.');
    let o = next;
    keys.slice(0, -1).forEach(k => { o = o[k]; });
    o[keys[keys.length - 1]] = value;
    return next;
  });
  const numUp = (path) => (t) => up(path, t === '' ? '' : Number(t.replace(/[^0-9.]/g, '')) || 0);

  const save = async () => {
    const pct = (v) => Number(v) >= 0 && Number(v) <= 100;
    if (!pct(st.salary_structure.basic_pct) || !pct(st.salary_structure.hra_pct)) { Alert.alert('Invalid', 'Basic % and HRA % must be between 0 and 100.'); return; }
    setSaving(true);
    try {
      const { weekly_off, working_days_mode, salary_structure, pf, esi, pt, gratuity_enabled, default_notice_days, default_probation_months } = st;
      const res = await call('PUT', '/employees/hr-settings', { weekly_off, working_days_mode, salary_structure, pf, esi, pt, gratuity_enabled, default_notice_days, default_probation_months });
      setSt(unwrapObj(res));
      Alert.alert('Saved', 'HR settings saved.');
    } catch (e) { Alert.alert('Could not save', e?.message || 'Please try again.'); } finally { setSaving(false); }
  };

  if (!can('hr_settings')) return <AccessDenied navigation={navigation} />;
  if (error) return <View style={s.root}><ScreenHeader title="HR & Payroll Settings" navigation={navigation} /><Text style={s.err}>{error}</Text></View>;
  if (!st) return <View style={s.root}><ScreenHeader title="HR & Payroll Settings" navigation={navigation} /><ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} /></View>;

  const pv = previewStructure(Number(sample) || 0, st.salary_structure);
  const input = (path, value, extra = {}) => (
    <TextInput style={s.input} editable={editable} keyboardType="decimal-pad" value={String(value ?? '')} onChangeText={numUp(path)} {...extra} />
  );

  return (
    <View style={s.root}>
      <ScreenHeader title="HR & Payroll Settings" subtitle="Payroll rules, statutory deductions and defaults" navigation={navigation} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Text style={s.warn}>Statutory rates and limits change by government notification. Please confirm them with your CA or payroll consultant before running a real payroll.</Text>

        <Section title="Working days" hint="Decides how many days a month's salary is spread over, and which days are never counted as absent.">
          <Text style={s.label}>Weekly off</Text>
          <View style={s.chips}>
            {DAYS.map((d, i) => {
              const on = st.weekly_off.includes(i);
              return (
                <TouchableOpacity key={d} disabled={!editable} style={[s.chip, on && s.chipOn]} onPress={() => up('weekly_off', on ? st.weekly_off.filter(x => x !== i) : [...st.weekly_off, i].sort())}>
                  <Text style={[s.chipText, on && s.chipTextOn]}>{d}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={s.label}>Working days per month</Text>
          <Chips disabled={!editable} value={st.working_days_mode} onChange={(v) => up('working_days_mode', v)} options={[['calendar', 'Calendar (days − weekly offs)'], ['fixed26', 'Fixed 26 days']]} />
        </Section>

        <Section title="Salary structure" hint="How an employee's monthly gross is split into components on the payslip.">
          <Text style={s.label}>Basic (% of gross)</Text>{input('salary_structure.basic_pct', st.salary_structure.basic_pct)}
          <Text style={s.label}>HRA (% of basic)</Text>{input('salary_structure.hra_pct', st.salary_structure.hra_pct)}
          <Text style={s.label}>Conveyance (₹ / month)</Text>{input('salary_structure.conveyance', st.salary_structure.conveyance)}
          <View style={s.preview}>
            <Text style={s.label}>Preview for a gross of ₹</Text>
            <TextInput style={s.input} keyboardType="decimal-pad" value={sample} onChangeText={setSample} />
            {[['Basic', pv.basic], ['HRA', pv.hra], ['Conveyance', pv.conveyance], ['Special allowance', pv.special]].map(([k, v]) => (
              <View key={k} style={s.pRow}><Text style={s.pK}>{k}</Text><Text style={s.pV}>{inr(v)}</Text></View>
            ))}
          </View>
        </Section>

        <Section title="Statutory deductions">
          <Text style={s.label}>Provident Fund (PF) — 12 % of basic</Text>
          <Chips disabled={!editable} value={st.pf.enabled ? st.pf.mode : 'off'}
            onChange={(v) => (v === 'off' ? up('pf.enabled', false) : (up('pf.enabled', true), up('pf.mode', v)))}
            options={[['capped', 'On · capped ₹15,000'], ['actual', 'On · full basic'], ['off', 'Off']]} />
          <View style={s.switchRow}>
            <View style={s.flex}><Text style={s.label}>ESI</Text><Text style={s.hint}>0.75 % employee + 3.25 % employer, only when gross is ₹21,000 or less.</Text></View>
            <Switch disabled={!editable} value={!!st.esi.enabled} onValueChange={(v) => up('esi.enabled', v)} trackColor={{ true: theme.colors.accent }} />
          </View>
          <Text style={s.label}>Professional tax</Text>
          <Chips disabled={!editable} value={st.pt.mode} onChange={(v) => up('pt.mode', v)} options={PT_MODES} />
          {st.pt.mode === 'custom' ? (
            <>
              <Text style={s.label}>Applies from gross (₹)</Text>{input('pt.custom_threshold', st.pt.custom_threshold)}
              <Text style={s.label}>Amount per month (₹)</Text>{input('pt.custom_amount', st.pt.custom_amount)}
              <Text style={s.label}>February amount (₹, 0 = same)</Text>{input('pt.custom_feb_amount', st.pt.custom_feb_amount)}
            </>
          ) : null}
          <Text style={s.hint}>TDS depends on each employee's declarations, so it is entered per payslip.</Text>
        </Section>

        <Section title="Defaults">
          <Text style={s.label}>Notice period (days)</Text>{input('default_notice_days', st.default_notice_days)}
          <Text style={s.label}>Probation (months)</Text>{input('default_probation_months', st.default_probation_months)}
          <View style={s.switchRow}>
            <View style={s.flex}><Text style={s.label}>Gratuity on exit</Text><Text style={s.hint}>Payable after 5 years of service.</Text></View>
            <Switch disabled={!editable} value={!!st.gratuity_enabled} onValueChange={(v) => up('gratuity_enabled', v)} trackColor={{ true: theme.colors.accent }} />
          </View>
        </Section>

        {editable ? <PrimaryButton title="Save settings" loading={saving} onPress={save} /> : <Text style={s.hint}>You can view these settings but not change them.</Text>}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  loader: { marginTop: 50 },
  err: { color: theme.colors.danger, textAlign: 'center', margin: 24 },
  body: { padding: 14, paddingBottom: 50 },
  warn: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', borderWidth: 1, borderRadius: 8, padding: 10, color: '#92400E', fontSize: 12, marginBottom: 12, lineHeight: 18 },
  section: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 12 },
  sTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 4 },
  hint: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 6, lineHeight: 17 },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginTop: 10, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: theme.colors.textPrimary, backgroundColor: '#fff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, marginRight: 8, marginBottom: 8 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextOn: { color: '#fff' },
  preview: { backgroundColor: '#F8FAFC', borderRadius: 10, padding: 10, marginTop: 12 },
  pRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  pK: { fontSize: 12.5, color: theme.colors.textSecondary },
  pV: { fontSize: 12.5, fontWeight: '700', color: theme.colors.textPrimary },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  flex: { flex: 1 },
});
