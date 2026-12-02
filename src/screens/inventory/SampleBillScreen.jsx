// src/screens/inventory/SampleBillScreen.jsx
// Print Bill for Sample Management.
//   Issued sample   -> GET /inventory/samples/:id/bill   (backend "Sample Bill" document)
//   Supplier sample -> GET /inventory/samples/:id        (+ GET /profile for the letterhead)
// Shows a preview and shares / prints an A4 PDF. Read-only: no sample record is created.
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import PrimaryButton from '../../components/PrimaryButton';
import ScreenHeader from '../../components/ScreenHeader';
import { fmtDate, inr } from '../../config/moduleKit';
import { sampleService } from '../../services/sampleService';
import { htmlToPdfAndShare } from '../../utils/pdfShare';
import { A4_PAGE, buildSampleBillHtml, buildSupplierSampleHtml } from '../../utils/sampleBillHtml';
import { theme } from '../../utils/theme';

export default function SampleBillScreen({ route, navigation }) {
  const sampleId = route.params?.sampleId;
  const [state, setState] = useState({ loading: true, error: '', kind: '', doc: null, sample: null, company: null });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState(s => ({ ...s, loading: true, error: '' }));
    try {
      const sample = await sampleService.get(sampleId);
      if (sample?.direction === 'Inward') {
        const company = await sampleService.company().catch(() => ({}));
        setState({ loading: false, error: '', kind: 'supplier', doc: null, sample, company });
      } else {
        const res = await sampleService.bill(sampleId);
        if (!res?.document) throw new Error('The bill could not be generated.');
        setState({ loading: false, error: '', kind: 'issued', doc: res.document, sample, company: null });
      }
    } catch (e) {
      setState(s => ({ ...s, loading: false, error: e?.message || 'Could not load the sample bill.' }));
    }
  }, [sampleId]);

  useEffect(() => { load(); }, [load]);

  const { loading, error, kind, doc, sample, company } = state;
  const billNo = kind === 'issued' ? doc?.header?.invoice_no : sample?.sample_no;

  const share = async () => {
    setBusy(true);
    try {
      const html = kind === 'issued' ? buildSampleBillHtml(doc) : buildSupplierSampleHtml(sample, company || {});
      const prefix = kind === 'issued' ? 'Sample-Bill' : 'Supplier-Sample';
      await htmlToPdfAndShare(html, `${prefix}-${billNo || sampleId}`, { ...A4_PAGE, title: `${prefix} ${billNo || ''}` });
    } catch (e) {
      Alert.alert('Could not create the PDF', e?.message || 'Please try again.');
    } finally { setBusy(false); }
  };

  const title = kind === 'supplier' ? 'Supplier Sample Receipt' : 'Sample Bill';

  return (
    <View style={s.root}>
      <ScreenHeader title={title} subtitle={billNo} navigation={navigation} />
      {loading ? <ActivityIndicator style={s.loader} size="large" color={theme.colors.accent} /> : error ? (
        <View style={s.center}>
          <Text style={s.err}>{error}</Text>
          <PrimaryButton title="Retry" onPress={load} style={s.retry} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.body}>
          {kind === 'issued' ? (
            <>
              <View style={s.card}>
                <Text style={s.company}>{doc.seller?.name}</Text>
                {doc.seller?.address ? <Text style={s.sub}>{doc.seller.address}</Text> : null}
                {doc.seller?.gstin ? <Text style={s.sub}>GSTIN {doc.seller.gstin}</Text> : null}
              </View>
              <View style={s.card}>
                <Row k="Bill No." v={doc.header?.invoice_no} />
                <Row k="Date" v={fmtDate(doc.header?.date)} />
                <Row k="Issued to" v={doc.buyer?.name} />
                {doc.buyer?.gstin ? <Row k="GSTIN" v={doc.buyer.gstin} /> : null}
              </View>
              <View style={s.card}>
                <Text style={s.section}>Items</Text>
                {(doc.items || []).map(it => (
                  <View key={it.sl} style={s.item}>
                    <Text style={s.itemName}>{it.sl}. {it.description}</Text>
                    <Text style={s.sub}>
                      {it.qty_text} × {inr(it.rate)}{it.hsn ? ` · HSN ${it.hsn}` : ''} · <Text style={s.bold}>{inr(it.amount)}</Text>
                    </Text>
                  </View>
                ))}
                {(doc.tax_lines || []).map(t => <Row key={t.label} k={t.label} v={inr(t.amount)} />)}
                <Row k="Total" v={inr(doc.total)} bold />
                {doc.total_words ? <Text style={s.words}>{doc.total_words}</Text> : null}
              </View>
            </>
          ) : (
            <>
              <View style={s.card}>
                <Text style={s.company}>{company?.name || 'Company'}</Text>
                {company?.address ? <Text style={s.sub}>{[company.address, company.city, company.state, company.pin_code].filter(Boolean).join(', ')}</Text> : null}
                {company?.gst_number ? <Text style={s.sub}>GSTIN {company.gst_number}</Text> : null}
              </View>
              <View style={s.card}>
                <Row k="Sample No." v={sample.sample_no} />
                <Row k="Received on" v={fmtDate(sample.received_date || sample.created_at)} />
                <Row k="Supplier" v={sample.supplier_name} />
                <Row k="Status" v={sample.status} />
              </View>
              <View style={s.card}>
                <Text style={s.section}>Products</Text>
                {(sample.items || []).map((it, i) => (
                  <View key={it._id || i} style={s.item}>
                    <Text style={s.itemName}>{i + 1}. {it.product_name}</Text>
                    <Text style={s.sub}>{it.qty} {it.unit || ''}{Number(it.cost) ? ` × ${inr(it.cost)} = ${inr(Number(it.qty) * Number(it.cost))}` : ''}</Text>
                  </View>
                ))}
                <Row k="Total cost" v={inr(sample.totals?.cost)} bold />
              </View>
            </>
          )}
          <Text style={s.hint}>The PDF is laid out for A4. Use the share sheet to save, print or send it.</Text>
          <PrimaryButton title="Print / Share Bill (PDF)" loading={busy} onPress={share} style={s.btn} />
        </ScrollView>
      )}
    </View>
  );
}

function Row({ k, v, bold }) {
  if (v === undefined || v === null || v === '') return null;
  return (
    <View style={s.row}>
      <Text style={[s.k, bold && s.bold]}>{k}</Text>
      <Text style={[s.v, bold && s.bold]}>{String(v)}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  loader: { marginTop: 50 },
  center: { alignItems: 'center', margin: 24 },
  err: { color: theme.colors.danger, textAlign: 'center', fontSize: 13 },
  retry: { marginTop: 10, paddingHorizontal: 24 },
  body: { padding: 14, paddingBottom: 50 },
  card: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 12 },
  company: { fontSize: 16, fontWeight: '800', color: theme.colors.textPrimary },
  section: { fontSize: 14, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 8 },
  sub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  item: { paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  itemName: { fontSize: 13, fontWeight: '700', color: theme.colors.textPrimary },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  k: { flex: 1, fontSize: 12.5, color: theme.colors.textSecondary },
  v: { fontSize: 12.5, color: theme.colors.textPrimary, fontWeight: '600', textAlign: 'right', flexShrink: 1 },
  bold: { fontWeight: '800', color: theme.colors.textPrimary },
  words: { fontSize: 12, fontWeight: '700', color: theme.colors.textPrimary, marginTop: 8 },
  hint: { fontSize: 12, color: theme.colors.textSecondary, textAlign: 'center', marginBottom: 6 },
  btn: { marginTop: 8 },
});
