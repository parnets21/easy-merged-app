// src/screens/modules/ModuleFormScreen.jsx
// Create / edit form driven by the `fields` definition of a module in
// config/modules.js. Supports text / number / date / select / boolean fields,
// searchable lookups (loaded from the same endpoints the web uses), repeating
// item rows (add / remove, with per-row lookups) and live totals.
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, ScrollView,
  StatusBar, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import useAuth from '../../hooks/useAuth';
import { call, unwrapList, unwrapObj } from '../../services/moduleService';
import { MODULES, idOf } from '../../config/modules';
import { theme } from '../../utils/theme';

const todayStr = () => new Date().toISOString().slice(0, 10);
const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LABEL = '__label';

const defaultOf = (f) => {
  if (f.default === 'today') return todayStr();
  if (typeof f.default === 'string' && /^\+\d+d$/.test(f.default)) return plusDays(parseInt(f.default.slice(1), 10));
  return f.default ?? '';
};

// Keys that are not inputs (e.g. product_code, hsn_code copied from the product) ride along with the row.
const extrasOf = (f, r = {}) => {
  const known = new Set(f.item.map(sf => sf.key));
  return Object.fromEntries(Object.entries(r)
    .filter(([k, v]) => !known.has(k) && !k.endsWith(LABEL) && k !== '_id' && v !== null && v !== undefined && v !== '' && typeof v !== 'object')
    .map(([k, v]) => [k, String(v)]));
};

const rowFrom = (f, r = {}) => ({ ...extrasOf(f, r), ...rowCore(f, r) });

const rowCore = (f, r = {}) => Object.fromEntries(f.item.flatMap(sf => {
  const raw = r[sf.key];
  if (sf.type === 'lookup') {
    const id = idOf(raw) || '';
    return [[sf.key, id], [sf.key + LABEL, id ? (r[sf.lookup?.labelKey || 'product_name'] || (raw && raw.name) || 'Selected') : '']];
  }
  if (sf.type === 'boolean') return [[sf.key, raw === undefined ? !!sf.default : !!raw]];
  return [[sf.key, raw === undefined || raw === null ? defaultOf(sf) : String(raw)]];
}));

const initialOf = (f, item) => {
  const raw = item ? item[f.key] : undefined;
  if (f.type === 'items') {
    const rows = Array.isArray(raw) && raw.length ? raw : [{}];
    return rows.map(r => rowFrom(f, r));
  }
  if (f.type === 'lookup') {
    const id = idOf(raw) || '';
    const labelSrc = f.lookup.labelKey ? item?.[f.lookup.labelKey] : null;
    return { id, label: (raw && typeof raw === 'object' ? raw.name : (typeof raw === 'string' && f.lookup.valueKey ? raw : '')) || labelSrc || (id ? 'Selected' : '') };
  }
  if (f.type === 'boolean') return raw === undefined ? !!f.default : !!raw;
  if (raw === undefined || raw === null) return defaultOf(f);
  if (f.type === 'date') return String(raw).slice(0, 10);
  return String(raw);
};

const isBlankRow = (f, r) => f.item.every(sf => {
  if (sf.type === 'boolean') return true;
  const v = String(r[sf.key] ?? '').trim();
  return v === '' || v === String(defaultOf(sf));
});

export default function ModuleFormScreen({ route, navigation }) {
  const mod = MODULES[route.params?.moduleId];
  const editing = route.params?.item || null;
  // Some modules (e.g. purchase bills) edit a different shape than they list.
  const seed = editing && mod?.editSeed ? mod.editSeed(editing) : editing;
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const fields = (mod?.fields || []).filter(f => (editing ? !f.createOnly : !f.editOnly));
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(f => [f.key, initialOf(f, seed)])));
  const [extra, setExtra]   = useState({});
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(null);   // { field, rowIdx?, sub? }

  if (!mod) return <View style={s.root}><Text>Unknown module.</Text></View>;

  const set = (k, v) => { setValues(p => ({ ...p, [k]: v })); setErrors(p => ({ ...p, [k]: undefined })); };
  const visible = (f) => !f.showWhen || f.showWhen(values);

  const validate = () => {
    const e = {};
    fields.filter(visible).forEach(f => {
      const v = values[f.key];
      if (f.type === 'items') {
        const rows = v.filter(r => !isBlankRow(f, r));
        if (f.required && rows.length === 0) e[f.key] = 'Add at least one item';
        rows.forEach((r, i) => f.item.forEach(sf => {
          const val = String(r[sf.key] ?? '').trim();
          if (sf.required && val === '') e[f.key] = `Item ${i + 1}: ${sf.label} is required`;
          if (sf.type === 'number' && val !== '' && (Number.isNaN(Number(val)) || Number(val) < 0)) e[f.key] = `Item ${i + 1}: ${sf.label} must be a valid number`;
          if (sf.min !== undefined && val !== '' && Number(val) < sf.min) e[f.key] = `Item ${i + 1}: ${sf.label} must be at least ${sf.min}`;
          if (sf.max !== undefined && val !== '' && Number(val) > sf.max) e[f.key] = `Item ${i + 1}: ${sf.label} must be at most ${sf.max}`;
        }));
        return;
      }
      if (f.type === 'lookup') { if (f.required && !v.id) e[f.key] = `${f.label} is required`; return; }
      if (f.type === 'boolean') return;
      const val = String(v ?? '').trim();
      if (f.required && val === '') e[f.key] = `${f.label} is required`;
      if (f.type === 'date' && val && !DATE_RE.test(val)) e[f.key] = 'Use format YYYY-MM-DD';
      if (f.type === 'number' && val !== '' && (Number.isNaN(Number(val)) || Number(val) < 0)) e[f.key] = 'Enter a valid number';
      if (f.type === 'email' && val && !/\S+@\S+\.\S+/.test(val)) e[f.key] = 'Enter a valid email';
      if (f.pattern && val && !f.pattern.test(val)) e[f.key] = f.patternMessage || 'Invalid value';
    });
    if (mod.validate) Object.assign(e, mod.validate(values) || {});
    setErrors(e);
    if (Object.keys(e).length) Alert.alert('Please check the form', Object.values(e).filter(Boolean)[0]);
    return Object.keys(e).length === 0;
  };

  const buildPayload = () => {
    const p = {};
    fields.filter(visible).forEach(f => {
      const v = values[f.key];
      if (f.type === 'items') {
        p[f.key] = v.filter(r => !isBlankRow(f, r)).map(r => Object.assign(extrasOf(f, r), Object.fromEntries(f.item.flatMap(sf => {
          const raw = r[sf.key];
          if (sf.type === 'boolean') return [[sf.key, !!raw]];
          if (String(raw ?? '').trim() === '') return [];
          return [[sf.key, sf.type === 'number' ? Number(raw) : String(raw).trim()]];
        }))));
      } else if (f.type === 'lookup') {
        if (v.id) p[f.key] = v.id;
      } else if (f.type === 'boolean') {
        p[f.key] = !!v;
      } else if (f.type === 'number') {
        if (String(v).trim() !== '') p[f.key] = Number(v);
      } else if (String(v ?? '').trim() !== '') {
        p[f.key] = String(v).trim();
      }
    });
    Object.assign(p, extra);
    return mod.transform ? mod.transform(p, values) : p;
  };

  const save = async (mode) => {
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = { ...buildPayload(), ...(mode?.payload || {}) };
      let res;
      if (editing && mod.update.run) res = await mod.update.run(user, editing, payload);   // multi-request save
      else if (editing) res = await call(mod.update.method || 'PUT', mod.update.path(user, editing), payload);
      else res = await call('POST', mod.create.path(user), payload);
      let doc = unwrapObj(res);
      if (mode?.after && doc?._id) {
        try { doc = unwrapObj(await mode.after(doc, user)) || doc; } catch (e) {
          Alert.alert('Saved, but the next step failed', e?.message || 'Please open the record and retry.');
        }
      }
      const target = mod.detailModule || mod.id;
      const goDetail = doc && typeof doc === 'object' && doc._id && (!mod.noDetail || (editing && mod.update.run));
      Alert.alert('Saved', editing ? 'Changes saved.' : 'Created successfully.', [{
        text: 'OK',
        onPress: () => {
          if (!goDetail) { navigation.goBack(); return; }
          const params = { moduleId: target, item: { ...(editing || {}), ...doc } };
          // after a multi-request edit, return to the bill that is already open (with the saved data)
          if (editing && mod.update.run && navigation.popTo) navigation.popTo('ModuleDetail', params);
          else navigation.replace('ModuleDetail', params);
        },
      }]);
    } catch (e) {
      Alert.alert('Error', e?.message || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const renderInput = (f, v, onChange, error, keyPrefix = '') => {
    if (f.type === 'select') {
      return (
        <View style={s.chipRow}>
          {f.options.map(o => (
            <TouchableOpacity key={keyPrefix + o.value} style={[s.chip, v === o.value && s.chipOn]} onPress={() => onChange(o.value)}>
              <Text style={[s.chipText, v === o.value && s.chipTextOn]}>{o.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      );
    }
    if (f.type === 'boolean') return <Switch value={!!v} onValueChange={onChange} trackColor={{ true: theme.colors.accent }} />;
    const numeric = f.type === 'number';
    return (
      <TextInput
        style={[s.input, f.type === 'multiline' && s.multiline, error && s.inputErr]}
        value={String(v ?? '')}
        onChangeText={onChange}
        multiline={f.type === 'multiline'}
        editable={f.readOnly ? false : true}
        keyboardType={numeric ? 'decimal-pad' : f.keyboard || 'default'}
        secureTextEntry={!!f.secure}
        autoCapitalize={f.keyboard === 'email-address' || f.secure ? 'none' : (f.upper ? 'characters' : 'sentences')}
        placeholder={f.type === 'date' ? 'YYYY-MM-DD' : (f.placeholder || '')}
        placeholderTextColor={theme.colors.textDisabled}
      />
    );
  };

  const applyPick = (pk, row) => {
    const f = pk.sub || pk.field;
    const label = f.lookup.label(row);
    const filled = f.lookup.fill
      ? Object.fromEntries(Object.entries(f.lookup.fill).map(([to, from]) => [to, typeof from === 'function' ? from(row) : (row[from] ?? '')]))
      : {};
    if (pk.sub) {
      // item row: set the id + label and copy the filled values into the row's own inputs
      set(pk.field.key, values[pk.field.key].map((r, i) => (i === pk.rowIdx
        ? { ...r, [pk.sub.key]: row._id, [pk.sub.key + LABEL]: label, ...Object.fromEntries(Object.entries(filled).map(([k, v]) => [k, v === '' || v === null || v === undefined ? (r[k] ?? '') : String(v)])) }
        : r)));
    } else {
      const formKeys = new Set(fields.map(x => x.key));
      set(pk.field.key, { id: f.lookup.valueKey ? row[f.lookup.valueKey] : row._id, label });
      setValues(p => ({ ...p, ...Object.fromEntries(Object.entries(filled).filter(([k]) => formKeys.has(k)).map(([k, v]) => [k, String(v ?? '')])) }));
      setExtra(p => ({ ...p, ...Object.fromEntries(Object.entries(filled).filter(([k]) => !formKeys.has(k))) }));
    }
    if (f.lookup.onPick) f.lookup.onPick(row, { values, set, setValues });
    setPicker(null);
  };

  const totals = mod.totals ? mod.totals(values) : null;
  const modes = mod.submitModes && !editing ? mod.submitModes : [{ label: editing ? 'Save Changes' : (mod.saveLabel || 'Save') }];

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.primary} />
      <View style={[s.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back}>
          <Icon name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <Text style={s.title} numberOfLines={1}>{editing ? `Edit ${mod.formTitle || mod.title}` : (mod.createLabel || `New ${mod.formTitle || mod.title}`)}</Text>
      </View>

      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {mod.formNote ? <Text style={s.note}>{mod.formNote}</Text> : null}
        {fields.filter(visible).map(f => (
          <View key={f.key} style={s.field}>
            {f.type === 'section' ? <Text style={s.section}>{f.label}</Text> : (
              <Text style={s.label}>{f.label}{f.required ? ' *' : ''}</Text>
            )}

            {f.type === 'lookup' ? (
              <TouchableOpacity style={[s.input, s.select, errors[f.key] && s.inputErr]} onPress={() => setPicker({ field: f })}>
                <Text style={values[f.key].id ? s.selectText : s.selectPh} numberOfLines={1}>
                  {values[f.key].label || `Select ${f.label}`}
                </Text>
                {values[f.key].id && !f.required ? (
                  <TouchableOpacity onPress={() => set(f.key, { id: '', label: '' })}><Icon name="close-circle" size={18} color={theme.colors.textDisabled} /></TouchableOpacity>
                ) : <Icon name="chevron-down" size={18} color={theme.colors.textDisabled} />}
              </TouchableOpacity>
            ) : f.type === 'items' ? (
              <View>
                {values[f.key].map((row, idx) => (
                  <View key={idx} style={s.itemCard}>
                    <View style={s.itemHead}>
                      <Text style={s.itemNo}>Item {idx + 1}</Text>
                      {values[f.key].length > 1 && !(editing && f.fixedRowsOnEdit) ? (
                        <TouchableOpacity onPress={() => set(f.key, values[f.key].filter((_, i) => i !== idx))}>
                          <Icon name="delete-outline" size={20} color={theme.colors.danger} />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    {f.item.map(sf => (
                      <View key={sf.key} style={s.subField}>
                        <Text style={s.subLabel}>{sf.label}{sf.required ? ' *' : ''}</Text>
                        {sf.type === 'lookup' ? (
                          <TouchableOpacity style={[s.input, s.select]} onPress={() => setPicker({ field: f, rowIdx: idx, sub: sf })}>
                            <Text style={row[sf.key] ? s.selectText : s.selectPh} numberOfLines={1}>
                              {row[sf.key + LABEL] || `Select ${sf.label}`}
                            </Text>
                            <Icon name="chevron-down" size={18} color={theme.colors.textDisabled} />
                          </TouchableOpacity>
                        ) : renderInput(sf, row[sf.key], (nv) => set(f.key, values[f.key].map((r, i) => (i === idx ? { ...r, [sf.key]: nv } : r))), null, `${idx}-`)}
                      </View>
                    ))}
                    {f.rowTotal ? <Text style={s.rowTotal}>{f.rowTotal(row)}</Text> : null}
                  </View>
                ))}
                {editing && f.fixedRowsOnEdit ? null : (
                  <TouchableOpacity
                    style={s.addItem}
                    onPress={() => set(f.key, [...values[f.key], rowFrom(f, {})])}
                  >
                    <Icon name="plus" size={16} color={theme.colors.accent} />
                    <Text style={s.addItemText}>Add item</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : f.type === 'section' ? null : (
              renderInput(f, values[f.key], (nv) => set(f.key, nv), errors[f.key])
            )}

            {errors[f.key] ? <Text style={s.err}>{errors[f.key]}</Text> : null}
          </View>
        ))}

        {totals ? (
          <View style={s.totals}>
            {totals.map(([k, v], i) => (
              <View key={k} style={[s.totalRow, i === totals.length - 1 && s.totalLast]}>
                <Text style={[s.totalK, i === totals.length - 1 && s.totalBold]}>{k}</Text>
                <Text style={[s.totalV, i === totals.length - 1 && s.totalBold]}>{v}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {modes.map((m, i) => (
          <PrimaryButton
            key={m.label}
            title={m.label}
            loading={saving}
            variant={i === 0 || modes.length === 1 ? 'primary' : 'outline'}
            style={s.saveBtn}
            onPress={() => save(m)}
          />
        ))}
      </ScrollView>

      <LookupModal picker={picker} onClose={() => setPicker(null)} onPick={applyPick} user={user} />
    </KeyboardAvoidingView>
  );
}

function LookupModal({ picker, onClose, onPick, user }) {
  const [rows, setRows]       = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ]             = useState('');
  const [err, setErr]         = useState('');
  const f = picker ? (picker.sub || picker.field) : null;

  useEffect(() => {
    if (!f) return undefined;
    let alive = true;
    setLoading(true); setErr(''); setQ('');
    const path = typeof f.lookup.path === 'function' ? f.lookup.path(user) : f.lookup.path;
    call('GET', path, null, { limit: 300, ...(f.lookup.params || {}) })
      .then(res => { if (alive) setRows((f.lookup.filter ? unwrapList(res).filter(f.lookup.filter) : unwrapList(res))); })
      .catch(e => { if (alive) setErr(e?.message || 'Could not load options.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [f, user]);

  const needle = q.trim().toLowerCase();
  const shown = rows.filter(r => !needle || String(f?.lookup.label(r) || '').toLowerCase().includes(needle));

  return (
    <Modal visible={!!picker} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.modalBg}>
        <View style={s.modalCard}>
          <Text style={s.modalTitle}>{f?.label}</Text>
          <TextInput style={s.input} placeholder="Search…" placeholderTextColor={theme.colors.textDisabled} value={q} onChangeText={setQ} />
          {loading ? <ActivityIndicator style={s.loader} color={theme.colors.accent} /> : err ? <Text style={s.err}>{err}</Text> : (
            <FlatList
              data={shown}
              keyExtractor={(r, i) => String(r._id || i)}
              style={s.optList}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Text style={s.empty}>Nothing found.</Text>}
              renderItem={({ item }) => (
                <TouchableOpacity style={s.optRow} onPress={() => onPick(picker, item)}>
                  <Text style={s.optText}>{f.lookup.label(item)}</Text>
                  {f.lookup.sub ? <Text style={s.optSub}>{f.lookup.sub(item)}</Text> : null}
                </TouchableOpacity>
              )}
            />
          )}
          <PrimaryButton title="Close" variant="outline" onPress={onClose} style={s.closeBtn} />
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: theme.colors.primary, paddingHorizontal: 12, paddingBottom: 14, flexDirection: 'row', alignItems: 'center' },
  back: { padding: 6, marginRight: 4 },
  title: { flex: 1, color: '#fff', fontSize: 18, fontWeight: '800' },
  body: { padding: 16, paddingBottom: 60 },
  note: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 12, lineHeight: 18 },
  field: { marginBottom: 14 },
  section: { fontSize: 13, fontWeight: '800', color: theme.colors.accent, textTransform: 'uppercase', marginTop: 6 },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginBottom: 5 },
  subField: { marginBottom: 8 },
  subLabel: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: theme.colors.textPrimary, backgroundColor: '#fff' },
  multiline: { height: 90, textAlignVertical: 'top' },
  inputErr: { borderColor: theme.colors.danger },
  err: { fontSize: 12, color: theme.colors.danger, marginTop: 4 },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  selectText: { flex: 1, fontSize: 14, color: theme.colors.textPrimary },
  selectPh: { flex: 1, fontSize: 14, color: theme.colors.textDisabled },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, marginRight: 8, marginBottom: 8 },
  chipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextOn: { color: '#fff' },
  itemCard: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 10 },
  itemHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  itemNo: { fontWeight: '800', color: theme.colors.accent },
  rowTotal: { fontSize: 12, fontWeight: '700', color: theme.colors.textPrimary, textAlign: 'right', marginTop: 4 },
  addItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: theme.colors.accent },
  addItemText: { color: theme.colors.accent, fontWeight: '700', marginLeft: 4 },
  totals: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 14 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  totalLast: { borderTopWidth: 1, borderTopColor: theme.colors.border, marginTop: 6, paddingTop: 8 },
  totalK: { fontSize: 13, color: theme.colors.textSecondary },
  totalV: { fontSize: 13, color: theme.colors.textPrimary },
  totalBold: { fontSize: 15, fontWeight: '800', color: theme.colors.textPrimary },
  saveBtn: { marginBottom: 10 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '80%' },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: 10, color: theme.colors.textPrimary },
  loader: { margin: 20 },
  optList: { marginTop: 8 },
  closeBtn: { marginTop: 10 },
  optRow: { paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  optText: { fontSize: 14, color: theme.colors.textPrimary },
  optSub: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginVertical: 20 },
});
