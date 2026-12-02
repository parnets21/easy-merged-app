// src/components/PaymentOtpModal.jsx
// OTP verification of a recorded invoice payment (web: Payment Management > Invoice Collections).
//   1. "Send OTP"  -> POST /invoices/:id/payment/:phId/send-otp
//   2. enter the 6-digit code the collecting staff reads out -> POST .../verify { otp }
// The payment is only treated as verified after the backend confirms it.
import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import PrimaryButton from './PrimaryButton';
import { invoiceService, otpErrorMessage } from '../services/invoiceService';
import { inr } from '../config/moduleKit';
import { theme } from '../utils/theme';

export const OTP_LENGTH = 6;

/**
 * @param {{ visible: boolean, entry: object|null, onClose: () => void, onVerified: (r: object) => void, onChanged?: () => void }} props
 * entry: { invoice_id, payment_id, amount, invoice_no, received_by_name, verification_status }
 */
export default function PaymentOtpModal({ visible, entry, onClose, onVerified, onChanged }) {
  const [step, setStep] = useState('send');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible && entry) {
      setStep(entry.verification_status === 'OTP Sent' ? 'enter' : 'send');
      setOtp(''); setError(''); setInfo(''); setBusy(false);
    }
  }, [visible, entry]);

  if (!entry) return null;

  const sendOtp = async (isResend) => {
    setBusy(true); setError(''); setInfo('');
    try {
      const res = await invoiceService.sendVerificationOtp(entry.invoice_id, entry.payment_id);
      setStep('enter'); setOtp('');
      setInfo(res?.mobile
        ? `OTP sent to ${res?.staff || entry.received_by_name || 'staff'}.`
        : `OTP generated for ${res?.staff || entry.received_by_name || 'staff'}. Ask them to read it from their app.`);
      if (isResend) setInfo(i => `New OTP issued. ${i}`);
      onChanged?.();
    } catch (e) { setError(otpErrorMessage(e)); } finally { setBusy(false); }
  };

  const verify = async () => {
    if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(otp)) { setError(`Enter all ${OTP_LENGTH} digits of the OTP.`); return; }
    setBusy(true); setError('');
    try {
      const res = await invoiceService.verifyPayment(entry.invoice_id, entry.payment_id, otp);
      onVerified?.(res || {});
    } catch (e) {
      const msg = otpErrorMessage(e);
      setError(msg);
      if (/already verified/i.test(msg)) onChanged?.();
    } finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.bg}>
        <View style={s.card}>
          <Text style={s.title}>Verify payment</Text>
          <Text style={s.sub}>
            {entry.invoice_no ? `${entry.invoice_no} · ` : ''}{inr(entry.amount)}
            {entry.received_by_name ? ` · collected by ${entry.received_by_name}` : ''}
          </Text>

          {step === 'send' ? (
            <>
              <Text style={s.hint}>An OTP will be generated for the collecting staff member. Enter it here to confirm the money was received.</Text>
              {error ? <Text style={s.err}>{error}</Text> : null}
              <View style={s.row}>
                <PrimaryButton title="Close" variant="outline" style={s.flex} onPress={onClose} />
                <PrimaryButton title="Send OTP" style={s.flex} loading={busy} onPress={() => sendOtp(false)} />
              </View>
            </>
          ) : (
            <>
              {info ? <Text style={s.info}>{info}</Text> : null}
              <Text style={s.label}>Enter OTP</Text>
              <TextInput
                style={s.input}
                value={otp}
                onChangeText={(t) => { setOtp(t.replace(/\D/g, '').slice(0, OTP_LENGTH)); setError(''); }}
                keyboardType="number-pad"
                maxLength={OTP_LENGTH}
                placeholder="••••••"
                placeholderTextColor={theme.colors.textDisabled}
                autoFocus
                accessibilityLabel="OTP"
              />
              {error ? <Text style={s.err}>{error}</Text> : null}
              <TouchableOpacity onPress={() => sendOtp(true)} disabled={busy} style={s.resend}>
                <Text style={s.resendText}>Resend OTP</Text>
              </TouchableOpacity>
              <View style={s.row}>
                <PrimaryButton title="Close" variant="outline" style={s.flex} onPress={onClose} />
                <PrimaryButton title="Verify" style={s.flex} loading={busy} disabled={otp.length !== OTP_LENGTH} onPress={verify} />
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
  card: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18 },
  title: { fontSize: 17, fontWeight: '800', color: theme.colors.textPrimary },
  sub: { fontSize: 12.5, color: theme.colors.textSecondary, marginTop: 3, marginBottom: 8 },
  hint: { fontSize: 13, color: theme.colors.textSecondary, marginVertical: 8 },
  info: { fontSize: 12.5, color: theme.colors.success, marginVertical: 6 },
  label: { fontSize: 13, fontWeight: '600', color: theme.colors.textPrimary, marginTop: 6, marginBottom: 5 },
  input: {
    borderWidth: 1.5, borderColor: theme.colors.border, borderRadius: 10, paddingVertical: 10,
    fontSize: 24, fontWeight: '800', letterSpacing: 10, textAlign: 'center', color: theme.colors.textPrimary,
  },
  err: { color: theme.colors.danger, fontSize: 12.5, fontWeight: '600', marginTop: 8 },
  resend: { alignSelf: 'flex-end', paddingVertical: 8 },
  resendText: { color: theme.colors.accent, fontWeight: '700', fontSize: 13 },
  row: { flexDirection: 'row', gap: 10, marginTop: 12 },
  flex: { flex: 1 },
});
