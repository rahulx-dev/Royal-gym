const { getDefaultConfig } = require('expo/metro-config');

let config;
if (process.env.EXPO_PUBLIC_SENTRY_DSN) {
  const { getSentryExpoConfig } = require('@sentry/react-native/metro');
  config = getSentryExpoConfig(__dirname);
} else {
  config = getDefaultConfig(__dirname);
}

module.exports = config;
