// src/screens/modules/ModuleDetailScreen.jsx
// Detail screen: every field of the record, its item lines, and the module's
// workflow actions (approve / reject / cancel / pay / return …), edit and delete.
// The record is re-read from the server when the screen opens and after every
// action, so it always shows the real status.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, ScrollView, StatusBar, StyleSheet, Text, TextInput,
  TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../../components/Icon';
import PrimaryButton from '../../components/PrimaryButton';
import useAuth from '../../hooks/useAuth';
import usePermissions from '../../hooks/usePermissions';
import { call, unwrapObj } from '../../services/moduleService';
import { MODULES, fmtDate, inr } from '../../config/modules';
import { theme } from '../../utils/theme';

const HIDDEN = new Set(['_id', '_rows', '__v', 'company_id', 'created_by', 'updated_at', 'password_hash', 'permissions', 'id', 'history', 'invoice_metadata']);
const MONEY_HINT = /(amount|total|price|rate|salary|pay|outstanding|balance|value|charges|paid|due|cost|deposit)/i;
const DATE_KEY = /(date|_at|until|day)$/i;
const label = (k) => k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

function show(k, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return MONEY_HINT.test(k) && !/(qty|quantity|days|count)/i.test(k) ? inr(v) : String(v);
  if (typeof v === 'string' && DATE_KEY.test(k) && /^\d{4}-\d{2}-\d{2}/.test(v)) return fmtDate(v);
  if (typeof v === 'object') return v.name || v.title || v.label || v.code || '';
  return String(v);
}

export default function ModuleDetailScreen({ route, navigation }) {
  const mod = MODULES[route.params?.moduleId];
  const paramItem = route.params?.item;
  const [doc, setDoc] = useState(paramItem || {});
  const [loading, setLoading] = useState(false);
  const { user } = useAuth();
  const { canPerform } = usePermissions();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState(null);   // { action, text }
  const [settle, setSettle] = useState(null);   // { action, qty:{id:text}, text }

  const item = doc;
  // a screen that returns here with a freshly saved record (e.g. after editing a purchase bill)
  useEffect(() => { if (paramItem) setDoc(paramItem); }, [paramItem]);

  const refresh = useCallback(async () => {
    if (!mod?.detailPath || !paramItem?._id) return;
    setLoading(true);
    try {
      const fresh = unwrapObj(await call('GET', mod.detailPath(user, paramItem)));
      if (fresh && typeof fresh === 'object' && !Array.isArray(fresh)) setDoc(p => ({ ...p, ...(mod.detailMap ? mod.detailMap(fresh) : fresh) }));
    } catch (_) { /* keep the list copy */ } finally { setLoading(false); }
  }, [mod, user, paramItem]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => navigation.addListener('focus', refresh), [navigation, refresh]);

  const simpleRows = useMemo(() => Object.keys(item)
    .filter(k => !HIDDEN.has(k) && (item[k] === null || typeof item[k] !== 'object'
      || (!Array.isArray(item[k]) && Object.keys(item[k]).length <= 6 && !Object.values(item[k]).some(x => x && typeof x === 'object'))))
    .map(k => [label(k), show(k, item[k])]), [item]);

  const lists = useMemo(() => Object.keys(item)
    .filter(k => Array.isArray(item[k]) && item[k].length && typeof item[k][0] === 'object' && !HIDDEN.has(k)), [item]);

  if (!mod) return <View style={s.root}><Text>Unknown module.</Text></View>;

  const ok = (cond) => (typeof cond === 'function' ? cond(item, user) : true);
  const actions = (mod.actions || []).filter(a => ok(a.when) && canPerform(mod.perm, a.perm || 'edit'));
  const canEdit = !!mod.update && ok(mod.update.when) && canPerform(mod.perm, 'edit');
  const canDelete = !!mod.remove && ok(mod.remove.when) && canPerform(mod.perm, 'delete');
  const links = (mod.detailLinks || []).filter(l => ok(l.when));

  const exec = async (a, input, extra) => {
    setBusy(true);
    try {
      const rows = a.each ? a.each(item) : [item];
      for (const row of rows) {
        // eslint-disable-next-line no-await-in-loop
        await call(a.method || 'PATCH', a.path(user, row), a.body ? a.body(row, input, extra) : undefined);
      }
      Alert.alert('Done', `${a.label} completed.`, [{ text: 'OK', onPress: () => (a.stay ? refresh() : navigation.goBack()) }]);
    } catch (e) {
      Alert.alert('Error', e?.message || 'Action failed.');
    } finally {
      setBusy(false);
      setPrompt(null);
      setSettle(null);
    }
  };

  const outstanding = (it) => Math.max(0, (Number(it.qty) || 0) - (Number(it.returned_qty) || 0) - (Number(it.damaged_qty) || 0));

  const onAction = (a) => {
    if (a.settle) { setSettle({ action: a, qty: {}, text: '' }); return; }
    if (a.prompt) { setPrompt({ action: a, text: '' }); return; }
    Alert.alert(a.label, a.confirm || 'Are you sure?', [
      { text: 'No', style: 'cancel' },
      { text: 'Yes', style: a.danger ? 'destructive' : 'default', onPress: () => exec(a) },
    ]);
  };

  const submitPrompt = () => {
    const { action, text } = prompt;
    if (action.prompt.required && !text.trim()) { Alert.alert('Required', `${action.prompt.label} is required.`); return; }
    if (action.prompt.keyboard === 'decimal-pad' && text.trim() && !(Number(text) > 0)) { Alert.alert('Invalid', 'Enter an amount greater than 0.'); return; }
    exec(action, text.trim());
  };

  const submitSettle = () => {
    const { action, qty, text } = settle;
    const lines = (item.items || []).map(it => ({ item_id: it._id, qty: Number(qty[it._id]) || 0, left: outstanding(it), name: it.product_name }))
      .filter(l => l.qty > 0);
    if (!lines.length) { Alert.alert('Required', `Enter a quantity for at least one product to ${action.settle.verb}.`); return; }
    const over = lines.find(l => l.qty > l.left);
    if (over) { Alert.alert('Too much', `${over.name}: only ${over.left} still out.`); return; }
    exec(action, text.trim(), { items: lines.map(l => ({ item_id: l.item_id, qty: l.qty })) });
  };

  const onDelete = () => {
    Alert.alert('Delete', 'This cannot be undone. Delete this record?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await call('DELETE', mod.remove.path(user, item));
            navigation.goBack();
          } catch (e) { Alert.alert('Error', e?.message || 'Delete failed.'); } finally { setBusy(false); }
        },
      },
    ]);
  };

  const b = mod.badgeOf?.(item);

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.primary} />
      <View style={[s.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.back}>
          <Icon name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={s.headMid}>
          <Text style={s.title} numberOfLines={1}>{mod.titleOf(item) || mod.title}</Text>
          {mod.subtitleOf?.(item) ? <Text style={s.sub} numberOfLines={1}>{mod.subtitleOf(item)}</Text> : null}
        </View>
        {loading ? <ActivityIndicator color="#fff" style={s.spin} /> : null}
        {b ? <View style={[s.badge, { backgroundColor: b.color }]}><Text style={s.badgeText}>{b.text}</Text></View> : null}
      </View>

      <ScrollView contentContainerStyle={s.body}>
        <View style={s.card}>
          {simpleRows.map(([k, v]) => (
            <View key={k} style={s.row}>
              <Text style={s.k}>{k}</Text>
              <Text style={s.v}>{v}</Text>
            </View>
          ))}
        </View>

        {lists.map(k => (
          <View key={k} style={s.card}>
            <Text style={s.section}>{label(k)}</Text>
            {item[k].map((row, i) => (
              <View key={i} style={s.subRow}>
                <Text style={s.subIdx}>{i + 1}</Text>
                <View style={s.subBody}>
                  {Object.keys(row).filter(x => !HIDDEN.has(x) && row[x] !== '' && row[x] !== null && typeof row[x] !== 'object').map(x => (
                    <Text key={x} style={s.subLine}><Text style={s.subKey}>{label(x)}: </Text>{show(x, row[x])}</Text>
                  ))}
                </View>
              </View>
            ))}
          </View>
        ))}

        {Array.isArray(item.history) && item.history.length ? (
          <View style={s.card}>
            <Text style={s.section}>History</Text>
            {item.history.map((h, i) => (
              <Text key={i} style={s.subLine}>
                <Text style={s.subKey}>{fmtDate(h.at)} · {h.action || h.status}</Text>
                {h.by_name ? ` — ${h.by_name}` : ''}{h.remarks ? `: ${h.remarks}` : ''}
              </Text>
            ))}
          </View>
        ) : null}

        <View style={s.actions}>
          {links.map(l => (
            <PrimaryButton key={l.label} title={l.label} style={s.actBtn} onPress={() => navigation.navigate(l.screen, l.params(item))} />
          ))}
          {actions.map(a => (
            <PrimaryButton
              key={a.label}
              title={a.label}
              disabled={busy}
              onPress={() => onAction(a)}
              variant={a.danger ? 'outline' : 'primary'}
              style={[s.actBtn, a.danger && s.danger]}
            />
          ))}
          {canEdit ? (
            <PrimaryButton title="Edit" variant="outline" style={s.actBtn} onPress={() => navigation.navigate(mod.editRoute || 'ModuleForm', { moduleId: mod.editModule || mod.id, item })} />
          ) : null}
          {canDelete ? (
            <PrimaryButton title="Delete" variant="outline" disabled={busy} style={[s.actBtn, s.danger]} onPress={onDelete} />
          ) : null}
        </View>
      </ScrollView>

      <Modal visible={!!prompt} transparent animationType="fade" onRequestClose={() => setPrompt(null)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>{prompt?.action.label}</Text>
            <Text style={s.modalLabel}>{prompt?.action.prompt.label}</Text>
            <TextInput
              style={s.modalInput}
              value={prompt?.text}
              onChangeText={t => setPrompt(p => ({ ...p, text: t }))}
              secureTextEntry={!!prompt?.action.prompt.secure}
              keyboardType={prompt?.action.prompt.keyboard || 'default'}
              autoCapitalize="none"
              autoFocus
            />
            <View style={s.modalBtns}>
              <PrimaryButton title="Cancel" variant="outline" style={s.flex1} onPress={() => setPrompt(null)} />
              <PrimaryButton title="Confirm" style={s.flex1} loading={busy} onPress={submitPrompt} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!settle} transparent animationType="slide" onRequestClose={() => setSettle(null)}>
        <View style={s.modalBg}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>{settle?.action.label}</Text>
            <ScrollView style={s.settleList}>
              {(item.items || []).filter(it => outstanding(it) > 0).map(it => (
                <View key={it._id} style={s.settleRow}>
                  <View style={s.flex1}>
                    <Text style={s.settleName}>{it.product_name}</Text>
                    <Text style={s.settleSub}>Still out: {outstanding(it)} {it.qty_unit || it.unit || ''}</Text>
                  </View>
                  <TextInput
                    style={s.qtyInput}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    value={settle?.qty[it._id] || ''}
                    onChangeText={t => setSettle(p => ({ ...p, qty: { ...p.qty, [it._id]: t } }))}
                  />
                </View>
              ))}
            </ScrollView>
            <Text style={s.modalLabel}>Remarks (optional)</Text>
            <TextInput style={s.modalInput} value={settle?.text} onChangeText={t => setSettle(p => ({ ...p, text: t }))} />
            <View style={s.modalBtns}>
              <PrimaryButton title="Cancel" variant="outline" style={s.flex1} onPress={() => setSettle(null)} />
              <PrimaryButton title="Confirm" style={s.flex1} loading={busy} onPress={submitSettle} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: theme.colors.primary, paddingHorizontal: 12, paddingBottom: 14, flexDirection: 'row', alignItems: 'center' },
  back: { padding: 6, marginRight: 4 },
  headMid: { flex: 1 },
  spin: { marginRight: 8 },
  title: { color: '#fff', fontSize: 17, fontWeight: '800' },
  sub: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
  badge: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, marginLeft: 8 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  body: { padding: 14, paddingBottom: 40 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border },
  row: { flexDirection: 'row', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  k: { width: '42%', fontSize: 12, color: theme.colors.textSecondary, fontWeight: '600' },
  v: { flex: 1, fontSize: 13, color: theme.colors.textPrimary },
  section: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 8 },
  subRow: { flexDirection: 'row', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  subIdx: { width: 22, fontWeight: '800', color: theme.colors.accent },
  subBody: { flex: 1 },
  subLine: { fontSize: 12, color: theme.colors.textPrimary, marginBottom: 2 },
  subKey: { color: theme.colors.textSecondary, fontWeight: '600' },
  actions: { marginTop: 6 },
  actBtn: { marginBottom: 10 },
  danger: { borderColor: theme.colors.danger },
  flex1: { flex: 1 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 18, maxHeight: '85%' },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: 10, color: theme.colors.textPrimary },
  modalLabel: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 6 },
  modalInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, padding: 10, fontSize: 14, color: theme.colors.textPrimary, marginBottom: 14 },
  modalBtns: { flexDirection: 'row', gap: 10 },
  settleList: { maxHeight: 280, marginBottom: 10 },
  settleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  settleName: { fontSize: 14, fontWeight: '600', color: theme.colors.textPrimary },
  settleSub: { fontSize: 11, color: theme.colors.textSecondary },
  qtyInput: { width: 80, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, padding: 8, textAlign: 'right', color: theme.colors.textPrimary },
});
