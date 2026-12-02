// src/context/AuthContext.jsx
//
// Central auth state. Login is mobile number + OTP (same flow as the web
// application's Company Login). The session is a JWT + user object kept in
// AsyncStorage; permissions are loaded from /role-permissions/me like the web.
//
import React, {
  createContext,
  useCallback,
  useEffect,
  useState,
} from 'react';
import {
  getMessaging,
  getToken,
  onTokenRefresh,
} from '@react-native-firebase/messaging';
import { setUnauthorizedHandler } from '../services/api';
import { authService } from '../services/authService';
import { permissionService } from '../services/permissionService';
import { notificationService } from '../services/notificationService';
import { setLivePermissions, clearLivePermissions } from '../utils/permissions';
import {
  getToken as getStoredToken,
  removeToken,
  removeUser,
  setToken,
  setUser,
  migrateLegacyStorage,
} from '../utils/storage';

export const AuthContext = createContext({});

/**
 * Load the user's effective permissions (same source as the web app).
 * Failure is non-fatal: the static role table keeps working as a fallback.
 */
async function loadLivePermissions() {
  try {
    const payload = await permissionService.me();
    if (payload?.permissions) setLivePermissions(payload.permissions, payload.subscription || null);
  } catch (_) {
    clearLivePermissions();
  }
}

const unwrapUser = (res) => res?.user || res?.data || res;

export function AuthProvider({ children }) {
  const [user,      setUserState]  = useState(null);
  const [token,     setTokenState] = useState(null);
  const [isLoading, setIsLoading]  = useState(true);

  // ── Restore session on app start ────────────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        await migrateLegacyStorage();
        const storedToken = await getStoredToken();
        if (storedToken) {
          const me = await authService.getMe();
          const userData = unwrapUser(me);
          await setUser(userData);
          setUserState(userData);
          setTokenState(storedToken);
          await loadLivePermissions();
        }
      } catch {
        // Token invalid / expired — clear everything and show login
        await removeToken();
        await removeUser();
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  // ── A rejected/expired session (401) sends the user back to login ───────
  useEffect(() => {
    setUnauthorizedHandler(() => {
      removeUser().catch(() => {});
      clearLivePermissions();
      setTokenState(null);
      setUserState(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // ── Register this device for push notifications once logged in ──────────
  useEffect(() => {
    if (!token) return;
    let unsubRefresh;
    (async () => {
      try {
        const msgInstance = getMessaging();
        const fcmToken = await getToken(msgInstance);
        if (fcmToken) await notificationService.saveFCMToken(fcmToken);
        unsubRefresh = onTokenRefresh(msgInstance, async newToken => {
          try { await notificationService.saveFCMToken(newToken); } catch (_) {}
        });
      } catch (err) {
        console.warn('[FCM] Could not save FCM token:', err.message);
      }
    })();
    return () => { if (unsubRefresh) unsubRefresh(); };
  }, [token]);

  // ── Auth actions ────────────────────────────────────────────────────────
  /** Called by the OTP screen after a successful verify. */
  const login = useCallback(async (newToken, userData) => {
    await setToken(newToken);
    await setUser(userData);
    setTokenState(newToken);
    setUserState(userData);
    await loadLivePermissions();
  }, []);

  const logout = useCallback(async () => {
    // Tell the server which device is signing out so it stops pushing to it (other devices keep working).
    let deviceToken = '';
    try { deviceToken = (await getToken(getMessaging())) || ''; } catch (_) { /* no push token on this device */ }
    try { await authService.logout(deviceToken); } catch (_) {}
    await removeToken();
    await removeUser();
    clearLivePermissions();
    setTokenState(null);
    setUserState(null);
  }, []);

  /** Re-fetch /auth/me and update the state. Returns the user, or null on error. */
  const refreshUser = useCallback(async () => {
    try {
      const me = await authService.getMe();
      const userData = unwrapUser(me);
      setUserState(userData);
      await setUser(userData);
      await loadLivePermissions();
      return userData;
    } catch {
      return null;
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}
