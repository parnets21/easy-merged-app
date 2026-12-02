// src/hooks/useNotifications.js — company notifications from the server (same as the web).
import { useCallback, useEffect, useState } from 'react';
import { notificationService } from '../services/notificationService';

export default function useNotifications() {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount,   setUnreadCount]   = useState(0);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await notificationService.list({ limit: 100 });
      const d = res?.data ?? res ?? {};
      const list = Array.isArray(d) ? d : (d.notifications || []);
      setNotifications(list);
      setUnreadCount(typeof d.unreadCount === 'number' ? d.unreadCount : list.filter(n => !n.is_read).length);
    } catch (e) {
      setError(e?.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const markRead = useCallback(async (id) => {
    setNotifications(prev => prev.map(n => (n._id === id ? { ...n, is_read: true } : n)));
    setUnreadCount(c => Math.max(0, c - 1));
    try { await notificationService.markRead(id); } catch (_) { load(); }
  }, [load]);

  const markAllRead = useCallback(async () => {
    await notificationService.markAllRead();
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
    setUnreadCount(0);
  }, []);

  const remove = useCallback(async (id) => {
    await notificationService.remove(id);
    setNotifications(prev => prev.filter(n => n._id !== id));
    load();
  }, [load]);

  const removeAll = useCallback(async () => {
    await notificationService.removeAll();
    setNotifications([]);
    setUnreadCount(0);
  }, []);

  return { notifications, unreadCount, markRead, markAllRead, remove, removeAll, loading, error, reload: load };
}
