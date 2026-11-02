import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import * as Sentry from '@sentry/react-native';
import { GymProvider, useGym } from '../context/GymContext';
import { AlertProvider } from '../context/AlertContext';

const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

// Sentry configuration: only initialize if a valid DSN is provided to prevent idle profiling overhead
if (sentryDsn && typeof sentryDsn === 'string' && sentryDsn.trim().length > 0) {
  Sentry.init({
    dsn: sentryDsn,
    debug: false,
    tracesSampleRate: 0.2,
  });
}

if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(() => {});
}

function SplashHydrationGate({ children }: { children: React.ReactNode }) {
  const { isHydrated } = useGym();

  useEffect(() => {
    if (isHydrated && Platform.OS !== 'web') {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isHydrated]);

  return <>{children}</>;
}

function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#F8F9FA' }}>
      <SafeAreaProvider>
        <GymProvider>
          <SplashHydrationGate>
            <AlertProvider>
              <StatusBar style="dark" />
              <Stack screenOptions={{ headerShown: false, animation: 'none' }}>
                <Stack.Screen name="index" options={{ headerShown: false }} />
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen
                  name="add-member"
                  options={{ headerShown: false, presentation: 'card' }}
                />
              </Stack>
            </AlertProvider>
          </SplashHydrationGate>
        </GymProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default (sentryDsn ? Sentry.wrap(RootLayout) : RootLayout);
