// src/screens/auth/LoginScreen.jsx
//
// Company login — step 1 (same flow as the web app's /company-login):
//   enter the registered 10-digit mobile number → backend validates the
//   company is Approved + active → returns an OTP (shown on screen as the
//   "demo OTP" because SMS is not integrated yet) → OTP screen.
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AuthLayout from '../../components/AuthLayout';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import { authService } from '../../services/authService';
import { validateMobile } from '../../utils/validators';
import { theme } from '../../utils/theme';

export default function LoginScreen({ navigation }) {
  const [mobile,  setMobile]  = useState('');
  const [error,   setError]   = useState('');
  const [loading, setLoading] = useState(false);

  const handleSendOtp = async () => {
    const { valid, error: err } = validateMobile(mobile.trim());
    if (!valid) { setError(err); return; }
    setError('');
    setLoading(true);
    try {
      const res  = await authService.sendLoginOtp(mobile.trim());
      const data = res?.data || res;
      navigation.navigate('OTP', {
        mobile:      mobile.trim(),
        demoOtp:     data?.demo_otp || '',
        companyName: data?.company_name || '',
      });
    } catch (e) {
      setError(e?.message || 'Could not send OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Company Login"
      subtitle="Enter your registered mobile number to continue"
      footer={
        <View style={styles.links}>
          <Text style={styles.linkText}>New company? </Text>
          <TouchableOpacity onPress={() => navigation.navigate('Registration')}>
            <Text style={styles.link}>Create an account</Text>
          </TouchableOpacity>
        </View>
      }
    >
      <FormField
        label="Mobile Number"
        value={mobile}
        onChangeText={v => { setMobile(v.replace(/\D/g, '').slice(0, 10)); setError(''); }}
        keyboardType="number-pad"
        maxLength={10}
        placeholder="10-digit registered mobile"
        error={error}
      />
      <PrimaryButton title="Send OTP" onPress={handleSendOtp} loading={loading} />
      <View style={styles.legal}>
        <TouchableOpacity onPress={() => navigation.navigate('TermsOfService')}>
          <Text style={styles.legalLink}>Terms of Service</Text>
        </TouchableOpacity>
        <Text style={styles.legalDot}>  ·  </Text>
        <TouchableOpacity onPress={() => navigation.navigate('PrivacyPolicy')}>
          <Text style={styles.legalLink}>Privacy Policy</Text>
        </TouchableOpacity>
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  links:     { flexDirection: 'row', justifyContent: 'center', marginTop: 18 },
  linkText:  { color: '#CBD5E1', fontSize: 13 },
  link:      { color: theme.colors.accent, fontSize: 13, fontWeight: '700' },
  legal:     { flexDirection: 'row', justifyContent: 'center', marginTop: 16 },
  legalLink: { color: theme.colors.textSecondary, fontSize: 12, textDecorationLine: 'underline' },
  legalDot:  { color: theme.colors.textDisabled, fontSize: 12 },
});
