import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TextInput,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Shield, Lock, Delete, Dumbbell, MapPin, KeyRound, Check, AlertTriangle } from 'lucide-react-native';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from '../components/animated/ScalePressable';
import { useGym } from '../context/GymContext';
import {
  setSecureItem,
  getSecureItem,
  hashPin,
  checkLockoutStatus,
  recordFailedAttempt,
  resetFailedAttempts,
} from '../utils/secureStorage';

const ACTIVATION_STORAGE_KEY = '@royal_gym_activated_v1';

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

export default function Index() {
  const router = useRouter();
  const { settings, updateSettings } = useGym();
  const [screenMode, setScreenMode] = useState<'checking' | 'setup' | 'passcode'>('checking');
  const [isActivating, setIsActivating] = useState(false);
  const [enteredPin, setEnteredPin] = useState('');
  const [hasError, setHasError] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  // Setup form states for initial launch
  const [setupGymName, setSetupGymName] = useState(settings.gymName || 'Royal Gym');
  const [setupLocation, setSetupLocation] = useState(settings.location || 'Chandankiyari bokaro jharkhand');
  const [setupPasscode, setSetupPasscode] = useState(settings.ownerPasscode || '1234');

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const secActivated = await getSecureItem(ACTIVATION_STORAGE_KEY);
        const asyncActivated = await AsyncStorage.getItem(ACTIVATION_STORAGE_KEY);
        const isActivated =
          Platform.OS === 'web'
            ? secActivated === 'true' || asyncActivated === 'true'
            : secActivated === 'true';

        if (isActivated) {
          if (settings.isPasscodeEnabled === false) {
            router.replace('/(tabs)');
            return;
          }
          if (isMounted) {
            const lockStatus = await checkLockoutStatus();
            if (lockStatus.isLocked) {
              setLockoutSeconds(lockStatus.remainingSeconds);
            }
            setScreenMode('passcode');
          }
          return;
        }
        if (isMounted) {
          setScreenMode('setup');
        }
      } catch {
        if (isMounted) {
          setScreenMode('setup');
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [router, settings.isPasscodeEnabled]);

  // Lockout countdown timer
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const interval = setInterval(() => {
      setLockoutSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [lockoutSeconds]);

  const handleCompleteSetup = async () => {
    const cleanName = setupGymName.trim();
    const cleanLocation = setupLocation.trim();
    const cleanPin = setupPasscode.trim().replace(/[^0-9]/g, '');

    if (!cleanName) {
      Alert.alert('Required Field', 'Please enter your Gym Name.');
      return;
    }
    if (cleanPin.length !== 4) {
      Alert.alert('Invalid PIN', 'Please enter a 4-digit numeric Owner PIN.');
      return;
    }

    playTaptic('selection');
    setIsActivating(true);

    try {
      const pinHash = hashPin(cleanPin);
      await Promise.all([
        setSecureItem('owner_pin_hash', pinHash),
        setSecureItem(ACTIVATION_STORAGE_KEY, 'true'),
        AsyncStorage.setItem(ACTIVATION_STORAGE_KEY, 'true'),
      ]);

      updateSettings({
        gymName: cleanName,
        location: cleanLocation || 'Chandankiyari bokaro jharkhand',
        isPasscodeEnabled: true,
      });

      playTaptic('success');
      router.replace('/(tabs)');
    } catch {
      Alert.alert('Setup Error', 'Could not save initial gym configuration. Please try again.');
    } finally {
      setIsActivating(false);
    }
  };

  const handleKeyPress = async (digit: string) => {
    if (lockoutSeconds > 0) {
      playTaptic('warning');
      return;
    }

    if (digit === 'delete') {
      playTaptic('light');
      setEnteredPin((prev) => prev.slice(0, -1));
      setHasError(false);
      return;
    }

    if (!digit || enteredPin.length >= 4) {
      return;
    }

    playTaptic('light');
    const nextPin = enteredPin + digit;
    setEnteredPin(nextPin);
    setHasError(false);

    if (nextPin.length === 4) {
      const storedHash = await getSecureItem('owner_pin_hash');
      if (!storedHash) {
        // Missing PIN hash: do not allow default 1234 bypass
        playTaptic('warning');
        setHasError(true);
        Alert.alert(
          'Security Error',
          'Owner PIN hash is not initialized or missing. Please setup your profile.',
          [{ text: 'Setup Profile', onPress: () => setScreenMode('setup') }]
        );
        setEnteredPin('');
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
        setHasError(true);
        const failStatus = await recordFailedAttempt();
        if (failStatus.isNowLocked) {
          setLockoutSeconds(failStatus.remainingSeconds);
        }
        setTimeout(() => {
          setEnteredPin('');
          setHasError(false);
        }, 650);
      }
    }
  };

  if (screenMode === 'checking') {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="small" color="#007AFF" />
      </View>
    );
  }

  if (screenMode === 'passcode') {
    const isLocked = lockoutSeconds > 0;

    return (
      <SafeAreaView style={styles.passcodeSafeArea}>
        <View style={styles.passcodeContainer}>
          {/* Top Lock Icon & Gym Header */}
          <View style={styles.passcodeHeader}>
            <View style={[styles.lockBadge, isLocked && { backgroundColor: '#FEE2E2' }]}>
              {isLocked ? (
                <AlertTriangle size={26} color="#DC2626" strokeWidth={2.4} />
              ) : (
                <Lock size={26} color="#007AFF" strokeWidth={2.4} />
              )}
            </View>
            <Text style={styles.passcodeGymTitle}>{settings.gymName}</Text>
            <Text style={[styles.passcodeInstruction, isLocked && { color: '#DC2626', fontWeight: '700' }]}>
              {isLocked
                ? `Locked for security: Retry in ${lockoutSeconds}s`
                : hasError
                ? 'Incorrect PIN, try again'
                : 'Enter 4-Digit Owner Passcode'}
            </Text>
          </View>

          {/* 4 Dots Indicator */}
          <View style={styles.dotsRow}>
            {[0, 1, 2, 3].map((index) => {
              const isFilled = enteredPin.length > index;
              return (
                <View
                  key={index}
                  style={[
                    styles.pinDot,
                    isFilled && styles.pinDotFilled,
                    hasError && styles.pinDotError,
                    isLocked && { borderColor: '#FCA5A5' },
                  ]}
                />
              );
            })}
          </View>

          {/* Numeric Keypad */}
          <View style={[styles.keypadContainer, isLocked && { opacity: 0.4 }]}>
            {KEYPAD_ROWS.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.keypadRow}>
                {row.map((btn, colIndex) => {
                  if (!btn.digit && btn.digit !== '0') {
                    return <View key={colIndex} style={styles.keypadEmptyKey} />;
                  }

                  if (btn.digit === 'delete') {
                    return (
                      <ScalePressable
                        key={colIndex}
                        style={styles.keypadKeyAction}
                        onPress={() => handleKeyPress('delete')}
                        disabled={isLocked}
                        haptic="light"
                      >
                        <Delete size={24} color="#1C1C1E" strokeWidth={2.2} />
                      </ScalePressable>
                    );
                  }

                  return (
                    <ScalePressable
                      key={colIndex}
                      style={styles.keypadKey}
                      onPress={() => handleKeyPress(btn.digit)}
                      disabled={isLocked}
                      haptic="light"
                    >
                      <Text style={styles.keyNumberText}>{btn.digit}</Text>
                      {btn.letters ? (
                        <Text style={styles.keyLettersText}>{btn.letters}</Text>
                      ) : null}
                    </ScalePressable>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Passcode Reminder Note */}
          <Text style={styles.passcodeFootnote}>
            Default PIN is 1234 • Managed in Settings
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // Initial Onboarding Setup Screen (No fake bypass)
  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContainer}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Logo */}
          <View style={styles.iconContainer}>
            <View style={styles.appIconBox}>
              <Dumbbell size={40} color="#FFFFFF" strokeWidth={2.2} />
            </View>
          </View>

          {/* Title & Subtitle */}
          <View style={styles.textContainer}>
            <Text style={styles.titleText}>Setup {setupGymName}</Text>
            <Text style={styles.subtitleText}>
              Set up your gym profile and owner security PIN for this phone.
            </Text>
          </View>

          {/* Setup Form Card */}
          <View style={styles.setupCard}>
            {/* Gym Name Input */}
            <View style={styles.fieldGroup}>
              <View style={styles.fieldLabelRow}>
                <Dumbbell size={14} color="#007AFF" strokeWidth={2.2} />
                <Text style={styles.fieldLabel}>GYM NAME</Text>
              </View>
              <TextInput
                style={styles.inputField}
                value={setupGymName}
                onChangeText={setSetupGymName}
                placeholder="e.g. Royal Gym"
                placeholderTextColor="#94A3B8"
              />
            </View>

            {/* Gym Location Input */}
            <View style={styles.fieldGroup}>
              <View style={styles.fieldLabelRow}>
                <MapPin size={14} color="#007AFF" strokeWidth={2.2} />
                <Text style={styles.fieldLabel}>LOCATION</Text>
              </View>
              <TextInput
                style={styles.inputField}
                value={setupLocation}
                onChangeText={setSetupLocation}
                placeholder="e.g. Chandankiyari bokaro jharkhand"
                placeholderTextColor="#94A3B8"
              />
            </View>

            {/* 4-Digit Owner Passcode */}
            <View style={styles.fieldGroup}>
              <View style={styles.fieldLabelRow}>
                <KeyRound size={14} color="#007AFF" strokeWidth={2.2} />
                <Text style={styles.fieldLabel}>4-DIGIT OWNER PIN</Text>
              </View>
              <TextInput
                style={[
                  styles.inputField,
                  {
                    fontSize: 20,
                    fontWeight: '700',
                    letterSpacing: 6,
                    textAlign: 'center',
                  },
                ]}
                value={setupPasscode}
                onChangeText={(t) => setSetupPasscode(t.replace(/[^0-9]/g, '').slice(0, 4))}
                placeholder="1234"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                maxLength={4}
                secureTextEntry
              />
              <Text style={styles.pinHint}>Protects your payment records &amp; ledger access</Text>
            </View>

            {/* Activate Action Button */}
            <ScalePressable
              style={styles.activateBtn}
              onPress={handleCompleteSetup}
              disabled={isActivating}
              haptic="success"
            >
              {isActivating ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Check size={18} color="#FFFFFF" strokeWidth={2.5} />
                  <Text style={styles.activateBtnText}>Activate &amp; Open Gym</Text>
                </>
              )}
            </ScalePressable>
          </View>

          {/* Bottom Reassurance */}
          <View style={styles.footerRow}>
            <Shield size={14} color="#8E8E93" strokeWidth={2.2} />
            <Text style={styles.footerText}>Secure Storage • Data stays strictly on this device</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F2F2F7',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#F2F2F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContainer: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  appIconBox: {
    width: 84,
    height: 84,
    borderRadius: 24,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 6,
  },
  textContainer: {
    alignItems: 'center',
    marginBottom: 26,
    paddingHorizontal: 16,
  },
  titleText: {
    fontSize: 26,
    fontWeight: '700',
    color: '#1C1C1E',
    textAlign: 'center',
    letterSpacing: -0.4,
    marginBottom: 8,
  },
  subtitleText: {
    fontSize: 14.5,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 320,
  },
  setupCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
    marginBottom: 24,
  },
  fieldGroup: {
    marginBottom: 16,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#64748B',
  },
  inputField: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: '#0F172A',
  },
  pinHint: {
    fontSize: 11.5,
    color: '#94A3B8',
    marginTop: 4,
    textAlign: 'center',
  },
  activateBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#007AFF',
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 8,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 3,
  },
  activateBtnText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerText: {
    fontSize: 12,
    color: '#8E8E93',
  },

  /* Passcode Lock Screen Styles */
  passcodeSafeArea: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  passcodeContainer: {
    flex: 1,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 24,
  },
  passcodeHeader: {
    alignItems: 'center',
    marginTop: 12,
  },
  lockBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EBF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  passcodeGymTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  passcodeInstruction: {
    fontSize: 14.5,
    fontWeight: '500',
    color: '#64748B',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    marginVertical: 18,
  },
  pinDot: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    backgroundColor: 'transparent',
  },
  pinDotFilled: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  pinDotError: {
    backgroundColor: '#EF4444',
    borderColor: '#EF4444',
  },
  keypadContainer: {
    width: '100%',
    maxWidth: 300,
    gap: 16,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  keypadKey: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  keypadKeyAction: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keypadEmptyKey: {
    width: 72,
    height: 72,
  },
  keyNumberText: {
    fontSize: 27,
    fontWeight: '500',
    color: '#0F172A',
  },
  keyLettersText: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.2,
    color: '#94A3B8',
    marginTop: -2,
  },
  passcodeFootnote: {
    fontSize: 12.5,
    color: '#94A3B8',
    textAlign: 'center',
    marginBottom: 6,
  },
});
