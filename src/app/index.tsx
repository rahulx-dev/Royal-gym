import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { copyText } from '../utils/clipboard';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { ShieldCheck, Copy, Check, Lock } from 'lucide-react-native';
import { playTaptic } from '../utils/haptics';
import { useGym } from '../context/GymContext';
import { GlassScreenBackdrop } from '../components/GlassScreenBackdrop';
import { RoyalCrestLogo } from '../components/GlassIconBadge';
import { ScalePressable } from '../components/animated/ScalePressable';
import { Fonts } from '../constants/typography';
import { GlassPrimaryButton, GlassSurface } from '../constants/glass';
import {
  getDeviceCode,
  isDeviceActivated,
  verifyActivationCode,
  markDeviceActivated,
} from '../utils/activation';

export default function RootIndex() {
  const reducedMotion = useReducedMotion();
  const { isHydrated, setSessionUnlocked } = useGym();
  const activateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [deviceCode, setDeviceCode] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const isCopied = copyStatus === 'copied';

  useEffect(() => {
    let isMounted = true;
    if (!isHydrated) return;

    (async () => {
      try {
        const activated = await isDeviceActivated();
        if (activated) {
          if (isMounted) {
            setSessionUnlocked(true);
          }
          return;
        }

        const code = await getDeviceCode();
        if (isMounted) {
          setDeviceCode(code);
          setCheckingStatus(false);
        }
      } catch {
        if (isMounted) {
          setCheckingStatus(false);
        }
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [isHydrated, setSessionUnlocked, retryCount]);

  useEffect(() => {
    return () => {
      if (activateTimerRef.current) clearTimeout(activateTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyDeviceCode = async () => {
    if (!deviceCode) return;
    playTaptic('selection');
    const copied = await copyText(deviceCode);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopyStatus(copied ? 'copied' : 'failed');
    if (copied) copyTimerRef.current = setTimeout(() => setCopyStatus('idle'), 2500);
  };

  const handleActivate = async () => {
    if (isActivating || !deviceCode) return;
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setErrorMessage('Please enter your license activation key.');
      playTaptic('warning');
      return;
    }

    setIsActivating(true);
    setErrorMessage('');
    playTaptic('light');

    if (activateTimerRef.current) clearTimeout(activateTimerRef.current);
    // Small delay for tactile UX response
    activateTimerRef.current = setTimeout(async () => {
      const isValid = verifyActivationCode(trimmed, deviceCode);
      if (isValid) {
        try {
          await markDeviceActivated(trimmed);
          playTaptic('success');
          setSessionUnlocked(true);
        } catch {
          setIsActivating(false);
          setErrorMessage('Storage error: Could not persist activation key. Please check storage permissions.');
          playTaptic('error');
        }
      } else {
        setIsActivating(false);
        setErrorMessage('Invalid activation key for this device. Please check and try again.');
        playTaptic('error');
      }
    }, 400);
  };

  if (checkingStatus || !isHydrated) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#0066FF" />
      </View>
    );
  }

  if (!deviceCode) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <GlassScreenBackdrop />
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <Text style={styles.description} accessibilityRole="alert">
            Could not load your device code. Check device storage and try again.
          </Text>
          <ScalePressable
            style={[styles.activateBtn, { marginTop: 18 }]}
            accessibilityRole="button"
            onPress={() => {
              setCheckingStatus(true);
              setRetryCount(count => count + 1);
            }}
          >
            <Text style={styles.activateBtnText}>Try again</Text>
          </ScalePressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <GlassScreenBackdrop />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View
            entering={reducedMotion ? undefined : FadeInDown.duration(300)}
          >
            {/* Logo & Header */}
            <View style={styles.header}>
              <RoyalCrestLogo mode="dumbbell" size={62} showCrownSeal style={{ marginBottom: 14 }} />
              <Text style={styles.brandTitle}>Royal Gym</Text>
              <View style={styles.subtitlePill}>
                <Text style={styles.brandSubtitle}>DEVICE LICENSE ACTIVATION</Text>
              </View>
              <Text style={styles.description}>
                Enter your one-time offline activation key to unlock this device.
              </Text>
            </View>

            {/* Device ID Display Card */}
            <View style={styles.codeCard}>
              <View style={styles.codeHeaderRow}>
                <View style={styles.codeLabelGroup}>
                  <Lock size={13} color="#64748B" strokeWidth={2.2} />
                  <Text style={styles.codeLabel}>YOUR DEVICE CODE</Text>
                </View>
                <ScalePressable
                  style={styles.copyTarget}
                  accessibilityRole="button"
                  accessibilityLabel="Copy device code"
                  onPress={handleCopyDeviceCode}
                  scaleTo={0.95}
                  haptic="none"
                >
                  <View style={[styles.copyBtn, isCopied && styles.copyBtnSuccess]}>
                    {isCopied ? (
                      <>
                        <Check size={13} color="#15803D" strokeWidth={2.5} />
                        <Text style={styles.copyBtnTextSuccess}>Copied</Text>
                      </>
                    ) : (
                      <>
                        <Copy size={13} color="#1E293B" strokeWidth={2.2} />
                        <Text style={styles.copyBtnText}>Copy</Text>
                      </>
                    )}
                  </View>
                </ScalePressable>
              </View>

              <Text style={styles.codeText} selectable>
                {deviceCode}
              </Text>
              <Text style={styles.codeHelpText} accessibilityLiveRegion="polite">
                {copyStatus === 'failed'
                  ? 'Copy failed. Select the device code above to copy it manually.'
                  : 'Share this 8-character code with your administrator to receive your key.'}
              </Text>
            </View>

            {/* Activation Key Input */}
            <View style={styles.inputSection}>
              <Text style={styles.inputLabel}>ENTER ACTIVATION KEY</Text>
              <TextInput
                style={[styles.textInput, Boolean(errorMessage) && styles.inputError]}
                accessibilityLabel="Enter activation key"
                placeholder="XXXXX-XXXXX"
                placeholderTextColor="#94A3B8"
                value={keyInput}
                onChangeText={(text) => {
                  setKeyInput(text.toUpperCase());
                  if (errorMessage) setErrorMessage('');
                }}
                autoCapitalize="characters"
                autoCorrect={false}
                spellCheck={false}
                returnKeyType="done"
                onSubmitEditing={handleActivate}
              />
              {Boolean(errorMessage) && (
                <Text style={styles.errorText}>{errorMessage}</Text>
              )}
            </View>

            {/* Activate Button */}
            <ScalePressable
              style={[styles.activateBtn, isActivating && styles.btnDisabled]}
              accessibilityRole="button"
              onPress={handleActivate}
              disabled={isActivating}
              scaleTo={0.97}
              haptic="none"
            >
              {isActivating ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <View style={styles.btnContent}>
                  <ShieldCheck size={18} color="#FFFFFF" strokeWidth={2.3} />
                  <Text style={styles.activateBtnText}>Activate App</Text>
                </View>
              )}
            </ScalePressable>

            <View style={styles.footerHelp}>
              <Text style={styles.footerText}>
                100% Offline • Works without internet connection
              </Text>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: '#EEF3FB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  safeArea: {
    flex: 1,
    backgroundColor: '#EEF3FB',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 28,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  brandTitle: {
    fontSize: 28,
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.6,
    color: '#0F172A',
    marginBottom: 8,
  },
  subtitlePill: {
    backgroundColor: 'rgba(0, 102, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(0, 102, 255, 0.16)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  brandSubtitle: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: '#0066FF',
    letterSpacing: 0.9,
  },
  description: {
    fontSize: 13.5,
    fontFamily: Fonts.regular,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 290,
  },
  codeCard: {
    ...GlassSurface,
    borderRadius: 24,
    padding: 20,
    marginBottom: 20,
  },
  codeHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  codeLabelGroup: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  codeLabel: {
    flexShrink: 1,
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: '#64748B',
    letterSpacing: 1,
  },
  copyTarget: {
    minHeight: 44,
    marginVertical: -8,
    justifyContent: 'center',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  copyBtnSuccess: {
    backgroundColor: '#DCFCE7',
    borderColor: '#BBF7D0',
  },
  copyBtnText: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: '#1E293B',
  },
  copyBtnTextSuccess: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: '#15803D',
  },
  codeText: {
    fontSize: 27,
    fontFamily: Fonts.extraBold,
    letterSpacing: 3,
    color: '#0F172A',
    fontVariant: ['tabular-nums'],
    marginBottom: 8,
  },
  codeHelpText: {
    fontSize: 12.5,
    fontFamily: Fonts.regular,
    color: '#64748B',
    lineHeight: 17,
  },
  inputSection: {
    marginBottom: 18,
  },
  inputLabel: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: '#475569',
    letterSpacing: 1.1,
    marginBottom: 8,
    marginLeft: 2,
  },
  textInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    paddingHorizontal: 16,
    height: 54,
    fontSize: 18,
    fontFamily: Fonts.bold,
    letterSpacing: 2.4,
    color: '#0F172A',
    textAlign: 'center',
  },
  inputError: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  errorText: {
    marginTop: 6,
    fontSize: 12,
    fontFamily: Fonts.medium,
    color: '#EF4444',
    textAlign: 'center',
  },
  activateBtn: {
    ...GlassPrimaryButton,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  btnDisabled: {
    opacity: 0.7,
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  activateBtnText: {
    fontSize: 15,
    fontFamily: Fonts.bold,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  footerHelp: {
    alignItems: 'center',
  },
  footerText: {
    fontSize: 12,
    color: '#94A3B8',
    fontFamily: Fonts.medium,
  },
});
