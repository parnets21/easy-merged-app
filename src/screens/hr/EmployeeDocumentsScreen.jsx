// src/screens/hr/EmployeeDocumentsScreen.jsx
//
// Employee Document Vault — same templates and fill rules as the web page:
//   pick an employee → the 16 master documents are auto-filled from the
//   employee record → fill the extra fields (kept per employee on the device) →
//   generate a PDF to save / share / print.
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Modal, ScrollView, StyleSheet, Text, TextInput,
  TouchableOpacity, View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import AccessDenied from '../../components/AccessDenied';
import usePermissions from '../../hooks/usePermissions';
import { call, unwrapList } from '../../services/moduleService';
import { DOCUMENTS, EXTRA_GROUPS, defaultExtras, buildDocData, docFileName } from '../../config/employeeDocuments';
import { buildDocHtml } from '../../config/employeeDocRender';
import { htmlToPdfAndShare } from '../../utils/pdfShare';
import { theme } from '../../utils/theme';

const STORE_KEY = '@ezy_edv_extras_v1';
const empKey = (e) => String(e?._id || e?.id || '');

export default function EmployeeDocumentsScreen({ route, navigation }) {
  const { can } = usePermissions();
  const presetEmp = route.params?.employeeId || '';
  const presetDoc = route.params?.docCode || '';

  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [empId, setEmpId] = useState(presetEmp);
  const [picker, setPicker] = useState(false);
  const [q, setQ] = useState('');
  const [store, setStore] = useState({});
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState({});

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORE_KEY);
        if (alive && raw) setStore(JSON.parse(raw) || {});
      } catch (_) { /* start empty */ }
      try {
        const res = await call('GET', '/employees', null, { limit: 500 });
        if (alive) setList(unwrapList(res));
      } catch (e) { if (alive) setError(e?.message || 'Could not load employees.'); } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, []);

  const emp = useMemo(() => list.find(e => empKey(e) === empId) || null, [list, empId]);
  const overrides = useMemo(() => (emp ? store[empKey(emp)] || {} : {}), [store, emp]);
  const defaults = useMemo(() => (emp ? defaultExtras(emp) : {}), [emp]);
  const data = useMemo(() => (emp ? buildDocData(emp, overrides) : null), [emp, overrides]);

  const persist = async (next) => {
    setStore(next);
    try { await AsyncStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch (_) { /* keep in memory */ }
  };
  const setOverride = (key, value) => persist({ ...store, [empKey(emp)]: { ...(store[empKey(emp)] || {}), [key]: value } });
  const resetOverrides = () => {
    const next = { ...store }; delete next[empKey(emp)]; persist(next);
  };

  const generate = async (doc) => {
    if (!data) return;
    setBusy(doc.no);
    try {
      const file = docFileName(doc, data);
      const html = buildDocHtml(doc, data, { title: file.replace(/\.pdf$/i, '') });
      await htmlToPdfAndShare(html, file.replace(/\.pdf$/i, ''), { title: `${doc.title} — ${data.EMPLOYEE_NAME}` });
    } catch (e) { Alert.alert('Could not create the PDF', e?.message || 'Please try again.'); } finally { setBusy(''); }
  };

  const rows = list.filter(e => {
    const n = q.trim().toLowerCase();
    return !n || `${e.name} ${e.emp_code || ''} ${e.designation || ''}`.toLowerCase().includes(n);
  }).slice(0, 300);

  if (!can('employee_master')) return <AccessDenied navigation={navigation} />;

  return (
    <View style={s.root}>
      <ScreenHeader title="Employee Document Vault" subtitle="16 master HR documents, auto-filled" navigation={navigation} />
      {loading ? <ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} /> : error ? <Text style={s.err}>{error}</Text> : (
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          <Text style={s.label}>Employee</Text>
          <TouchableOpacity style={[s.input, s.select]} onPress={() => { setQ(''); setPicker(true); }}>
            <Text style={emp ? s.selText : s.selPh} numberOfLines={1}>{emp ? `${emp.name}${emp.emp_code ? ` (${emp.emp_code})` : ''}` : 'Select employee'}</Text>
            <Icon name="chevron-down" size={18} color={theme.colors.textDisabled} />
          </TouchableOpacity>

          {!emp ? <Text style={s.hint}>Pick an employee to fill the documents from their record.</Text> : (
            <>
              <Text style={s.section}>Documents</Text>
              {DOCUMENTS.map(doc => (
                <View key={doc.no} style={[s.docRow, presetDoc === doc.code && s.docHot]}>
                  <View style={s.docMain}>
                    <Text style={s.docNo}>{doc.no}</Text>
                    <Text style={s.docTitle}>{doc.title}</Text>
                  </View>
                  <PrimaryButton title={busy === doc.no ? 'Creating…' : 'PDF'} loading={busy === doc.no} style={s.pdfBtn} onPress={() => generate(doc)} />
                </View>
              ))}

              <Text style={s.section}>Additional document fields</Text>
              <Text style={s.hint}>These are not on the employee record. They are saved on this device for this employee; empty fields print as a blank line to fill by hand.</Text>
              {EXTRA_GROUPS.map(g => (
                <View key={g.title} style={s.group}>
                  <TouchableOpacity style={s.groupHead} onPress={() => setOpen(o => ({ ...o, [g.title]: !o[g.title] }))}>
                    <Text style={s.groupTitle}>{g.title}</Text>
                    <Icon name={open[g.title] ? 'chevron-up' : 'chevron-down'} size={18} color={theme.colors.textDisabled} />
                  </TouchableOpacity>
                  {open[g.title] ? g.fields.map(([key, label]) => (
                    <View key={key} style={s.fieldWrap}>
                      <Text style={s.fieldLabel}>{label}</Text>
                      <TextInput
                        style={s.input}
                        value={String(overrides[key] ?? defaults[key] ?? '')}
                        onChangeText={(t) => setOverride(key, t)}
                        placeholderTextColor={theme.colors.textDisabled}
                      />
                    </View>
                  )) : null}
                </View>
              ))}
              <PrimaryButton title="Reset fields to defaults" variant="outline" onPress={resetOverrides} style={s.reset} />
            </>
          )}
        </ScrollView>
      )}

      <Modal visible={picker} transparent animationType="slide" onRequestClose={() => setPicker(false)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Select employee</Text>
            <TextInput style={s.input} placeholder="Search by name, code or designation…" placeholderTextColor={theme.colors.textDisabled} value={q} onChangeText={setQ} />
            <FlatList
              style={s.pickList}
              data={rows}
              keyboardShouldPersistTaps="handled"
              keyExtractor={(e) => empKey(e)}
              ListEmptyComponent={<Text style={s.hint}>No employees found.</Text>}
              renderItem={({ item }) => (
                <TouchableOpacity style={s.opt} onPress={() => { setEmpId(empKey(item)); setPicker(false); }}>
                  <Text style={s.optText}>{item.name}{item.emp_code ? ` (${item.emp_code})` : ''}</Text>
                  <Text style={s.optSub}>{[item.designation, item.department].filter(Boolean).join(' · ')}</Text>
                </TouchableOpacity>
              )}
            />
            <PrimaryButton title="Close" variant="outline" onPress={() => setPicker(false)} style={s.reset} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  loader: { marginTop: 50 },
  err: { color: theme.colors.danger, textAlign: 'center', margin: 24 },
  body: { padding: 14, paddingBottom: 50 },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginBottom: 5 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: theme.colors.textPrimary, backgroundColor: '#fff' },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selText: { flex: 1, fontSize: 14, color: theme.colors.textPrimary },
  selPh: { flex: 1, fontSize: 14, color: theme.colors.textDisabled },
  hint: { fontSize: 12, color: theme.colors.textSecondary, marginVertical: 8, lineHeight: 18 },
  section: { fontSize: 13, fontWeight: '800', color: theme.colors.accent, marginTop: 16, marginBottom: 6, textTransform: 'uppercase' },
  docRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 10, marginBottom: 8 },
  docHot: { borderColor: theme.colors.accent },
  docMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  docNo: { width: 30, fontWeight: '800', color: theme.colors.accent },
  docTitle: { flex: 1, fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary },
  pdfBtn: { paddingVertical: 8, paddingHorizontal: 16 },
  group: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 8 },
  groupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 },
  groupTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary },
  fieldWrap: { paddingHorizontal: 12, paddingBottom: 10 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary, marginBottom: 4 },
  reset: { marginTop: 10 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '80%' },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: 10, color: theme.colors.textPrimary },
  pickList: { marginTop: 8 },
  opt: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  optText: { fontSize: 14, color: theme.colors.textPrimary },
  optSub: { fontSize: 11, color: theme.colors.textSecondary },
});
