import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Shield, ArrowRight, Cloud, Lock, Delete } from 'lucide-react-native';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from '../components/animated/ScalePressable';
import { useGym } from '../context/GymContext';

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
  const { settings } = useGym();
  const [screenMode, setScreenMode] = useState<'checking' | 'welcome' | 'passcode'>('checking');
  const [isActivating, setIsActivating] = useState(false);
  const [enteredPin, setEnteredPin] = useState('');
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const activated = await AsyncStorage.getItem(ACTIVATION_STORAGE_KEY);
        if (activated === 'true') {
          if (settings.isPasscodeEnabled === false) {
            router.replace('/(tabs)');
            return;
          }
          if (isMounted) {
            setScreenMode('passcode');
          }
          return;
        }
        if (isMounted) {
          setScreenMode('welcome');
        }
      } catch {
        if (isMounted) {
          setScreenMode('welcome');
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [router, settings.isPasscodeEnabled]);

  const handleActivate = async (mode: 'google' | 'skip') => {
    playTaptic('selection');
    setIsActivating(true);

    try {
      if (mode === 'google') {
        // Simulate quick 1-tap Google Drive / Cloud authorization
        await new Promise((res) => setTimeout(res, 600));
      }
      await AsyncStorage.setItem(ACTIVATION_STORAGE_KEY, 'true');
      playTaptic('success');
      router.replace('/(tabs)');
    } catch {
      Alert.alert('Activation Error', 'Could not complete device activation. Please try again.');
    } finally {
      setIsActivating(false);
    }
  };

  const handleKeyPress = (digit: string) => {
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
      const targetPin = settings.ownerPasscode || '1234';
      if (nextPin === targetPin) {
        playTaptic('success');
        setTimeout(() => {
          router.replace('/(tabs)');
        }, 150);
      } else {
        playTaptic('warning');
        setHasError(true);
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
    return (
      <SafeAreaView style={styles.passcodeSafeArea}>
        <View style={styles.passcodeContainer}>
          {/* Top Lock Icon & Gym Header */}
          <View style={styles.passcodeHeader}>
            <View style={styles.lockBadge}>
              <Lock size={26} color="#007AFF" strokeWidth={2.4} />
            </View>
            <Text style={styles.passcodeGymTitle}>{settings.gymName}</Text>
            <Text style={styles.passcodeInstruction}>
              {hasError ? 'Incorrect PIN, try again' : 'Enter 4-Digit Owner Passcode'}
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
                  ]}
                />
              );
            })}
          </View>

          {/* Numeric Keypad */}
          <View style={styles.keypadContainer}>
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

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Top Spacer / App Icon */}
        <View style={styles.iconContainer}>
          <View style={styles.appIconBox}>
            <Text style={styles.appIconText}>
              {settings.gymName
                .split(' ')
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase() || 'RG'}
            </Text>
          </View>
        </View>

        {/* Title & Subtitle */}
        <View style={styles.textContainer}>
          <Text style={styles.titleText}>Welcome to {settings.gymName}</Text>
          <Text style={styles.subtitleText}>
            Your member fees and records stay safe on this phone. Connect Google once to keep a backup.
          </Text>
        </View>

        {/* Google Connect Card */}
        <View style={styles.connectCard}>
          <ScalePressable
            style={styles.googleBtn}
            onPress={() => handleActivate('google')}
            disabled={isActivating}
            haptic="medium"
          >
            {isActivating ? (
              <ActivityIndicator size="small" color="#007AFF" />
            ) : (
              <>
                <View style={styles.cloudIconCircle}>
                  <Cloud size={18} color="#007AFF" strokeWidth={2.4} />
                </View>
                <Text style={styles.googleBtnText}>Connect Google for Backup</Text>
              </>
            )}
          </ScalePressable>
          <Text style={styles.optionalNote}>Optional — takes 10 seconds, only once.</Text>
        </View>

        {/* Skip Action */}
        <TouchableOpacity
          style={styles.skipBtn}
          onPress={() => handleActivate('skip')}
          disabled={isActivating}
          activeOpacity={0.7}
        >
          <Text style={styles.skipBtnText}>Skip for now</Text>
          <ArrowRight size={16} color="#007AFF" strokeWidth={2.4} />
        </TouchableOpacity>

        {/* Bottom Reassurance */}
        <View style={styles.footerRow}>
          <Shield size={15} color="#8E8E93" strokeWidth={2.2} />
          <Text style={styles.footerText}>Your data works offline. Backup is only a copy.</Text>
        </View>
      </View>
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
  container: {
    flex: 1,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
  },
  appIconBox: {
    width: 96,
    height: 96,
    borderRadius: 28,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
  },
  appIconText: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  textContainer: {
    alignItems: 'center',
    marginBottom: 36,
    paddingHorizontal: 16,
  },
  titleText: {
    fontSize: 27,
    fontWeight: '700',
    color: '#1C1C1E',
    textAlign: 'center',
    letterSpacing: -0.4,
    marginBottom: 12,
  },
  subtitleText: {
    fontSize: 15,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 320,
  },
  connectCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
    marginBottom: 20,
  },
  googleBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#F2F2F7',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  cloudIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E5F1FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleBtnText: {
    color: '#007AFF',
    fontSize: 15.5,
    fontWeight: '600',
  },
  optionalNote: {
    fontSize: 12,
    color: '#8E8E93',
    marginTop: 10,
    textAlign: 'center',
  },
  skipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginBottom: 40,
  },
  skipBtnText: {
    color: '#007AFF',
    fontSize: 15.5,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerText: {
    fontSize: 12.5,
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
