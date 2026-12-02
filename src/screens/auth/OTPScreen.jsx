// src/screens/auth/OTPScreen.jsx
//
// Company login — step 2 (same flow as the web app): verify the OTP, receive
// { token, user } and sign in. RootNavigator switches to the app on its own
// once the AuthContext has a token.
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AuthLayout from '../../components/AuthLayout';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import useAuth from '../../hooks/useAuth';
import { authService } from '../../services/authService';
import { theme } from '../../utils/theme';

const RESEND_SECONDS = 30;

export default function OTPScreen({ route, navigation }) {
  const { mobile, demoOtp: initialDemoOtp, companyName } = route.params ?? {};
  const { login } = useAuth();

  const [otp,       setOtp]       = useState('');
  const [demoOtp,   setDemoOtp]   = useState(initialDemoOtp || '');
  const [error,     setError]     = useState('');
  const [loading,   setLoading]   = useState(false);
  const [countdown, setCountdown] = useState(RESEND_SECONDS);
  const timerRef = useRef(null);

  const startCountdown = () => {
    setCountdown(RESEND_SECONDS);
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) { clearInterval(timerRef.current); return 0; }
        return prev - 1;
      });
    }, 1000);
  };

  useEffect(() => {
    startCountdown();
    return () => clearInterval(timerRef.current);
  }, []);

  const handleResend = async () => {
    if (countdown > 0) return;
    setError('');
    try {
      const res  = await authService.sendLoginOtp(mobile);
      const data = res?.data || res;
      setDemoOtp(data?.demo_otp || '');
      setOtp('');
      startCountdown();
    } catch (e) {
      setError(e?.message || 'Could not resend OTP.');
    }
  };

  const handleVerify = async () => {
    const code = String(otp).trim();
    if (!code) { setError('Please enter the OTP.'); return; }
    setError('');
    setLoading(true);
    try {
      const res  = await authService.verifyLoginOtp(mobile, code);
      const data = res?.data || res;
      if (!data?.token) throw new Error('Login failed. No token received.');
      await login(data.token, data.user);
      // No navigation call — RootNavigator renders the app once the token is set.
    } catch (e) {
      setError(e?.message || 'OTP verification failed. Please try again.');
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Enter OTP"
      subtitle={`${companyName ? `Signing in to ${companyName}. ` : ''}Sent to mobile ending ${String(mobile || '').slice(-4)}`}
    >
      {demoOtp ? (
        <View style={styles.demoBox}>
          <Text style={styles.demoText}>
            Demo OTP (testing): <Text style={styles.demoCode}>{demoOtp}</Text>
          </Text>
        </View>
      ) : null}
      <FormField
        label="One-Time Password"
        value={otp}
        onChangeText={v => { setOtp(v.replace(/\D/g, '').slice(0, 8)); setError(''); }}
        keyboardType="number-pad"
        maxLength={8}
        placeholder="Enter the OTP"
        error={error}
      />
      <PrimaryButton title="Verify & Login" onPress={handleVerify} loading={loading} />
      <View style={styles.row}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={styles.link}>‹ Change number</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleResend} disabled={countdown > 0}>
          <Text style={[styles.link, countdown > 0 && styles.linkDisabled]}>
            {countdown > 0 ? `Resend OTP in ${countdown}s` : 'Resend OTP'}
          </Text>
        </TouchableOpacity>
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  demoBox: {
    backgroundColor: '#FFF7F3', borderColor: '#FED7B8', borderWidth: 1,
    borderRadius: 10, padding: 12, marginBottom: 14,
  },
  demoText: { fontSize: 13, color: '#9A3412' },
  demoCode: { fontSize: 17, fontWeight: '800', letterSpacing: 2, color: theme.colors.accent },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  link: { color: theme.colors.accent, fontSize: 13, fontWeight: '600' },
  linkDisabled: { color: theme.colors.textDisabled },
});
