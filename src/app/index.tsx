import React, { useState, useEffect, useRef } from 'react';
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
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import {
  Lock,
  Delete,
  AlertTriangle,
  Crown,
  Copy,
  Check,
} from 'lucide-react-native';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from '../components/animated/ScalePressable';
import { useGym } from '../context/GymContext';
import {
  getDeviceCode,
  isDeviceActivated,
  verifyActivationCode,
  markDeviceActivated,
} from '../utils/activation';
import { ACTIVATION_CHARSET } from '../constants/activation';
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
  const { settings, isHydrated } = useGym();

  const [screenMode, setScreenMode] = useState<'checking' | 'activation' | 'passcode'>('checking');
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
  const lockoutTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const actLockoutTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Initialize and check activation state once context is hydrated
  useEffect(() => {
    let isMounted = true;

    if (!isHydrated) return;

    (async () => {
      try {
        const code = await getDeviceCode();
        if (isMounted) setDeviceCode(code);

        const activated = await isDeviceActivated();
        if (!isMounted) return;

        if (!activated) {
          const actStatus = await checkActivationLockoutStatus();
          if (actStatus.isLocked) {
            setActivationLockoutSeconds(actStatus.remainingSeconds);
          }
          setScreenMode('activation');
          return;
        }

        // Device is activated. Route to passcode ONLY if enabled AND a PIN hash is initialized
        const existingPinHash = await getSecureItem('owner_pin_hash');
        if (settings.isPasscodeEnabled === true && existingPinHash) {
          const lockStatus = await checkLockoutStatus();
          if (lockStatus.isLocked) {
            setLockoutSeconds(lockStatus.remainingSeconds);
          }
          setScreenMode('passcode');
        } else {
          router.replace('/(tabs)');
        }
      } catch {
        if (isMounted) setScreenMode('activation');
      }
    })();

    return () => {
      isMounted = false;
      if (lockoutTimerRef.current) clearInterval(lockoutTimerRef.current);
      if (actLockoutTimerRef.current) clearInterval(actLockoutTimerRef.current);
    };
  }, [isHydrated, settings.isPasscodeEnabled, router]);

  // Lockout countdown timer for PIN
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    lockoutTimerRef.current = setInterval(() => {
      setLockoutSeconds((prev) => {
        if (prev <= 1) {
          if (lockoutTimerRef.current) clearInterval(lockoutTimerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (lockoutTimerRef.current) clearInterval(lockoutTimerRef.current);
    };
  }, [lockoutSeconds]);

  // Lockout countdown timer for Activation
  useEffect(() => {
    if (activationLockoutSeconds <= 0) return;
    actLockoutTimerRef.current = setInterval(() => {
      setActivationLockoutSeconds((prev) => {
        if (prev <= 1) {
          if (actLockoutTimerRef.current) clearInterval(actLockoutTimerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (actLockoutTimerRef.current) clearInterval(actLockoutTimerRef.current);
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

  // Format activation input (Exact ACTIVATION_CHARSET filter including 'L')
  const handleActivationChange = (val: string) => {
    setActivationError('');
    // Use exact ACTIVATION_CHARSET: omits 0, 1, I, O but fully includes L
    const clean = val
      .toUpperCase()
      .split('')
      .filter((char) => ACTIVATION_CHARSET.includes(char))
      .join('');

    if (clean.length <= 5) {
      setActivationInput(clean);
    } else {
      setActivationInput(`${clean.slice(0, 5)}-${clean.slice(5, 10)}`);
    }
  };

  // Perform Activation Verification
  const handleActivate = async () => {
    if (activationLockoutSeconds > 0) {
      playTaptic('warning');
      setActivationError(`Too many failed attempts. Retry in ${activationLockoutSeconds}s`);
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
      // Pre-check activation lockout
      const actLock = await checkActivationLockoutStatus();
      if (actLock.isLocked) {
        setActivationLockoutSeconds(actLock.remainingSeconds);
        setActivationError(`Too many failed attempts. Locked for ${actLock.remainingSeconds}s`);
        setIsActivating(false);
        return;
      }

      const isValid = verifyActivationCode(activationInput, deviceCode);
      if (!isValid) {
        playTaptic('warning');
        const failStatus = await recordFailedActivationAttempt();
        if (failStatus.isNowLocked) {
          setActivationLockoutSeconds(failStatus.remainingSeconds);
          setActivationError(`Too many failed attempts. Locked for ${failStatus.remainingSeconds}s`);
        } else {
          setActivationError('Invalid activation code. Please check with Lucky.');
        }
        setIsActivating(false);
        return;
      }

      // Valid activation code!
      await resetActivationAttempts();
      await markDeviceActivated(activationInput);
      playTaptic('success');

      // Check if owner passcode has been configured
      const existingPinHash = await getSecureItem('owner_pin_hash');
      if (settings.isPasscodeEnabled === true && existingPinHash) {
        setScreenMode('passcode');
      } else {
        router.replace('/(tabs)');
      }
    } catch {
      playTaptic('warning');
      setActivationError('Activation failed. Please try again.');
    } finally {
      setIsActivating(false);
    }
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
      // Re-verify lockout status directly against SecureStore to prevent bypass
      const lockCheck = await checkLockoutStatus();
      if (lockCheck.isLocked) {
        setLockoutSeconds(lockCheck.remainingSeconds);
        setEnteredPin('');
        playTaptic('warning');
        return;
      }

      const storedHash = await getSecureItem('owner_pin_hash');
      if (!storedHash) {
        // Passcode enabled but no hash set; reset lockout and enter
        await resetFailedAttempts();
        playTaptic('success');
        router.replace('/(tabs)');
        return;
      }

      const enteredHash = hashPin(nextPin);
      const isValid = enteredHash === storedHash;

      if (isValid) {
        await resetFailedAttempts();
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

  // 1. Loading State
  if (screenMode === 'checking' || !isHydrated) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="small" color="#D4AF37" />
      </View>
    );
  }

  // 2. One-Time Device Activation Screen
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
              <View style={styles.logoBadge}>
                <Crown size={32} color="#D4AF37" strokeWidth={2.2} />
              </View>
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
                  (activationError || isActLocked) ? styles.activationInputError : null,
                ]}
                placeholder="XXXXX-XXXXX"
                placeholderTextColor="#A1A1AA"
                value={activationInput}
                onChangeText={handleActivationChange}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={11}
                keyboardType="ascii-capable"
                returnKeyType="done"
                editable={!isActLocked && !isActivating}
                onSubmitEditing={handleActivate}
              />
              {activationError ? (
                <Text style={styles.errorMessage}>{activationError}</Text>
              ) : isActLocked ? (
                <Text style={styles.errorMessage}>
                  Locked for security: Retry in {activationLockoutSeconds}s
                </Text>
              ) : null}
            </View>

            {/* Activate Action Button */}
            <ScalePressable
              style={[styles.activateButton, isActLocked && styles.activateButtonDisabled]}
              onPress={handleActivate}
              disabled={isActivating || isActLocked}
              haptic="medium"
            >
              {isActivating ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.activateButtonText}>Activate</Text>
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

  // 3. Owner Passcode Screen (If owner passcode is enabled and set)
  const isLocked = lockoutSeconds > 0;

  return (
    <SafeAreaView style={styles.passcodeSafeArea}>
      <View style={styles.passcodeContainer}>
        {/* Top Lock Icon & Gym Header */}
        <View style={styles.passcodeHeader}>
          <View style={[styles.lockBadge, isLocked && { backgroundColor: '#FEE2E2' }]}>
            {isLocked ? (
              <AlertTriangle size={24} color="#DC2626" strokeWidth={2.2} />
            ) : (
              <Lock size={24} color="#D4AF37" strokeWidth={2.2} />
            )}
          </View>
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
  logoBadge: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: '#FFFBF0',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#D4AF37',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.16,
        shadowRadius: 14,
      },
      android: {
        elevation: 3,
      },
    }),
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
  activateButtonDisabled: {
    opacity: 0.45,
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
  lockBadge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#FFFBF0',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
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
