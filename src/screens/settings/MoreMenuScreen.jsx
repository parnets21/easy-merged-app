// src/screens/settings/MoreMenuScreen.jsx
//
// The mobile equivalent of the web sidebar: every module of the web
// application, grouped the same way, filtered by the signed-in user's
// permissions and subscription plan (same rule as the web's route guard).
import React, { useState } from 'react';
import {
  ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import Icon from '../../components/Icon';
import usePermissions from '../../hooks/usePermissions';
import { MENU } from '../../config/modules';
import { theme } from '../../utils/theme';

function MenuRow({ icon, label, color, onPress, isLast }) {
  return (
    <TouchableOpacity style={[s.row, !isLast && s.rowBorder]} onPress={onPress} activeOpacity={0.72}>
      <View style={[s.iconBox, { backgroundColor: color + '18' }]}>
        <Icon name={icon} size={18} color={color} />
      </View>
      <Text style={s.label}>{label}</Text>
      <Icon name="chevron-right" size={16} color={theme.colors.textDisabled} />
    </TouchableOpacity>
  );
}

export default function MoreMenuScreen({ navigation }) {
  const { can, canPerform } = usePermissions();
  const [q, setQ] = useState('');

  // Not memoised on purpose: permissions load asynchronously and `can` keeps a stable identity.
  const sections = (() => {
    const needle = q.trim().toLowerCase();
    const visible = (item) => (
      (!item.perm || (can(item.perm) && (!item.action || canPerform(item.perm, item.action))))
      && (!needle || item.label.toLowerCase().includes(needle))
    );
    return MENU.map(sec => ({ ...sec, items: sec.items.filter(visible) })).filter(sec => sec.items.length);
  })();

  const open = (item) => {
    if (item.module) navigation.navigate('ModuleList', { moduleId: item.module });
    else navigation.navigate(item.screen, item.params || {});
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.primary} />
      <View style={s.header}>
        <Text style={s.heading}>All Modules</Text>
        <Text style={s.headingSub}>Everything available in the web app</Text>
        <View style={s.searchWrap}>
          <Icon name="magnify" size={18} color={theme.colors.textDisabled} />
          <TextInput
            style={s.searchInput}
            placeholder="Search modules…"
            placeholderTextColor={theme.colors.textDisabled}
            value={q}
            onChangeText={setQ}
          />
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        {sections.map(section => (
          <View key={section.title} style={s.section}>
            <Text style={s.sectionTitle}>{section.title}</Text>
            <View style={s.card}>
              {section.items.map((item, i) => (
                <MenuRow
                  key={item.label}
                  icon={item.icon}
                  label={item.label}
                  color={item.color}
                  isLast={i === section.items.length - 1}
                  onPress={() => open(item)}
                />
              ))}
            </View>
          </View>
        ))}
        {sections.length === 0 ? <Text style={s.empty}>No modules match.</Text> : null}
        <View style={{ height: 20 }} />
      </ScrollView>
    </View>
  );
}

const SHADOW = {
  shadowColor: '#1A0F40',
  shadowOpacity: 0.07,
  shadowOffset: { width: 0, height: 2 },
  shadowRadius: 6,
  elevation: 3,
};

const s = StyleSheet.create({
  root:   { flex: 1, backgroundColor: theme.colors.background },
  header: { backgroundColor: theme.colors.primary, paddingTop: 44, paddingBottom: 16, paddingHorizontal: 18 },
  heading:    { color: '#fff', fontSize: 22, fontWeight: '800' },
  headingSub: { color: '#CBD5E1', fontSize: 12, marginTop: 2, marginBottom: 10 },
  searchWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 10 },
  searchInput: { flex: 1, paddingVertical: 8, paddingHorizontal: 8, fontSize: 14, color: theme.colors.textPrimary },
  scroll: { padding: 14 },
  section: { marginBottom: 14 },
  sectionTitle: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary, textTransform: 'uppercase', marginBottom: 6, marginLeft: 4 },
  card: { backgroundColor: '#fff', borderRadius: 14, ...SHADOW },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  iconBox: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  label: { flex: 1, fontSize: 14, fontWeight: '600', color: theme.colors.textPrimary },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 40 },
});
