// src/screens/notifications/NotificationListScreen.jsx
// Company notifications (same data and actions as the web Notification Management):
// open → marks read, "Mark all read", long-press to delete, "Clear all".
import React, { useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import useNotifications from '../../hooks/useNotifications';
import { formatDate } from '../../utils/formatters';
import { theme } from '../../utils/theme';

const TYPE_ICONS = { 'New Enquiry': '💬', 'New Order': '📦', 'Payment Due': '💳', 'Stock Low': '⚠️', 'Dispatch Update': '🚛' };
const NAV_MAP = { 'New Enquiry': 'EnquiryDetail', 'New Order': 'OrderDetail', 'Dispatch Update': 'DispatchTracking', 'Payment Due': 'PaymentReceivable' };

export default function NotificationListScreen({ navigation }) {
  const { notifications, unreadCount, loading, error, markRead, markAllRead, remove, removeAll, reload } = useNotifications();
  const [refreshing, setRefreshing] = useState(false);

  const handlePress = async (item) => {
    if (!item.is_read) await markRead(item._id);
    const screen = NAV_MAP[item.type];
    if (screen && item.reference_id) {
      const paramKey = item.reference_type === 'Enquiry' ? 'enquiryId' : item.reference_type === 'Order' ? 'orderId' : null;
      navigation.navigate(screen, paramKey ? { [paramKey]: item.reference_id } : {});
    }
  };

  const confirm = (title, message, fn) => Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Yes', style: 'destructive', onPress: () => fn().catch(e => Alert.alert('Error', e?.message || 'Failed.')) },
  ]);

  const renderItem = ({ item }) => (
    <TouchableOpacity
      style={[styles.card, !item.is_read && styles.unread]}
      onPress={() => handlePress(item)}
      onLongPress={() => confirm('Delete notification', 'Delete this notification?', () => remove(item._id))}
      activeOpacity={0.75}
    >
      <Text style={styles.icon}>{TYPE_ICONS[item.type] || '🔔'}</Text>
      <View style={styles.content}>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.message} numberOfLines={3}>{item.message}</Text>
        <Text style={styles.time}>{formatDate(item.created_at)}</Text>
      </View>
      {!item.is_read && <View style={styles.dot} />}
    </TouchableOpacity>
  );

  if (loading) return <LoadingSpinner />;
  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <Text style={styles.barText}>{unreadCount} unread</Text>
        <View style={styles.barBtns}>
          {unreadCount > 0 ? (
            <TouchableOpacity onPress={() => markAllRead().catch(e => Alert.alert('Error', e?.message || 'Failed.'))}><Text style={styles.link}>Mark all read</Text></TouchableOpacity>
          ) : null}
          {notifications.length > 0 ? (
            <TouchableOpacity onPress={() => confirm('Clear all', 'Delete every notification?', removeAll)}><Text style={[styles.link, styles.danger]}>Clear all</Text></TouchableOpacity>
          ) : null}
        </View>
      </View>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      <FlatList
        data={notifications}
        keyExtractor={(n, i) => String(n._id || i)}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await reload(); setRefreshing(false); }} colors={[theme.colors.accent]} />}
        ListEmptyComponent={<EmptyState icon="🔔" title="No notifications" subtitle="You're all caught up!" />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root:    { flex: 1, backgroundColor: theme.colors.background },
  bar:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  barText: { fontSize: 13, fontWeight: '700', color: theme.colors.textPrimary },
  barBtns: { flexDirection: 'row', gap: 16 },
  link:    { fontSize: 13, fontWeight: '700', color: theme.colors.accent },
  danger:  { color: theme.colors.danger },
  err:     { color: theme.colors.danger, textAlign: 'center', margin: 10, fontSize: 12 },
  list:    { padding: 12 },
  card:    { backgroundColor: theme.colors.surface, borderRadius: 10, padding: 14, marginBottom: 8, flexDirection: 'row', alignItems: 'flex-start', elevation: 1 },
  unread:  { backgroundColor: '#EEF5FF', borderLeftWidth: 3, borderLeftColor: theme.colors.primary },
  icon:    { fontSize: 24, marginRight: 12, marginTop: 2 },
  content: { flex: 1 },
  title:   { fontSize: 14, fontWeight: '700', color: theme.colors.textPrimary, marginBottom: 2 },
  message: { fontSize: 13, color: theme.colors.textSecondary },
  time:    { fontSize: 11, color: theme.colors.textDisabled, marginTop: 4 },
  dot:     { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.primary, marginTop: 4 },
});
