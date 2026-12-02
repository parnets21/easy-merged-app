/**
 * EzyEnquiry — company mobile app.
 *
 * Mobile number + OTP login (same flow as the web app's Company Login), then
 * the full ERP/CRM app for the signed-in company.
 */
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ErrorBoundary from './src/components/ErrorBoundary';
import { AuthProvider } from './src/context/AuthContext';
import AppShell from './src/navigation/AppShell';

export default function App() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}
