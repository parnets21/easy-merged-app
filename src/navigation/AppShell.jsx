/**
 * AppShell — NavigationContainer + RootNavigator + foreground push handling.
 */
import React, { useEffect } from 'react';
import { Alert, StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import {
  getMessaging,
  onMessage,
  requestPermission,
} from '@react-native-firebase/messaging';
import RootNavigator from './RootNavigator';
import { theme } from '../utils/theme';

const NAV_THEME = {
  dark: false,
  colors: {
    primary:      theme.colors.primary,
    background:   theme.colors.splashBg,
    card:         theme.colors.surface,
    text:         theme.colors.textPrimary,
    border:       theme.colors.border,
    notification: theme.colors.danger,
  },
  fonts: {
    regular: { fontFamily: 'System', fontWeight: '400' },
    medium:  { fontFamily: 'System', fontWeight: '500' },
    bold:    { fontFamily: 'System', fontWeight: '700' },
    heavy:   { fontFamily: 'System', fontWeight: '900' },
  },
};

export default function AppShell() {
  useEffect(() => {
    const msgInstance = getMessaging();
    requestPermission(msgInstance).catch(err =>
      console.warn('[FCM] requestPermission error:', err.message));

    // Foreground push → simple in-app alert.
    const unsubForeground = onMessage(msgInstance, async remoteMessage => {
      const title = remoteMessage?.notification?.title || 'EzyEnquiry';
      const body  = remoteMessage?.notification?.body  || '';
      if (title || body) Alert.alert(title, body);
    });
    return () => unsubForeground();
  }, []);

  return (
    <NavigationContainer theme={NAV_THEME}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.splashBg} translucent={false} />
      <RootNavigator />
    </NavigationContainer>
  );
}
