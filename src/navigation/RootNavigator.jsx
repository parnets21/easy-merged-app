// src/navigation/RootNavigator.jsx
//
// Picks the navigator from the auth state:
//   isLoading → spinner (session restore in progress)
//   token     → AppStack  (full app)
//   no token  → AuthStack (Splash → Login → OTP, or company Registration)
//
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import useAuth from '../hooks/useAuth';
import { theme } from '../utils/theme';
import AuthStack from './AuthStack';
import AppStack  from './AppStack';

export default function RootNavigator() {
  const { token, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color={theme.colors.accent} />
      </View>
    );
  }

  return token ? <AppStack /> : <AuthStack />;
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: theme.colors.splashBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
