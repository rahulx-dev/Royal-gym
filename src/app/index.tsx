import React, { useState, useEffect } from 'react';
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
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { ShieldCheck, Copy, Check, Lock } from 'lucide-react-native';
import { playTaptic } from '../utils/haptics';
import { useGym } from '../context/GymContext';
import {
  getDeviceCode,
  isDeviceActivated,
  verifyActivationCode,
  markDeviceActivated,
} from '../utils/activation';

export default function RootIndex() {
  const router = useRouter();
  const { isHydrated, setSessionUnlocked, members } = useGym();

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [deviceCode, setDeviceCode] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    let isMounted = true;
    if (!isHydrated) return;

    (async () => {
      try {
        const isWeb = Platform.OS === 'web';
        const activated = isWeb || (await isDeviceActivated());
        if (activated) {
          if (isMounted) {
            setSessionUnlocked(true);
            router.replace('/(tabs)');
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
  }, [isHydrated, router, setSessionUnlocked, members]);

  const handleCopyDeviceCode = async () => {
    if (!deviceCode) return;
    playTaptic('selection');
    await Clipboard.setStringAsync(deviceCode);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2500);
  };

  const handleActivate = async () => {
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setErrorMessage('Please enter your license activation key.');
      playTaptic('warning');
      return;
    }

    setIsActivating(true);
    setErrorMessage('');
    playTaptic('light');

    // Small delay for tactile UX response
    setTimeout(async () => {
      const isValid = verifyActivationCode(trimmed, deviceCode);
      if (isValid) {
        try {
          await markDeviceActivated(trimmed);
          playTaptic('success');
          setSessionUnlocked(true);
          router.replace('/(tabs)');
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
        <ActivityIndicator size="large" color="#B38A38" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Logo & Header */}
          <View style={styles.header}>
            <Image
              source={require('../../assets/images/icon.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.brandTitle}>ROYAL GYM</Text>
            <Text style={styles.brandSubtitle}>Device License Activation</Text>
            <Text style={styles.description}>
              This copy of Royal Gym requires a one-time offline activation key to unlock on this device.
            </Text>
          </View>

          {/* Device ID Display Card */}
          <View style={styles.codeCard}>
            <View style={styles.codeHeaderRow}>
              <View style={styles.codeLabelGroup}>
                <Lock size={14} color="#8E8E93" strokeWidth={2.2} />
                <Text style={styles.codeLabel}>YOUR DEVICE CODE</Text>
              </View>
              <TouchableOpacity
                style={[styles.copyBtn, isCopied && styles.copyBtnSuccess]}
                onPress={handleCopyDeviceCode}
                activeOpacity={0.7}
              >
                {isCopied ? (
                  <>
                    <Check size={14} color="#10B981" strokeWidth={2.4} />
                    <Text style={styles.copyBtnTextSuccess}>Copied</Text>
                  </>
                ) : (
                  <>
                    <Copy size={14} color="#1C1C1E" strokeWidth={2.2} />
                    <Text style={styles.copyBtnText}>Copy</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            <Text style={styles.codeText}>{deviceCode || '••••-••••'}</Text>
            <Text style={styles.codeHelpText}>
              Share this 8-character code with your administrator to receive your offline key.
            </Text>
          </View>

          {/* Activation Key Input */}
          <View style={styles.inputSection}>
            <Text style={styles.inputLabel}>ENTER ACTIVATION KEY</Text>
            <TextInput
              style={[styles.textInput, Boolean(errorMessage) && styles.inputError]}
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
          <TouchableOpacity
            style={[styles.activateBtn, isActivating && styles.btnDisabled]}
            onPress={handleActivate}
            disabled={isActivating}
            activeOpacity={0.85}
          >
            {isActivating ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <View style={styles.btnContent}>
                <ShieldCheck size={18} color="#FFFFFF" strokeWidth={2.4} />
                <Text style={styles.activateBtnText}>Activate App</Text>
              </View>
            )}
          </TouchableOpacity>

          <View style={styles.footerHelp}>
            <Text style={styles.footerText}>
              100% Offline • Works without internet connection
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: '#F8F9FA',
    justifyContent: 'center',
    alignItems: 'center',
  },
  safeArea: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 32,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 28,
  },
  logo: {
    width: 84,
    height: 84,
    borderRadius: 20,
    marginBottom: 16,
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: '#111827',
    marginBottom: 4,
  },
  brandSubtitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#B38A38',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  description: {
    fontSize: 13,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 290,
  },
  codeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 22,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.04,
        shadowRadius: 12,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  codeHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  codeLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  codeLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 1.2,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  copyBtnSuccess: {
    backgroundColor: '#DCFCE7',
  },
  copyBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E293B',
  },
  copyBtnTextSuccess: {
    fontSize: 12,
    fontWeight: '600',
    color: '#16A34A',
  },
  codeText: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 3,
    color: '#0F172A',
    fontVariant: ['tabular-nums'],
    marginBottom: 8,
  },
  codeHelpText: {
    fontSize: 12,
    color: '#94A3B8',
    lineHeight: 16,
  },
  inputSection: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  textInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 2,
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
    fontWeight: '500',
    color: '#EF4444',
    textAlign: 'center',
  },
  activateBtn: {
    backgroundColor: '#0F172A',
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 10,
      },
      android: {
        elevation: 3,
      },
    }),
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
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  footerHelp: {
    alignItems: 'center',
  },
  footerText: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '500',
  },
});
