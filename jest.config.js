const preset = require('@react-native/jest-preset');

module.exports = {
  preset: '@react-native/jest-preset',
  // The preset only transforms .js/.ts/.tsx; this app's screens are .jsx.
  transform: {
    ...preset.transform,
    '^.+\\.(js|jsx|ts|tsx)$': 'babel-jest',
  },
  setupFiles: [...(preset.setupFiles || []), '<rootDir>/jest.setup.js'],
  // Third-party RN packages ship untranspiled ESM and must be transformed too.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-documents|@react-navigation|@notifee|react-native-.*)/)',
  ],
};
