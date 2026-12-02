// src/components/AuthLayout.jsx
// Shared shell for the login / OTP / sign-up screens (logo header + card).
import React from 'react';
import {
  Image, KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Text, View,
} from 'react-native';
import { theme } from '../utils/theme';

const LOGO = require('../assets/logo.png');

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.primary} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brand}>
          <View style={styles.logoBox}>
            <Image source={LOGO} style={styles.logo} resizeMode="contain" />
          </View>
          <Text style={styles.brandName}>EzyEnquiry</Text>
          <Text style={styles.brandSub}>Company Portal</Text>
        </View>
        <View style={styles.card}>
          {title ? <Text style={styles.title}>{title}</Text> : null}
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          {children}
        </View>
        {footer}
        <Text style={styles.copy}>© 2026 EzyEnquiry · Secure Enterprise ERP Platform</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root:   { flex: 1, backgroundColor: theme.colors.primary },
  scroll: { flexGrow: 1, padding: 20, justifyContent: 'center' },
  brand:  { alignItems: 'center', marginBottom: 20 },
  logoBox: {
    width: 68, height: 68, borderRadius: 18, backgroundColor: '#FFF3EC',
    alignItems: 'center', justifyContent: 'center', marginBottom: 10,
  },
  logo:      { width: 46, height: 46 },
  brandName: { fontSize: 26, fontWeight: '900', color: '#FFFFFF' },
  brandSub:  { fontSize: 12, fontWeight: '600', color: '#94A3B8', marginTop: 2 },
  card: {
    backgroundColor: theme.colors.surface, borderRadius: 20, padding: 22,
    elevation: 6, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  title:    { fontSize: 20, fontWeight: '800', color: theme.colors.textPrimary, marginBottom: 4 },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 16 },
  copy:     { textAlign: 'center', fontSize: 11, color: '#64748B', marginTop: 18 },
});
