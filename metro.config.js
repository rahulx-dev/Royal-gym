const { getDefaultConfig } = require('expo/metro-config');
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

// This configures Sentry source map uploads and bundle indexing for Expo
const config = getSentryExpoConfig(__dirname);

module.exports = config;
