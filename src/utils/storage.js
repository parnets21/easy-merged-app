// src/utils/storage.js
import AsyncStorage from '@react-native-async-storage/async-storage';

export const STORAGE_KEYS = {
  JWT_TOKEN:     '@ezy_jwt',
  USER_DATA:     '@ezy_user',
  FCM_TOKEN:     '@ezy_fcm',
  NOTIFICATIONS: '@ezy_notifications',
};

// Earlier builds stored on-device data under older key names. Copy it across
// once so saved items (e.g. stone-calculation sheets) are not lost on update.
const LEGACY_KEY_MAP = {
  '@wholesaler_jwt':           '@ezy_jwt',
  '@wholesaler_user':          '@ezy_user',
  '@wholesaler_fcm':           '@ezy_fcm',
  '@wholesaler_notifications': '@ezy_notifications',
  '@wholesaler_field_options': '@ezy_field_options',
  '@wholesaler_stone_sheets':  '@ezy_stone_sheets',
  '@wholesaler_enquiry_seen':  '@ezy_enquiry_seen',
};
const LEGACY_DONE_KEY = '@ezy_keys_migrated';

export async function migrateLegacyStorage() {
  try {
    if (await AsyncStorage.getItem(LEGACY_DONE_KEY)) return;
    const oldKeys = Object.keys(LEGACY_KEY_MAP);
    const rows = await AsyncStorage.multiGet(oldKeys);
    const writes = rows
      .filter(([, v]) => v != null)
      .map(([k, v]) => [LEGACY_KEY_MAP[k], v]);
    if (writes.length) await AsyncStorage.multiSet(writes);
    await AsyncStorage.multiRemove(oldKeys);
    await AsyncStorage.setItem(LEGACY_DONE_KEY, '1');
  } catch (_) { /* best-effort */ }
}

export const getToken    = () => AsyncStorage.getItem(STORAGE_KEYS.JWT_TOKEN);
export const setToken    = (t) => AsyncStorage.setItem(STORAGE_KEYS.JWT_TOKEN, t);
export const removeToken = () => AsyncStorage.removeItem(STORAGE_KEYS.JWT_TOKEN);

export const getUser   = async () => {
  const raw = await AsyncStorage.getItem(STORAGE_KEYS.USER_DATA);
  return raw ? JSON.parse(raw) : null;
};
export const setUser    = (u) => AsyncStorage.setItem(STORAGE_KEYS.USER_DATA, JSON.stringify(u));
export const removeUser = () => AsyncStorage.removeItem(STORAGE_KEYS.USER_DATA);
