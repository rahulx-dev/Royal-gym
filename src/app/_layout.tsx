import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Text, TextInput } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import * as Sentry from '@sentry/react-native';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { GymProvider, useGym } from '../context/GymContext';
import { AlertProvider, useRoyalAlert } from '../context/AlertContext';
import { AppLaunchSplash } from '../components/animated/AppLaunchSplash';
import { Fonts } from '../constants/typography';
import { scrubSentryEvent } from '../utils/sentryScrubber';

// Enforce max font scaling limit globally to prevent high system font sizes on devices like S23 Ultra from distorting UI
if ((Text as any).defaultProps == null) {
  (Text as any).defaultProps = {};
}
(Text as any).defaultProps.maxFontSizeMultiplier = 1.15;
(Text as any).defaultProps.style = { fontFamily: Fonts.regular };

if ((TextInput as any).defaultProps == null) {
  (TextInput as any).defaultProps = {};
}
(TextInput as any).defaultProps.maxFontSizeMultiplier = 1.15;
(TextInput as any).defaultProps.style = { fontFamily: Fonts.regular };

const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

// Sentry configuration: only initialize if a valid DSN is provided to prevent idle profiling overhead
if (sentryDsn && typeof sentryDsn === 'string' && sentryDsn.trim().length > 0) {
  Sentry.init({
    dsn: sentryDsn,
    debug: false,
    tracesSampleRate: 0.2,
    beforeSend: (event) => scrubSentryEvent(event as Record<string, any>) as any,
  });
}

if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(() => {});
}

function SplashHydrationGate({
  fontsReady,
  children,
}: {
  fontsReady: boolean;
  children: React.ReactNode;
}) {
  const { isHydrated } = useGym();
  const [launchSplashDone, setLaunchSplashDone] = useState(Platform.OS === 'web');
  const handleLaunchSplashFinish = useCallback(() => {
    setLaunchSplashDone(true);
  }, []);

  useEffect(() => {
    if (isHydrated && fontsReady && Platform.OS !== 'web') {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isHydrated, fontsReady]);

  if (!fontsReady) {
    return null;
  }

  return (
    <>
      {children}
      {isHydrated && !launchSplashDone && (
        <AppLaunchSplash onFinish={handleLaunchSplashFinish} />
      )}
    </>
  );
}

function StorageWarningListener() {
  const { isHydrated, storageWarning, clearStorageWarning } = useGym();
  const { showAlert } = useRoyalAlert();

  useEffect(() => {
    if (!isHydrated || !storageWarning) return;
    showAlert({
      title: storageWarning.title,
      message: storageWarning.message,
      type: storageWarning.type,
      confirmText: 'OK',
      onConfirm: clearStorageWarning,
    });
  }, [isHydrated, storageWarning, clearStorageWarning, showAlert]);

  return null;
}

function AppRoutes() {
  const { isHydrated, isSessionUnlocked } = useGym();
  const unlocked = isHydrated && isSessionUnlocked;

  // Both index screens resolve to "/". Only register the one allowed for this session.
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade', animationDuration: 180 }}>
      <Stack.Protected guard={!unlocked}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={unlocked}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="add-member"
          options={{
            headerShown: false,
            presentation: 'modal',
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen
          name="member/[id]"
          options={{
            headerShown: false,
            presentation: 'card',
            animation: 'slide_from_right',
            gestureEnabled: true,
          }}
        />
      </Stack.Protected>
    </Stack>
  );
}

function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const fontsReady = fontsLoaded || Boolean(fontError);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#EEF3FB' }}>
      <SafeAreaProvider>
        <GymProvider>
          <SplashHydrationGate fontsReady={fontsReady}>
            <AlertProvider>
              <StorageWarningListener />
              <StatusBar style="dark" />
              <AppRoutes />
            </AlertProvider>
          </SplashHydrationGate>
        </GymProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default (sentryDsn ? Sentry.wrap(RootLayout) : RootLayout);
