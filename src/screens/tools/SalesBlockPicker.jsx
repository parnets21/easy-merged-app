// src/screens/tools/SalesBlockPicker.jsx
//
// "Add Block" of the Sales Sheet (web: CustomerDetailsModal step 2 + BlockSlabsModal).
// Lists the blocks recorded on saved Purchase Sheets that still have unsold slabs; the user picks
// slabs, types the length / width sold and one rate for the block. Slabs that are already sold
// (stoneSoldService) or already on this sheet are not offered, so a slab can't be sold twice.
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Modal, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import PrimaryButton from '../../components/PrimaryButton';
import { inr } from '../../config/moduleKit';
import { stoneService } from '../../services/stoneService';
import { AREA_SYMBOL, rowArea, round } from '../../utils/stoneCalc';
import { theme } from '../../utils/theme';

const numOnly = (v) => String(v).replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
export const blockNoOf = (s) => s.blockNo || (s.rows || []).find(r => r.blockNo)?.blockNo || '';
const label = (s) => (blockNoOf(s) ? `Block ${blockNoOf(s)}` : (s.name || 'Block'));

/** Build the sales rows for the chosen slabs (same fields as the web sales row). */
export function buildSalesRows(block, indices, dims, rate) {
  return [...indices].sort((a, b) => a - b).map(i => {
    const r = block.rows[i];
    const d = dims[i] || {};
    return {
      slabNo: String(i + 1), length: d.length ?? '', width: d.width ?? '', salesRate: rate || '',
      blockNo: blockNoOf(block), thickness: block.thickness || r.thickness || '', remarks: '',
      purchaseLength: r.length, purchaseWidth: r.width, srcSheetId: block.id, srcRow: i, srcName: block.name || '',
    };
  });
}

export default function SalesBlockPicker({ visible, material, existingRows = [], inputUnit, outputUnit, onClose, onAdd }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [blocks, setBlocks] = useState([]);       // purchase sheets
  const [sold, setSold] = useState({});           // { sheetId: Set }
  const [q, setQ] = useState('');
  const [allMaterials, setAllMaterials] = useState(false);
  const [open, setOpen] = useState(null);         // block being picked from
  const [sel, setSel] = useState(new Set());
  const [dims, setDims] = useState({});
  const [rate, setRate] = useState('');

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true); setOpen(null); setQ(''); setLoadError('');
    (async () => {
      let all = []; let soldMap = {};
      try { ({ sheets: all, sold: soldMap } = await stoneService.listWithSold()); } catch (e) { if (alive) setLoadError(e?.message || 'Could not load the purchased blocks.'); }
      if (!alive) return;
      setBlocks(all.filter(s => s.sheetType === 'purchase' && (s.rows || []).length > 0));
      setSold(soldMap); setLoading(false);
    })();
    return () => { alive = false; };
  }, [visible]);

  const onSheet = useMemo(() => new Set(existingRows.filter(r => r.srcSheetId != null).map(r => `${r.srcSheetId}#${r.srcRow}`)), [existingRows]);
  const availableIdx = (s) => s.rows.map((_, i) => i).filter(i => !(sold[s.id]?.has(i)) && !onSheet.has(`${s.id}#${i}`));

  const sameMaterial = blocks.filter(s => s.product === material);
  const pool = allMaterials || sameMaterial.length === 0 ? blocks : sameMaterial;
  const needle = q.trim().toLowerCase();
  const shown = pool.filter(s => availableIdx(s).length > 0).filter(s => !needle
    || blockNoOf(s).toLowerCase().includes(needle) || (s.name || '').toLowerCase().includes(needle) || (s.party || '').toLowerCase().includes(needle));

  const start = (s) => { setOpen(s); setSel(new Set()); setDims({}); setRate(''); };
  const toggle = (i) => setSel(p => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const setDim = (i, f, v) => {
    setDims(d => ({ ...d, [i]: { ...(d[i] || {}), [f]: numOnly(v) } }));
    if (v !== '') setSel(p => (p.has(i) ? p : new Set(p).add(i)));
  };
  const sym = AREA_SYMBOL[outputUnit] || '';
  const areaOf = (i) => round(rowArea(dims[i]?.length, dims[i]?.width, inputUnit, outputUnit), 2);
  const rateN = parseFloat(rate) || 0;
  const selected = open ? availableIdx(open).filter(i => sel.has(i)) : [];
  const totalArea = round(selected.reduce((a, i) => a + areaOf(i), 0), 2);
  const totalAmt = round(selected.reduce((a, i) => a + round(areaOf(i) * rateN, 2), 0), 2);

  const done = () => {
    if (!selected.length) return;
    onAdd(buildSalesRows(open, selected, dims, rate));
    setOpen(null);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => (open ? setOpen(null) : onClose())}>
      <View style={s.bg}>
        <View style={s.card}>
          {loading ? <ActivityIndicator color={theme.colors.accent} style={s.pad} /> : !open ? (
            <>
              <Text style={s.title}>Add slabs from a purchased block</Text>
              <TextInput style={s.input} value={q} onChangeText={setQ} placeholder="Search by block number, stone or supplier" placeholderTextColor={theme.colors.textDisabled} />
              {sameMaterial.length > 0 && sameMaterial.length < blocks.length ? (
                <View style={s.switchRow}><Text style={s.small}>Show all materials</Text><Switch value={allMaterials} onValueChange={setAllMaterials} trackColor={{ true: theme.colors.accent }} /></View>
              ) : null}
              <ScrollView style={s.list}>
                {shown.length === 0 ? (
                  <Text style={s.empty}>{loadError || (blocks.length === 0 ? 'No purchase sheets yet. Add a Purchase Sheet first.' : 'No block with available slabs matches.')}</Text>
                ) : shown.map(b => (
                  <TouchableOpacity key={b.id} style={s.block} onPress={() => start(b)} activeOpacity={0.8}>
                    <Text style={s.blockName}>{label(b)}</Text>
                    <Text style={s.small}>{[b.product && b.product[0].toUpperCase() + b.product.slice(1), b.name, b.party].filter(Boolean).join(' · ')}</Text>
                    <Text style={s.avail}>{availableIdx(b).length} slab(s) available</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <PrimaryButton title="Close" variant="outline" onPress={onClose} />
            </>
          ) : (
            <>
              <Text style={s.title}>{label(open)}</Text>
              <Text style={s.small}>{[open.name, open.party].filter(Boolean).join(' · ')}</Text>
              <Text style={s.lbl}>Rate per {sym} (applies to all slabs)</Text>
              <TextInput style={s.input} keyboardType="decimal-pad" value={rate} onChangeText={(t) => setRate(numOnly(t))} placeholder="0" placeholderTextColor={theme.colors.textDisabled} />
              <ScrollView style={s.list} keyboardShouldPersistTaps="handled">
                {availableIdx(open).map(i => {
                  const on = sel.has(i);
                  return (
                    <View key={i} style={[s.slab, on && s.slabOn]}>
                      <TouchableOpacity onPress={() => toggle(i)} style={s.slabHead}>
                        <Text style={[s.check, on && s.checkOn]}>{on ? '☑' : '☐'}</Text>
                        <Text style={s.slabName}>Slab {i + 1}</Text>
                        <Text style={s.small}>{areaOf(i) > 0 ? `${areaOf(i)} ${sym}${rateN > 0 ? ` · ${inr(round(areaOf(i) * rateN, 2))}` : ''}` : 'enter length & width'}</Text>
                      </TouchableOpacity>
                      <View style={s.dimRow}>
                        {['length', 'width'].map(f => (
                          <TextInput key={f} style={[s.input, s.dim]} keyboardType="decimal-pad" placeholder={f === 'length' ? 'Length' : 'Width'}
                            placeholderTextColor={theme.colors.textDisabled} value={dims[i]?.[f] ?? ''} onChangeText={(t) => setDim(i, f, t)} />
                        ))}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
              <Text style={s.summary}>{selected.length} slab(s) · {totalArea} {sym}{rateN > 0 ? ` · ${inr(totalAmt)}` : ''}</Text>
              <View style={s.btnRow}>
                <PrimaryButton title="Back" variant="outline" style={s.flex} onPress={() => setOpen(null)} />
                <PrimaryButton title={`Add ${selected.length} slab(s)`} style={s.flex} disabled={!selected.length} onPress={done} />
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  card: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, maxHeight: '90%' },
  pad: { padding: 30 },
  title: { fontSize: 16, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 6 },
  small: { fontSize: 12, color: theme.colors.textSecondary },
  lbl: { fontSize: 12.5, fontWeight: '600', color: theme.colors.textPrimary, marginTop: 8, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: theme.colors.textPrimary, backgroundColor: '#fff' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 6 },
  list: { marginVertical: 8 },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
  block: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, padding: 12, marginBottom: 8 },
  blockName: { fontSize: 14.5, fontWeight: '800', color: theme.colors.textPrimary },
  avail: { fontSize: 12, fontWeight: '700', color: theme.colors.success, marginTop: 4 },
  slab: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, padding: 10, marginBottom: 8 },
  slabOn: { borderColor: theme.colors.accent, backgroundColor: '#FFF8F3' },
  slabHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  check: { fontSize: 18, color: theme.colors.textDisabled },
  checkOn: { color: theme.colors.accent },
  slabName: { fontSize: 13.5, fontWeight: '800', color: theme.colors.textPrimary, flex: 1 },
  dimRow: { flexDirection: 'row', gap: 8 },
  dim: { flex: 1 },
  summary: { fontSize: 12.5, fontWeight: '700', color: theme.colors.textPrimary, textAlign: 'right', marginBottom: 6 },
  btnRow: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
