import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Image,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
  Pressable,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Cloud, Camera, RefreshCw, X, ShieldCheck, Crown } from 'lucide-react-native';
import { GoogleAuthUser } from '../types';
import { ScalePressable } from './animated/ScalePressable';
import { playTaptic } from '../utils/haptics';
import { promptNativeGoogleSignIn } from '../services/nativeGoogleAuth';

// Load official Royal Gym logo asset
const ROYAL_GYM_LOGO = require('../../assets/images/royal-gym-logo.png');

export interface GoogleAuthModalProps {
  /**
   * 'screen' renders full-screen for 1-time launch onboarding in `src/app/index.tsx`.
   * 'modal' renders as a slide-up iOS sheet when opened from `src/app/(tabs)/settings.tsx`.
   */
  mode?: 'screen' | 'modal';
  visible?: boolean;
  onClose?: () => void;
  onGoogleLogin: (user: GoogleAuthUser) => Promise<void>;
  onSkipOffline?: () => Promise<void>;
  defaultGymName?: string;
}

/**
 * Authentic 4-Color Google 'G' Vector Logo
 */
const GoogleGIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 48 48">
    <Path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <Path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <Path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <Path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </Svg>
);

export const GoogleAuthModal: React.FC<GoogleAuthModalProps> = ({
  mode = 'screen',
  visible = true,
  onClose,
  onGoogleLogin,
  onSkipOffline,
  defaultGymName = 'Royal Gym',
}) => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showEmailPrompt, setShowEmailPrompt] = useState(false);
  const [emailInput, setEmailInput] = useState('royalgym.bokaro@gmail.com');
  const [nameInput, setNameInput] = useState(`${defaultGymName} Owner`);
  const [errorText, setErrorText] = useState('');
  const [logoFailed, setLogoFailed] = useState(false);

  const handleContinueWithGoogle = async () => {
    playTaptic('medium');
    setErrorText('');

    if (showEmailPrompt) {
      const trimmedEmail = emailInput.trim().toLowerCase();
      const trimmedName = nameInput.trim() || `${defaultGymName} Owner`;

      if (!trimmedEmail || !trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
        playTaptic('warning');
        setErrorText('Please enter a valid Google email address.');
        return;
      }

      setIsSubmitting(true);
      try {
        await onGoogleLogin({
          email: trimmedEmail,
          name: trimmedName,
        });
        playTaptic('success');
        if (mode === 'modal' && onClose) {
          onClose();
        }
      } catch {
        playTaptic('warning');
        setErrorText('Could not sign in right now. Please try again.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Official Native Android Google Account Picker Dialog + Firebase Auth exchange
    setIsSubmitting(true);
    try {
      const result = await promptNativeGoogleSignIn();
      if (result.success && result.user) {
        await onGoogleLogin(result.user);
        playTaptic('success');
        if (mode === 'modal' && onClose) {
          onClose();
        }
      } else if (result.cancelled) {
        // User dismissed the account picker dialog
      } else if (result.error) {
        playTaptic('warning');
        setErrorText(result.error);
      }
    } catch (err: unknown) {
      playTaptic('warning');
      const message = err instanceof Error ? err.message : 'Google Sign-In was interrupted.';
      setErrorText(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSkipPress = async () => {
    playTaptic('light');
    if (onSkipOffline) {
      await onSkipOffline();
    }
    if (mode === 'modal' && onClose) {
      onClose();
    }
  };

  // Fix Issue 4.3: Only allow manual email override in __DEV__ or Web preview
  const allowManualDevFallback = __DEV__ || Platform.OS === 'web';

  const renderCardContent = () => (
    <View style={[styles.cardContainer, mode === 'modal' && styles.cardContainerModal]}>
      {mode === 'modal' && onClose && (
        <TouchableOpacity
          style={styles.closeIconButton}
          onPress={() => {
            playTaptic('light');
            onClose();
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <X size={20} color="#6B7280" strokeWidth={2.2} />
        </TouchableOpacity>
      )}

      {/* Centered Royal Gym Logo (88x88 rounded) */}
      <View style={styles.logoSection}>
        <View style={styles.logoFrame}>
          {!logoFailed ? (
            <Image
              source={ROYAL_GYM_LOGO}
              style={styles.logoImage}
              resizeMode="cover"
              onError={() => setLogoFailed(true)}
            />
          ) : (
            <View style={styles.logoFallback}>
              <Crown size={38} color="#C5A059" strokeWidth={2.2} />
            </View>
          )}
        </View>

        <View style={styles.securityPill}>
          <ShieldCheck size={13} color="#C5A059" strokeWidth={2.4} />
          <Text style={styles.securityPillText}>ROYAL GYM CLOUD</Text>
        </View>

        <Text style={styles.title}>Connect Gym Cloud</Text>
        <Text style={styles.subtitle}>
          Backup your members, payments, and photos securely to Google Cloud.
        </Text>
      </View>

      {/* 3 Clean Value Props */}
      <View style={styles.valuePropsBox}>
        <View style={styles.valuePropRow}>
          <View style={[styles.valuePropIconWrap, { backgroundColor: '#EFF6FF' }]}>
            <Cloud size={18} color="#2563EB" strokeWidth={2.2} />
          </View>
          <View style={styles.valuePropTextWrap}>
            <Text style={styles.valuePropTitle}>Automatic Cloud Backup</Text>
            <Text style={styles.valuePropSub}>
              Continuous sync for member records and payments
            </Text>
          </View>
        </View>

        <View style={styles.valuePropDivider} />

        <View style={styles.valuePropRow}>
          <View style={[styles.valuePropIconWrap, { backgroundColor: '#FFFBEB' }]}>
            <Camera size={18} color="#C5A059" strokeWidth={2.2} />
          </View>
          <View style={styles.valuePropTextWrap}>
            <Text style={styles.valuePropTitle}>Member Photos</Text>
            <Text style={styles.valuePropSub}>
              Safely preserved in your cloud database
            </Text>
          </View>
        </View>

        <View style={styles.valuePropDivider} />

        <View style={styles.valuePropRow}>
          <View style={[styles.valuePropIconWrap, { backgroundColor: '#ECFDF5' }]}>
            <RefreshCw size={18} color="#10B981" strokeWidth={2.2} />
          </View>
          <View style={styles.valuePropTextWrap}>
            <Text style={styles.valuePropTitle}>1-Tap Phone Recovery</Text>
            <Text style={styles.valuePropSub}>
              Restore all data instantly on any new phone
            </Text>
          </View>
        </View>
      </View>

      {/* Google Account Input Sheet (Dev / Web Preview Fallback Only) */}
      {allowManualDevFallback && showEmailPrompt && (
        <View style={styles.googleAccountForm}>
          <Text style={styles.inputLabel}>GOOGLE ACCOUNT EMAIL</Text>
          <TextInput
            style={styles.textInput}
            value={emailInput}
            onChangeText={(text) => {
              setEmailInput(text);
              setErrorText('');
            }}
            placeholder="yourgym@gmail.com"
            placeholderTextColor="#9CA3AF"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={[styles.inputLabel, { marginTop: 10 }]}>ACCOUNT DISPLAY NAME</Text>
          <TextInput
            style={styles.textInput}
            value={nameInput}
            onChangeText={setNameInput}
            placeholder="Royal Gym Owner"
            placeholderTextColor="#9CA3AF"
            autoCapitalize="words"
          />

          {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
        </View>
      )}

      {!showEmailPrompt && errorText ? (
        <View style={{ marginBottom: 12, paddingHorizontal: 4 }}>
          <Text style={styles.errorText}>{errorText}</Text>
          {allowManualDevFallback && (
            <TouchableOpacity
              style={{ marginTop: 6, alignSelf: 'center' }}
              onPress={() => {
                setShowEmailPrompt(true);
                setErrorText('');
              }}
            >
              <Text style={{ fontSize: 13, color: '#C5A059', fontWeight: '600' }}>
                Or enter test email manually →
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {/* Primary Action Button: Continue with Google */}
      <ScalePressable
        style={styles.googleButton}
        onPress={handleContinueWithGoogle}
        disabled={isSubmitting}
        haptic="medium"
      >
        {isSubmitting ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <View style={styles.googleButtonInner}>
            <View style={styles.googleGChip}>
              <GoogleGIcon size={18} />
            </View>
            <Text style={styles.googleButtonText}>
              {showEmailPrompt ? 'Confirm & Connect Google' : 'Continue with Google'}
            </Text>
          </View>
        )}
      </ScalePressable>

      {/* Secondary Action Link: Continue without Login */}
      <TouchableOpacity
        style={styles.skipButton}
        onPress={handleSkipPress}
        disabled={isSubmitting}
        activeOpacity={0.7}
      >
        <Text style={styles.skipPrimaryText}>Continue without Login</Text>
        <Text style={styles.skipSecondaryText}>Skip for now • Use 100% Offline</Text>
      </TouchableOpacity>
    </View>
  );

  if (mode === 'modal') {
    return (
      <Modal
        visible={visible}
        animationType="slide"
        transparent
        onRequestClose={onClose}
      >
        <KeyboardAvoidingView
          style={styles.modalKeyboardAvoid}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable style={styles.modalBackdrop} onPress={onClose}>
            <Pressable style={styles.modalSheetWrap} onPress={(e) => e.stopPropagation()}>
              <View style={styles.sheetHandle} />
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: 16 }}
              >
                {renderCardContent()}
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    );
  }

  // Full-Screen Onboarding Mode (`src/app/index.tsx`)
  return (
    <KeyboardAvoidingView
      style={styles.screenWrapper}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.screenScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {renderCardContent()}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  screenScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 28,
  },
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    paddingHorizontal: 22,
    paddingVertical: 28,
    borderWidth: 1,
    borderColor: 'rgba(197, 160, 89, 0.22)',
    ...Platform.select({
      ios: {
        shadowColor: '#111827',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.06,
        shadowRadius: 24,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  cardContainerModal: {
    borderWidth: 0,
    paddingHorizontal: 6,
    paddingVertical: 8,
    shadowOpacity: 0,
    elevation: 0,
  },
  closeIconButton: {
    position: 'absolute',
    top: 4,
    right: 6,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  logoSection: {
    alignItems: 'center',
    marginBottom: 22,
  },
  logoFrame: {
    width: 88,
    height: 88,
    borderRadius: 24,
    backgroundColor: '#FFFBF0',
    borderWidth: 2,
    borderColor: 'rgba(197, 160, 89, 0.4)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#C5A059',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.2,
        shadowRadius: 14,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  logoImage: {
    width: 88,
    height: 88,
    borderRadius: 22,
  },
  logoFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFBF0',
  },
  securityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: 'rgba(197, 160, 89, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 10,
  },
  securityPillText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: '#B48A3E',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#111827',
    letterSpacing: -0.5,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 8,
  },
  valuePropsBox: {
    backgroundColor: '#F8F9FA',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 20,
  },
  valuePropRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  valuePropIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valuePropTextWrap: {
    flex: 1,
  },
  valuePropTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 2,
  },
  valuePropSub: {
    fontSize: 12,
    color: '#6B7280',
    lineHeight: 16,
  },
  valuePropDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E7EB',
    marginVertical: 12,
    marginLeft: 52,
  },
  googleAccountForm: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#475569',
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    fontWeight: '500',
    color: '#111827',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#DC2626',
    marginTop: 8,
  },
  googleButton: {
    backgroundColor: '#111827',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#111827',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.16,
        shadowRadius: 12,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  googleButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  googleGChip: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleButtonText: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  skipButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
  },
  skipPrimaryText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#374151',
    marginBottom: 2,
  },
  skipSecondaryText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#9CA3AF',
  },
  modalKeyboardAvoid: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheetWrap: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 28,
    maxHeight: '92%',
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    alignSelf: 'center',
    marginBottom: 10,
  },
});