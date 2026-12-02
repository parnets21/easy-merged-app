// src/components/ScreenHeader.jsx — navy header with back button used by the module screens.
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from './Icon';
import { theme } from '../utils/theme';

export default function ScreenHeader({ title, subtitle, navigation, right }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: insets.top + 10 }]}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={s.back} accessibilityLabel="Go back">
        <Icon name="arrow-left" size={22} color="#fff" />
      </TouchableOpacity>
      <View style={s.mid}>
        <Text style={s.title} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={s.sub} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right || null}
    </View>
  );
}

const s = StyleSheet.create({
  header: { backgroundColor: theme.colors.primary, paddingHorizontal: 12, paddingBottom: 14, flexDirection: 'row', alignItems: 'center' },
  back: { padding: 6, marginRight: 4 },
  mid: { flex: 1 },
  title: { color: '#fff', fontSize: 18, fontWeight: '800' },
  sub: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
});
