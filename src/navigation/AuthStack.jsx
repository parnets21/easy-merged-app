// src/navigation/AuthStack.jsx
//
// Auth flow:  Splash → Login (mobile) → OTP → app
//             Login → Registration (company sign-up, web-parity flow)
//             Login → TermsOfService / PrivacyPolicy
//
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import SplashScreen          from '../screens/auth/SplashScreen';
import LoginScreen           from '../screens/auth/LoginScreen';
import OTPScreen             from '../screens/auth/OTPScreen';
import RegistrationScreen    from '../screens/auth/RegistrationScreen';
import TermsOfServiceScreen  from '../screens/auth/TermsOfServiceScreen';
import PrivacyPolicyScreen   from '../screens/auth/PrivacyPolicyScreen';

const Stack = createNativeStackNavigator();

export default function AuthStack() {
  return (
    <Stack.Navigator initialRouteName="Splash" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Splash"         component={SplashScreen} />
      <Stack.Screen name="Login"          component={LoginScreen} />
      <Stack.Screen name="OTP"            component={OTPScreen} />
      <Stack.Screen name="Registration"   component={RegistrationScreen} />
      <Stack.Screen name="TermsOfService" component={TermsOfServiceScreen} />
      <Stack.Screen name="PrivacyPolicy"  component={PrivacyPolicyScreen} />
    </Stack.Navigator>
  );
}
