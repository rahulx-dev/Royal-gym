import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
} from 'react-native';
import { useRouter, Redirect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import {
  Delete,
  Copy,
  Check,
} from 'lucide-react-native';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from '../components/animated/ScalePressable';
import { GoogleAuthModal } from '../components/GoogleAuthModal';
import { useGym } from '../context/GymContext';
import { GoogleAuthUser } from '../types';
import {
  getDeviceCode,
  isDeviceActivated,
  verifyActivationCode,
  markDeviceActivated,
  isWebPreviewBypassEnabled,
} from '../utils/activation';
import {
  getSecureItem,
  hashPin,
  checkLockoutStatus,
  recordFailedAttempt,
  resetFailedAttempts,
  checkActivationLockoutStatus,
  recordFailedActivationAttempt,
  resetActivationAttempts,
} from '../utils/secureStorage';

const KEYPAD_ROWS = [
  [
    { digit: '1', letters: '' },
    { digit: '2', letters: 'A B C' },
    { digit: '3', letters: 'D E F' },
  ],
  [
    { digit: '4', letters: 'G H I' },
    { digit: '5', letters: 'J K L' },
    { digit: '6', letters: 'M N O' },
  ],
  [
    { digit: '7', letters: 'P Q R S' },
    { digit: '8', letters: 'T U V' },
    { digit: '9', letters: 'W X Y Z' },
  ],
  [
    { digit: '', letters: '' },
    { digit: '0', letters: '+' },
    { digit: 'delete', letters: '' },
  ],
];

export default function RootIndex() {
  const router = useRouter();
  const {
    settings,
    isHydrated,
    isGoogleOnboardingDone,
    setSessionUnlocked,
    loginWithGoogle,
    skipGoogleLogin,
  } = useGym();

  const [screenMode, setScreenMode] = useState<
    'checking' | 'activation' | 'google_onboarding' | 'passcode'
  >('checking');
  const [deviceCode, setDeviceCode] = useState<string>('');
  const [activationInput, setActivationInput] = useState<string>('');
  const [isActivating, setIsActivating] = useState<boolean>(false);
  const [activationError, setActivationError] = useState<string>('');
  const [activationLockoutSeconds, setActivationLockoutSeconds] = useState<number>(0);
  const [copied, setCopied] = useState<boolean>(false);

  // Passcode lock states
  const [enteredPin, setEnteredPin] = useState<string>('');
  const [pinError, setPinError] = useState<boolean>(false);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);

  /**
   * Proceed after Gate 1 (Activation) and Gate 2 (Google 1-Time Onboarding) are satisfied:
   * Checks if Owner Passcode is enabled; otherwise unlocks session and routes directly to `/(tabs)`.
   */
  const routeToPasscodeOrMainApp = useCallback(async () => {
    if (settings.isPasscodeEnabled === true) {
      const existingPinHash = await getSecureItem('owner_pin_hash');
      if (existingPinHash) {
        const lockStatus = await checkLockoutStatus();
        if (lockStatus.isLocked) {
          setLockoutSeconds(lockStatus.remainingSeconds);
        }
        setScreenMode('passcode');
        return;
      }
    }
    setSessionUnlocked(true);
    router.replace('/(tabs)');
  }, [settings.isPasscodeEnabled, setSessionUnlocked, router]);

  // Initialize and check Gate 1 (Device Activation) -> Gate 2 (Google Onboarding) -> Gate 3 (Passcode / Main Tabs)
  useEffect(() => {
    let isMounted = true;

    if (!isHydrated) return;

    (async () => {
      try {
        if (Platform.OS === 'web' && isWebPreviewBypassEnabled()) {
          await routeToPasscodeOrMainApp();
          return;
        }

        const code = await getDeviceCode();
        if (isMounted) setDeviceCode(code);

        // GATE 1: Offline Device Activation Lock
        const activated = await isDeviceActivated();
        if (!isMounted) return;

        if (!activated) {
          const actLock = await checkActivationLockoutStatus();
          if (actLock.isLocked && isMounted) {
            setActivationLockoutSeconds(actLock.remainingSeconds);
          }
          setScreenMode('activation');
          return;
        }

        // GATE 2: One-Time Google Cloud Onboarding (Sign In or Continue Offline)
        if (!isGoogleOnboardingDone) {
          setScreenMode('google_onboarding');
          return;
        }

        // GATE 3: Owner Passcode (if enabled) or Main App `/(tabs)`
        await routeToPasscodeOrMainApp();
      } catch {
        if (isMounted) setScreenMode('activation');
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [isHydrated, isGoogleOnboardingDone, routeToPasscodeOrMainApp]);

  // Passcode lockout countdown timer
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, [lockoutSeconds]);

  // Activation lockout countdown timer
  useEffect(() => {
    if (activationLockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setActivationLockoutSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, [activationLockoutSeconds]);

  // Handle Copy Device Code
  const handleCopyDeviceCode = async () => {
    if (!deviceCode) return;
    try {
      await Clipboard.setStringAsync(deviceCode);
      playTaptic('light');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // Format activation input (Auto-hyphenate XXXXX-XXXXX using exact Base32 charset including 'L')
  const handleActivationChange = (val: string) => {
    setActivationError('');
    const clean = val.toUpperCase().replace(/[^23456789ABCDEFGHJKLMNPQRSTUVWXYZ]/g, '');
    if (clean.length <= 5) {
      setActivationInput(clean);
    } else {
      setActivationInput(`${clean.slice(0, 5)}-${clean.slice(5, 10)}`);
    }
  };

  // Fix Issue 4.1: Enforce activation brute-force lockout backoff in handleActivate
  const handleActivate = async () => {
    if (activationLockoutSeconds > 0) {
      playTaptic('warning');
      setActivationError(`Locked for security: Retry in ${activationLockoutSeconds}s.`);
      return;
    }

    if (!activationInput.trim()) {
      setActivationError('Please enter the 10-character activation code.');
      playTaptic('warning');
      return;
    }

    setIsActivating(true);
    setActivationError('');

    try {
      const currentActLock = await checkActivationLockoutStatus();
      if (currentActLock.isLocked) {
        playTaptic('warning');
        setActivationLockoutSeconds(currentActLock.remainingSeconds);
        setActivationError(`Locked for security: Retry in ${currentActLock.remainingSeconds}s.`);
        setIsActivating(false);
        return;
      }

      const isValid = verifyActivationCode(activationInput, deviceCode);
      if (!isValid) {
        playTaptic('warning');
        const failStatus = await recordFailedActivationAttempt();
        if (failStatus.isNowLocked) {
          setActivationLockoutSeconds(failStatus.remainingSeconds);
          setActivationError(
            `Too many failed attempts. Locked for ${failStatus.remainingSeconds}s.`
          );
        } else {
          setActivationError('Invalid activation code. Please check with Lucky.');
        }
        setIsActivating(false);
        return;
      }

      // Valid activation code! Reset failed attempts and mark device activated in SecureStore
      await resetActivationAttempts();
      await markDeviceActivated(activationInput);
      playTaptic('success');

      // Proceed to Gate 2: Check if 1-time Google Onboarding is completed
      if (!isGoogleOnboardingDone) {
        setScreenMode('google_onboarding');
        return;
      }

      await routeToPasscodeOrMainApp();
    } catch {
      playTaptic('warning');
      setActivationError('Activation failed. Please try again.');
    } finally {
      setIsActivating(false);
    }
  };

  // Gate 2 Handlers: Google Sign-In or Skip Offline
  const handleOnboardingGoogleLogin = async (user: GoogleAuthUser) => {
    await loginWithGoogle(user);
    await routeToPasscodeOrMainApp();
  };

  const handleOnboardingSkipOffline = async () => {
    await skipGoogleLogin();
    await routeToPasscodeOrMainApp();
  };

  // Keypad logic for Owner PIN
  const handleKeyPress = async (digit: string) => {
    if (lockoutSeconds > 0) {
      playTaptic('warning');
      return;
    }

    if (digit === 'delete') {
      playTaptic('light');
      setEnteredPin((prev) => prev.slice(0, -1));
      setPinError(false);
      return;
    }

    if (!digit || enteredPin.length >= 4) {
      return;
    }

    playTaptic('light');
    const nextPin = enteredPin + digit;
    setEnteredPin(nextPin);
    setPinError(false);

    if (nextPin.length === 4) {
      const currentLock = await checkLockoutStatus();
      if (currentLock.isLocked) {
        playTaptic('warning');
        setLockoutSeconds(currentLock.remainingSeconds);
        setEnteredPin('');
        return;
      }

      const storedHash = await getSecureItem('owner_pin_hash');
      if (!storedHash) {
        await resetFailedAttempts();
        setSessionUnlocked(true);
        playTaptic('success');
        router.replace('/(tabs)');
        return;
      }

      const enteredHash = hashPin(nextPin);
      const isValid = enteredHash === storedHash;

      if (isValid) {
        await resetFailedAttempts();
        setSessionUnlocked(true);
        playTaptic('success');
        setTimeout(() => {
          router.replace('/(tabs)');
        }, 150);
      } else {
        playTaptic('warning');
        setPinError(true);
        const failStatus = await recordFailedAttempt();
        if (failStatus.isNowLocked) {
          setLockoutSeconds(failStatus.remainingSeconds);
        }
        setTimeout(() => {
          setEnteredPin('');
          setPinError(false);
        }, 650);
      }
    }
  };

  // Fix Issue 4.2: Check isWebPreviewBypassEnabled() before redirecting on Web
  if (
    isHydrated &&
    Platform.OS === 'web' &&
    isWebPreviewBypassEnabled() &&
    !settings.isPasscodeEnabled
  ) {
    return <Redirect href="/(tabs)" />;
  }

  // 1. Loading State
  if (screenMode === 'checking' || !isHydrated) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="small" color="#C5A059" />
      </View>
    );
  }

  // 2. Gate 1: One-Time Device Activation Screen
  if (screenMode === 'activation') {
    const isActLocked = activationLockoutSeconds > 0;
    return (
      <SafeAreaView style={styles.activationSafeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboardContainer}
        >
          <ScrollView
            contentContainerStyle={styles.activationContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* App Logo & Title */}
            <View style={styles.activationHeader}>
              <Image
                source={require('../../assets/images/royal-gym-logo.png')}
                style={styles.logoImage}
                resizeMode="contain"
              />
              <Text style={styles.appTitle}>Royal Gym</Text>
              <Text style={styles.appSubtitle}>
                This app is activated for one phone only.
              </Text>
            </View>

            {/* Device Code Card */}
            <View style={styles.deviceCodeCard}>
              <Text style={styles.deviceCodeHeaderLabel}>YOUR DEVICE CODE</Text>
              <View style={styles.deviceCodeDisplayRow}>
                <Text style={styles.deviceCodeText}>{deviceCode || 'LOADING...'}</Text>
                <TouchableOpacity
                  style={[styles.copyButton, copied && styles.copyButtonActive]}
                  onPress={handleCopyDeviceCode}
                  activeOpacity={0.7}
                >
                  {copied ? (
                    <>
                      <Check size={14} color="#10B981" strokeWidth={2.5} />
                      <Text style={[styles.copyButtonText, { color: '#10B981' }]}>Copied</Text>
                    </>
                  ) : (
                    <>
                      <Copy size={14} color="#1C1C1E" strokeWidth={2.2} />
                      <Text style={styles.copyButtonText}>Copy</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Activation Code Input */}
            <View style={styles.inputSection}>
              <Text style={styles.inputLabel}>ENTER ACTIVATION CODE</Text>
              <TextInput
                style={[
                  styles.activationInput,
                  activationError || isActLocked ? styles.activationInputError : null,
                ]}
                placeholder="XXXXX-XXXXX"
                placeholderTextColor="#A1A1AA"
                value={activationInput}
                onChangeText={handleActivationChange}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={11}
                editable={!isActLocked}
                keyboardType="ascii-capable"
                returnKeyType="done"
                onSubmitEditing={handleActivate}
              />
              {isActLocked ? (
                <Text style={styles.errorMessage}>
                  Locked for security: Retry in {activationLockoutSeconds}s
                </Text>
              ) : activationError ? (
                <Text style={styles.errorMessage}>{activationError}</Text>
              ) : null}
            </View>

            {/* Activate Action Button */}
            <ScalePressable
              style={[styles.activateButton, isActLocked && { opacity: 0.5 }]}
              onPress={handleActivate}
              disabled={isActivating || isActLocked}
              haptic="medium"
            >
              {isActivating ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.activateButtonText}>
                  {isActLocked ? `Wait ${activationLockoutSeconds}s` : 'Activate'}
                </Text>
              )}
            </ScalePressable>

            {/* Help Line */}
            <View style={styles.helpSection}>
              <Text style={styles.helpText}>Ask Lucky to activate this phone.</Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // 3. Gate 2: One-Time Google Sign-In Onboarding Screen (with "Continue without Login" skip)
  if (screenMode === 'google_onboarding') {
    return (
      <SafeAreaView style={styles.onboardingSafeArea}>
        <GoogleAuthModal
          mode="screen"
          onGoogleLogin={handleOnboardingGoogleLogin}
          onSkipOffline={handleOnboardingSkipOffline}
          defaultGymName={settings.gymName || 'Royal Gym'}
        />
      </SafeAreaView>
    );
  }

  // 4. Gate 3: Owner Passcode Screen (If owner passcode is enabled in Settings)
  const isLocked = lockoutSeconds > 0;

  return (
    <SafeAreaView style={styles.passcodeSafeArea}>
      <View style={styles.passcodeContainer}>
        {/* Top Logo & Gym Header */}
        <View style={styles.passcodeHeader}>
          <Image
            source={require('../../assets/images/royal-gym-logo.png')}
            style={styles.logoImage}
            resizeMode="contain"
          />
          <Text style={styles.passcodeGymTitle}>{settings.gymName || 'Royal Gym'}</Text>
          <Text
            style={[
              styles.passcodeInstruction,
              isLocked && { color: '#DC2626', fontWeight: '600' },
            ]}
          >
            {isLocked
              ? `Locked for security: Retry in ${lockoutSeconds}s`
              : pinError
              ? 'Incorrect passcode, try again'
              : 'Enter Owner Passcode'}
          </Text>
        </View>

        {/* 4-Digit Passcode Dots */}
        <View style={styles.dotsContainer}>
          {[0, 1, 2, 3].map((index) => {
            const isFilled = enteredPin.length > index;
            return (
              <View
                key={index}
                style={[
                  styles.dot,
                  isFilled && styles.dotFilled,
                  pinError && styles.dotError,
                ]}
              />
            );
          })}
        </View>

        {/* Security Pad */}
        <View style={styles.keypadContainer}>
          {KEYPAD_ROWS.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.keypadRow}>
              {row.map((item, colIndex) => {
                if (item.digit === '') {
                  return <View key={colIndex} style={styles.keyPlaceholder} />;
                }

                if (item.digit === 'delete') {
                  return (
                    <ScalePressable
                      key={colIndex}
                      style={styles.keyAction}
                      onPress={() => handleKeyPress('delete')}
                      disabled={isLocked || enteredPin.length === 0}
                      haptic="light"
                    >
                      <Delete
                        size={22}
                        color={isLocked || enteredPin.length === 0 ? '#C7C7CC' : '#1C1C1E'}
                        strokeWidth={2}
                      />
                    </ScalePressable>
                  );
                }

                return (
                  <ScalePressable
                    key={colIndex}
                    style={[styles.keyButton, isLocked && styles.keyButtonDisabled]}
                    onPress={() => handleKeyPress(item.digit)}
                    disabled={isLocked}
                    haptic="light"
                  >
                    <Text style={[styles.keyDigit, isLocked && styles.keyDigitDisabled]}>
                      {item.digit}
                    </Text>
                    {item.letters ? (
                      <Text style={[styles.keyLetters, isLocked && styles.keyDigitDisabled]}>
                        {item.letters}
                      </Text>
                    ) : null}
                  </ScalePressable>
                );
              })}
            </View>
          ))}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyboardContainer: {
    flex: 1,
  },
  activationSafeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  onboardingSafeArea: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  activationContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 36,
  },
  activationHeader: {
    alignItems: 'center',
    marginBottom: 36,
  },
  logoImage: {
    width: 88,
    height: 88,
    borderRadius: 22,
    marginBottom: 16,
  },
  appTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#111827',
    marginBottom: 8,
  },
  appSubtitle: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    fontWeight: '400',
    lineHeight: 20,
    maxWidth: 280,
  },
  deviceCodeCard: {
    backgroundColor: '#F8F9FA',
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 24,
  },
  deviceCodeHeaderLabel: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1.2,
    color: '#6B7280',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  deviceCodeDisplayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  deviceCodeText: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 2.5,
    color: '#111827',
    fontVariant: ['tabular-nums'],
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  copyButtonActive: {
    borderColor: '#10B981',
    backgroundColor: '#F0FDF4',
  },
  copyButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1F2937',
  },
  inputSection: {
    marginBottom: 24,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.2,
    color: '#4B5563',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  activationInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#D1D5DB',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 18,
    fontWeight: '600',
    color: '#111827',
    letterSpacing: 2,
    textAlign: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.03,
        shadowRadius: 6,
      },
    }),
  },
  activationInputError: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  errorMessage: {
    fontSize: 12,
    fontWeight: '500',
    color: '#DC2626',
    marginTop: 8,
    textAlign: 'center',
  },
  activateButton: {
    backgroundColor: '#111827',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.12,
        shadowRadius: 10,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  activateButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  helpSection: {
    alignItems: 'center',
  },
  helpText: {
    fontSize: 13,
    color: '#8E8E93',
    fontWeight: '500',
  },

  // Passcode Mode Styles
  passcodeSafeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  passcodeContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 36,
    paddingVertical: 32,
  },
  passcodeHeader: {
    alignItems: 'center',
    marginTop: 20,
  },
  passcodeGymTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#111827',
    marginBottom: 6,
  },
  passcodeInstruction: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '400',
  },
  dotsContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 18,
    marginVertical: 24,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#E5E7EB',
  },
  dotFilled: {
    backgroundColor: '#111827',
    transform: [{ scale: 1.15 }],
  },
  dotError: {
    backgroundColor: '#EF4444',
  },
  keypadContainer: {
    marginBottom: 20,
    gap: 14,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
  },
  keyButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyButtonDisabled: {
    opacity: 0.35,
  },
  keyDigit: {
    fontSize: 26,
    fontWeight: '600',
    color: '#111827',
  },
  keyLetters: {
    fontSize: 9,
    fontWeight: '600',
    color: '#8E8E93',
    letterSpacing: 1.5,
    marginTop: -2,
  },
  keyDigitDisabled: {
    color: '#A1A1AA',
  },
  keyAction: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPlaceholder: {
    width: 72,
    height: 72,
  },
});