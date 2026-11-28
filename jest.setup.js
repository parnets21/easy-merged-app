/* eslint-env jest */
/* Jest-only mocks for native modules (no effect on the app build). */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

jest.mock('@react-native-firebase/messaging', () => {
  const noop = () => () => {};
  return {
    __esModule: true,
    default: () => ({}),
    getMessaging: () => ({}),
    getToken: jest.fn(() => Promise.resolve('test-fcm-token')),
    onMessage: noop,
    onNotificationOpenedApp: noop,
    onTokenRefresh: noop,
    getInitialNotification: jest.fn(() => Promise.resolve(null)),
    setBackgroundMessageHandler: jest.fn(),
    requestPermission: jest.fn(() => Promise.resolve(1)),
    AuthorizationStatus: { AUTHORIZED: 1, PROVISIONAL: 2 },
  };
});
jest.mock('@react-native-firebase/app', () => ({ __esModule: true, default: {}, getApp: () => ({}) }));

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    createChannel: jest.fn(() => Promise.resolve('ch')),
    displayNotification: jest.fn(() => Promise.resolve()),
    onForegroundEvent: jest.fn(() => () => {}),
    onBackgroundEvent: jest.fn(),
    requestPermission: jest.fn(() => Promise.resolve({})),
  },
  AndroidImportance: { HIGH: 4, DEFAULT: 3 },
  EventType: { PRESS: 1 },
}), { virtual: true });

jest.mock('react-native-html-to-pdf', () => ({ __esModule: true, default: { convert: jest.fn() }, generatePDF: jest.fn() }));
jest.mock('react-native-share', () => ({ __esModule: true, default: { open: jest.fn() } }));
jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn(), launchImageLibrary: jest.fn() }));
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(), types: { allFiles: '*/*', pdf: 'application/pdf', images: 'image/*' },
  isErrorWithCode: () => false, errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('react-native-vector-icons/MaterialCommunityIcons', () => 'Icon');
jest.mock('react-native-vector-icons/Ionicons', () => 'Ionicons');
