// src/screens/auth/RegistrationScreen.jsx
//
// Self-service company sign-up — same flow as the web app's public company
// registration:
//   1 company details → 2 documents → 3 choose plan →
//   4 dummy QR payment (paid plans only) → 5 mobile OTP → 6 done
// No admin approval is needed; the account is active after the OTP step.
// The QR payment is a TEST simulation (recorded as 'Test Paid (Simulated)').
import React, { useEffect, useState } from 'react';
import {
  Alert, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View,
} from 'react-native';
import { pick, types, isErrorWithCode, errorCodes } from '@react-native-documents/picker';
import AuthLayout from '../../components/AuthLayout';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import { authService } from '../../services/authService';
import { theme } from '../../utils/theme';

// Shown only if GET /auth/plans cannot be reached (same fallback as the web).
const FALLBACK_PLANS = [
  { key: 'Free',     name: 'Free',     price: 0,    facilities: ['Basic Dashboard', 'Company Profile', 'Limited Products & Customers', 'Enquiries & Follow-ups', 'Basic Reports', '1 user'] },
  { key: 'Silver',   name: 'Silver',   price: 1499, facilities: ['Standard Dashboard', 'Quotations & Sales', 'Basic Inventory', 'Standard Reports', 'Up to 3 users'] },
  { key: 'Gold',     name: 'Gold',     price: 2999, facilities: ['Advanced Dashboard', 'Purchase, Orders & Employees', 'Advanced Inventory', 'Advanced Reports', 'Excel / PDF Export', 'Up to 10 users'] },
  { key: 'Platinum', name: 'Platinum', price: 5999, facilities: ['Every CRM module', 'Multi-Branch', 'Advanced Roles & Permissions', 'Integrations', 'Priority Support', 'Unlimited users'] },
];

const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh',
  'Lakshadweep', 'Puducherry',
];

const DOCS = [
  { key: 'gst',     name: 'GST Certificate',       required: false, hint: 'PDF or image, max 5 MB' },
  { key: 'pan',     name: 'PAN Card',              required: true,  hint: 'Clear scan, PDF or JPG' },
  { key: 'address', name: 'Address Proof',         required: true,  hint: 'Electricity bill / Rent agreement / Aadhaar' },
  { key: 'biz',     name: 'Business Registration', required: false, hint: 'Certificate of Incorporation / Trade Licence' },
];

const MAX_FILE = 5 * 1024 * 1024;
const lettersOnly = (v) => v.replace(/[^A-Za-z\s.&'-]/g, '');
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

const BLANK = {
  name: '', plan: 'Free', owner: '', mobile: '', email: '', password: '', confirmPassword: '',
  city: '', state: '', pin: '', gst: '', pan: '', address: '',
};

export default function RegistrationScreen({ navigation }) {
  const [step, setStep]         = useState(1);
  const [form, setForm]         = useState({ ...BLANK });
  const [docs, setDocs]         = useState({ gst: null, pan: null, address: null, biz: null });
  const [errors, setErrors]     = useState({});
  const [plans, setPlans]       = useState(FALLBACK_PLANS);
  const [registration, setReg]  = useState(null);   // { companyId, requires_payment }
  const [paymentDone, setPaid]  = useState(false);
  const [otp, setOtp]           = useState('');
  const [demoOtp, setDemoOtp]   = useState('');
  const [busy, setBusy]         = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [statePicker, setStatePicker] = useState(false);

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }));

  useEffect(() => {
    authService.plans()
      .then(res => {
        const list = (res?.data || res)?.plans;
        if (Array.isArray(list) && list.length) setPlans(list);
      })
      .catch(() => { /* keep the fallback list */ });
  }, []);

  const selectedPlan = plans.find(p => p.key === form.plan) || plans[0];
  const isPaid = Number(selectedPlan?.price) > 0;

  const validateStep1 = () => {
    const e = {};
    if (!form.name.trim())  e.name = 'Company name required';
    if (!form.owner.trim()) e.owner = 'Owner name required';
    if (!/^\d{10}$/.test(form.mobile)) e.mobile = 'Valid 10-digit mobile required';
    if (!/\S+@\S+\.\S+/.test(form.email)) e.email = 'Valid email required';
    if (form.password.length < 8) e.password = 'Password must be at least 8 characters';
    if (form.confirmPassword !== form.password) e.confirmPassword = 'Passwords do not match';
    if (!form.pan.trim()) e.pan = 'PAN required';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const validateStep2 = () => {
    const e = {};
    if (!docs.pan) e.pan = 'PAN card upload required';
    if (!docs.address) e.address = 'Address proof upload required';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const pickDoc = async (key) => {
    try {
      const results = await pick({ allowMultiSelection: false, type: [types.pdf, types.images], mode: 'import' });
      const f = results?.[0];
      if (!f) return;
      if ((f.size || 0) > MAX_FILE) {
        setErrors(p => ({ ...p, [key]: 'Each document must be 5 MB or smaller.' }));
        return;
      }
      setDocs(p => ({ ...p, [key]: { uri: f.uri, name: f.name || `${key}.pdf`, type: f.type || 'application/pdf', size: f.size || 0 } }));
      setErrors(p => ({ ...p, [key]: undefined }));
    } catch (err) {
      if (isErrorWithCode(err) && (err.code === errorCodes.OPERATION_CANCELED || err.code === errorCodes.IN_PROGRESS)) return;
      Alert.alert('Error', err?.message || 'Could not open the file picker.');
    }
  };

  const sendOtp = async (companyId = registration?.companyId) => {
    setSubmitError('');
    setOtp('');
    setBusy(true);
    try {
      const res = await authService.registrationSendOtp(companyId);
      setDemoOtp((res?.data || res)?.demo_otp || '');
      setStep(5);
    } catch (e) {
      setSubmitError(e?.message || 'Could not send the OTP. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // Step 3 → creates the (inactive) registration, then payment (paid) or OTP (Free).
  const submit = async () => {
    setBusy(true);
    setSubmitError('');
    try {
      const res = await authService.registerCompany({
        name: form.name.trim(),
        owner_name: form.owner.trim(),
        subscription_plan: form.plan,
        mobile: form.mobile,
        email: form.email.trim(),
        password: form.password,
        gst_number: form.gst.trim(),
        pan_number: form.pan.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        state: form.state,
        pin_code: form.pin,
      }, docs);
      const data = res?.data || res;
      setReg(data);
      setPaid(false);
      if (data?.requires_payment) setStep(4);
      else { setBusy(false); await sendOtp(data.companyId); }
    } catch (e) {
      setSubmitError(e?.message || 'Failed to register the company. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const activate = async () => {
    if (!/^\d{4,8}$/.test(otp.trim())) { setSubmitError('Enter the OTP sent to your mobile.'); return; }
    setBusy(true);
    setSubmitError('');
    try {
      await authService.registrationComplete(registration.companyId, otp.trim(), paymentDone);
      setStep(6);
    } catch (e) {
      setSubmitError(e?.message || 'OTP verification failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const stepLabel = {
    1: 'Company Details', 2: 'Documents', 3: 'Choose Plan', 4: 'Payment', 5: 'Verify OTP', 6: 'Done',
  }[step];

  return (
    <AuthLayout
      title="Create a Company"
      subtitle={`Step ${step > 4 && !isPaid ? step - 1 : step} · ${stepLabel}`}
      footer={step < 6 ? (
        <TouchableOpacity style={styles.backLogin} onPress={() => navigation.navigate('Login')}>
          <Text style={styles.backLoginText}>‹ Back to Login</Text>
        </TouchableOpacity>
      ) : null}
    >
      {/* ── 1 · Company details ─────────────────────────────────────── */}
      {step === 1 && (
        <>
          <FormField label="Company Name *" value={form.name} onChangeText={v => set('name', lettersOnly(v))} placeholder="e.g. Tiles World Pvt Ltd" error={errors.name} />
          <FormField label="Owner / Contact Name *" value={form.owner} onChangeText={v => set('owner', lettersOnly(v))} placeholder="Full name" error={errors.owner} />
          <FormField label="Mobile Number *" value={form.mobile} onChangeText={v => set('mobile', v.replace(/\D/g, '').slice(0, 10))} keyboardType="number-pad" maxLength={10} placeholder="10-digit mobile" error={errors.mobile} />
          <FormField label="Email Address *" value={form.email} onChangeText={v => set('email', v)} keyboardType="email-address" autoCapitalize="none" placeholder="email@company.com" error={errors.email} />
          <FormField label="Password *" value={form.password} onChangeText={v => set('password', v)} secureTextEntry autoCapitalize="none" placeholder="At least 8 characters" error={errors.password} />
          <FormField label="Confirm Password *" value={form.confirmPassword} onChangeText={v => set('confirmPassword', v)} secureTextEntry autoCapitalize="none" placeholder="Re-enter password" error={errors.confirmPassword} />
          <FormField label="City" value={form.city} onChangeText={v => set('city', lettersOnly(v))} placeholder="City" />
          <Text style={styles.label}>State</Text>
          <TouchableOpacity style={styles.select} onPress={() => setStatePicker(true)}>
            <Text style={form.state ? styles.selectText : styles.selectPlaceholder}>{form.state || 'Select State'}</Text>
          </TouchableOpacity>
          <FormField label="PIN Code" value={form.pin} onChangeText={v => set('pin', v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="6-digit PIN" />
          <FormField label="Address" value={form.address} onChangeText={v => set('address', v)} placeholder="Street, area" />
          <FormField label="GST Number" value={form.gst} onChangeText={v => set('gst', v.toUpperCase())} autoCapitalize="characters" placeholder="15-character GST (optional)" />
          <FormField label="PAN Number *" value={form.pan} onChangeText={v => set('pan', v.toUpperCase())} autoCapitalize="characters" placeholder="10-character PAN" error={errors.pan} />
          <PrimaryButton title="Next: Upload Documents →" onPress={() => { if (validateStep1()) setStep(2); }} />
        </>
      )}

      {/* ── 2 · Documents ───────────────────────────────────────────── */}
      {step === 2 && (
        <>
          {DOCS.map(doc => (
            <View key={doc.key} style={styles.docRow}>
              <Text style={styles.label}>{doc.name}{doc.required ? ' *' : ''}</Text>
              <TouchableOpacity
                style={[styles.docBox, docs[doc.key] && styles.docBoxOn, errors[doc.key] && styles.docBoxErr]}
                onPress={() => pickDoc(doc.key)}
              >
                <Text style={docs[doc.key] ? styles.docOn : styles.docOff} numberOfLines={1}>
                  {docs[doc.key] ? `✓ ${docs[doc.key].name}` : 'Tap to upload'}
                </Text>
                <Text style={styles.hint}>{docs[doc.key] ? 'Tap to replace' : doc.hint}</Text>
              </TouchableOpacity>
              {errors[doc.key] ? <Text style={styles.err}>{errors[doc.key]}</Text> : null}
            </View>
          ))}
          <View style={styles.btnRow}>
            <PrimaryButton title="← Back" variant="outline" style={styles.half} onPress={() => setStep(1)} />
            <PrimaryButton title="Next →" style={styles.half} onPress={() => { if (validateStep2()) setStep(3); }} />
          </View>
        </>
      )}

      {/* ── 3 · Plan ────────────────────────────────────────────────── */}
      {step === 3 && (
        <>
          <Text style={styles.note}>
            Choose a plan. Free needs no payment. Your menu and features will match the plan you pick, and you can upgrade later.
          </Text>
          {plans.map(p => {
            const active = form.plan === p.key;
            const price = Number(p.price) || 0;
            return (
              <TouchableOpacity key={p.key} style={[styles.plan, active && styles.planOn]} onPress={() => set('plan', p.key)} activeOpacity={0.8}>
                <View style={styles.planHead}>
                  <Text style={styles.planName}>{p.name}{active ? '  ✓' : ''}</Text>
                  <Text style={styles.planPrice}>
                    {price === 0 ? 'Free' : inr(price)}
                    {price > 0 ? <Text style={styles.planPer}> / {!p.duration_days || p.duration_days === 30 ? 'month' : `${p.duration_days} days`}</Text> : null}
                  </Text>
                </View>
                {(p.facilities || []).map(f => (
                  <Text key={f} style={styles.facility}>• {f}</Text>
                ))}
              </TouchableOpacity>
            );
          })}
          {submitError ? <Text style={styles.err}>{submitError}</Text> : null}
          <View style={styles.btnRow}>
            <PrimaryButton title="← Back" variant="outline" style={styles.half} disabled={busy} onPress={() => setStep(2)} />
            <PrimaryButton title={isPaid ? 'Payment →' : 'Continue →'} style={styles.half} loading={busy} onPress={submit} />
          </View>
        </>
      )}

      {/* ── 4 · Dummy QR payment (paid plans only) ──────────────────── */}
      {step === 4 && (
        <>
          <View style={styles.testBox}>
            <Text style={styles.testText}>
              <Text style={styles.bold}>Test mode.</Text> This QR code is a dummy for testing. No money is charged and the payment is recorded as a simulated test payment.
            </Text>
          </View>
          <Text style={styles.payPlan}>{selectedPlan?.name} plan · {inr(selectedPlan?.price)}</Text>
          <DummyQr />
          <Text style={styles.hintCenter}>Dummy payment QR · for testing only</Text>
          {submitError ? <Text style={styles.err}>{submitError}</Text> : null}
          <View style={styles.btnRow}>
            <PrimaryButton title="Cancel" variant="outline" style={styles.half} disabled={busy} onPress={() => navigation.navigate('Login')} />
            <PrimaryButton title="Payment Done →" style={styles.half} loading={busy} onPress={() => { setPaid(true); sendOtp(); }} />
          </View>
        </>
      )}

      {/* ── 5 · OTP ─────────────────────────────────────────────────── */}
      {step === 5 && (
        <>
          <Text style={styles.note}>Enter the OTP sent to <Text style={styles.bold}>{form.mobile}</Text> to activate your account.</Text>
          {demoOtp ? (
            <View style={styles.demoBox}>
              <Text style={styles.demoText}>Demo OTP (SMS is not connected yet): <Text style={styles.demoCode}>{demoOtp}</Text></Text>
            </View>
          ) : null}
          <FormField label="OTP *" value={otp} onChangeText={v => setOtp(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" maxLength={8} placeholder="Enter OTP" />
          {submitError ? <Text style={styles.err}>{submitError}</Text> : null}
          <View style={styles.btnRow}>
            <PrimaryButton title="Resend OTP" variant="outline" style={styles.half} disabled={busy} onPress={() => sendOtp()} />
            <PrimaryButton title="Verify & Activate" style={styles.half} loading={busy} onPress={activate} />
          </View>
        </>
      )}

      {/* ── 6 · Done ────────────────────────────────────────────────── */}
      {step === 6 && (
        <>
          <Text style={styles.doneTitle}>Your account is active!</Text>
          <Text style={styles.note}>
            Your <Text style={styles.bold}>{selectedPlan?.name}</Text> plan is active. Log in with your mobile number <Text style={styles.bold}>{form.mobile}</Text> and the OTP. You will see the modules included in your plan.
          </Text>
          <PrimaryButton title="Go to Login" onPress={() => navigation.navigate('Login')} />
        </>
      )}

      {/* State picker */}
      <Modal visible={statePicker} transparent animationType="slide" onRequestClose={() => setStatePicker(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Select State</Text>
            <ScrollView>
              {INDIAN_STATES.map(s => (
                <TouchableOpacity key={s} style={styles.stateRow} onPress={() => { set('state', s); setStatePicker(false); }}>
                  <Text style={[styles.stateText, form.state === s && styles.stateOn]}>{s}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <PrimaryButton title="Close" variant="outline" onPress={() => setStatePicker(false)} />
          </View>
        </View>
      </Modal>
    </AuthLayout>
  );
}

// Not a scannable code: a decorative placeholder so testers can see the payment step.
function DummyQr({ size = 176 }) {
  const n = 25;
  const cell = size / (n + 2);
  const cells = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const inFinder = (x, y) => (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!inFinder(x, y) && rnd() > 0.52) {
        cells.push(<View key={`${x}-${y}`} style={{ position: 'absolute', left: (x + 1) * cell, top: (y + 1) * cell, width: cell, height: cell, backgroundColor: '#111827' }} />);
      }
    }
  }
  const finder = (x, y) => (
    <View key={`f${x}${y}`} style={{ position: 'absolute', left: (x + 1) * cell, top: (y + 1) * cell, width: 7 * cell, height: 7 * cell, backgroundColor: '#111827' }}>
      <View style={{ position: 'absolute', left: cell, top: cell, width: 5 * cell, height: 5 * cell, backgroundColor: '#fff' }} />
      <View style={{ position: 'absolute', left: 2 * cell, top: 2 * cell, width: 3 * cell, height: 3 * cell, backgroundColor: '#111827' }} />
    </View>
  );
  return (
    <View style={{ width: size, height: size, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, alignSelf: 'center', marginVertical: 14 }}>
      {cells}
      {finder(0, 0)}{finder(n - 7, 0)}{finder(0, n - 7)}
    </View>
  );
}

const styles = StyleSheet.create({
  label:  { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginBottom: 5 },
  bold:   { fontWeight: '800' },
  note:   { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 14, lineHeight: 19 },
  err:    { fontSize: 12, color: theme.colors.danger, marginBottom: 10 },
  hint:   { fontSize: 11, color: theme.colors.textDisabled, marginTop: 2 },
  hintCenter: { fontSize: 12, color: theme.colors.textSecondary, textAlign: 'center', marginBottom: 14 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  half:   { flex: 1 },
  select: {
    borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12,
    paddingVertical: 12, backgroundColor: theme.colors.surface, marginBottom: 14,
  },
  selectText: { fontSize: 14, color: theme.colors.textPrimary },
  selectPlaceholder: { fontSize: 14, color: theme.colors.textDisabled },
  docRow: { marginBottom: 12 },
  docBox: { borderWidth: 2, borderStyle: 'dashed', borderColor: theme.colors.border, borderRadius: 10, padding: 14, backgroundColor: theme.colors.surfaceTint },
  docBoxOn: { borderColor: theme.colors.success, backgroundColor: '#ECFDF5' },
  docBoxErr: { borderColor: theme.colors.danger },
  docOn:  { fontSize: 13, fontWeight: '700', color: '#047857' },
  docOff: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary },
  plan: { borderWidth: 2, borderColor: theme.colors.border, borderRadius: 12, padding: 14, marginBottom: 12, backgroundColor: '#fff' },
  planOn: { borderColor: theme.colors.accent, backgroundColor: '#FFF7F2' },
  planHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  planName: { fontSize: 16, fontWeight: '800', color: theme.colors.textPrimary },
  planPrice: { fontSize: 17, fontWeight: '800', color: theme.colors.accent },
  planPer: { fontSize: 11, fontWeight: '500', color: theme.colors.textSecondary },
  facility: { fontSize: 12, color: theme.colors.textPrimary, marginBottom: 3 },
  testBox: { backgroundColor: '#EFF6FF', borderRadius: 10, padding: 12, marginBottom: 12 },
  testText: { fontSize: 12, color: '#1E3A8A', lineHeight: 18 },
  payPlan: { fontSize: 14, fontWeight: '700', textAlign: 'center', color: theme.colors.textPrimary },
  demoBox: { backgroundColor: '#FFF7F3', borderColor: '#FED7B8', borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 14 },
  demoText: { fontSize: 13, color: '#9A3412' },
  demoCode: { fontSize: 17, fontWeight: '800', letterSpacing: 2, color: theme.colors.accent },
  doneTitle: { fontSize: 18, fontWeight: '800', textAlign: 'center', color: theme.colors.textPrimary, marginBottom: 10 },
  backLogin: { alignSelf: 'center', marginTop: 16 },
  backLoginText: { color: '#CBD5E1', fontSize: 13, fontWeight: '600' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, maxHeight: '75%' },
  modalTitle: { fontSize: 16, fontWeight: '800', marginBottom: 8, color: theme.colors.textPrimary },
  stateRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  stateText: { fontSize: 14, color: theme.colors.textPrimary },
  stateOn: { color: theme.colors.accent, fontWeight: '800' },
});
