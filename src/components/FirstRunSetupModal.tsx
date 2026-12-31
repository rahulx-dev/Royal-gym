import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Dumbbell, MapPin, Phone, IndianRupee, Sparkles, Check } from 'lucide-react-native';
import { Colors } from '../constants/colors';
import { useGym } from '../context/GymContext';
import {
  cleanPhoneNumber,
  getStandardIndian10Digit,
  isValidIndianPhone,
  parseMoneyInput,
  sanitizeMoneyInputText,
} from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { RoyalAlertDialog } from './RoyalActionSheet';
import { Fonts } from '../constants/typography';
import { GlassGoldButton, GlassSurface } from '../constants/glass';

const STORAGE_KEY_SETUP_ONBOARDING_DONE = '@royal_gym_setup_onboarding_done';

export const FirstRunSetupModal: React.FC = () => {
  const { settings, updateSettings, isHydrated, members } = useGym();
  const [visible, setVisible] = useState(false);

  const [gymName, setGymName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [monthlyFee, setMonthlyFee] = useState('');
  const [admissionFee, setAdmissionFee] = useState('');
  const [alertDialog, setAlertDialog] = useState({ visible: false, title: '', message: '' });

  useEffect(() => {
    if (!isHydrated) return;
    let isMounted = true;
    (async () => {
      try {
        const done = await AsyncStorage.getItem(STORAGE_KEY_SETUP_ONBOARDING_DONE);
        const hasConfiguredProfile = Boolean(settings.gymName && settings.gymName.trim());
        // Show only on first run if not previously done, fresh directory, and no existing profile
        if (!done && members.length === 0 && !hasConfiguredProfile && isMounted) {
          setGymName('');
          setPhone('');
          setAddress('');
          setMonthlyFee('');
          setAdmissionFee('');
          setVisible(true);
        } else if ((members.length > 0 || hasConfiguredProfile) && isMounted) {
          setVisible(false);
        }
      } catch {
        // Ignore read errors
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [isHydrated, members.length, settings.gymName]);

  const handleSave = async () => {
    const trimmedMonthly = monthlyFee.trim();
    const parsedMonthly =
      trimmedMonthly === ''
        ? 500
        : parseMoneyInput(trimmedMonthly, { allowZero: true });
    if (parsedMonthly === null) {
      playTaptic('warning');
      setAlertDialog({
        visible: true,
        title: 'Invalid Monthly Fee',
        message: 'Enter a valid monthly fee between ₹0 and ₹1,00,00,000.',
      });
      return;
    }
    const trimmedAdm = admissionFee.trim();
    const parsedAdm =
      trimmedAdm === ''
        ? 0
        : parseMoneyInput(trimmedAdm, { allowZero: true });
    if (parsedAdm === null) {
      playTaptic('warning');
      setAlertDialog({
        visible: true,
        title: 'Invalid Admission Fee',
        message: 'Enter a valid admission fee between ₹0 and ₹1,00,00,000.',
      });
      return;
    }
    const parsedFee = parsedMonthly;
    const parsedAdmissionFee = parsedAdm;
    const trimmedName = gymName.trim();
    if (!trimmedName) {
      playTaptic('warning');
      setAlertDialog({
        visible: true,
        title: 'Gym Name Required',
        message: 'Enter your gym name before finishing setup.',
      });
      return;
    }
    const rawPhoneInput = phone.trim();
    const cleanedPhone = cleanPhoneNumber(rawPhoneInput);
    if (rawPhoneInput && !isValidIndianPhone(cleanedPhone)) {
      playTaptic('warning');
      setAlertDialog({
        visible: true,
        title: 'Invalid Mobile Number',
        message: 'Mobile number must be a 10-digit number starting with 6, 7, 8, or 9.',
      });
      return;
    }
    const trimmedPhone = cleanedPhone ? getStandardIndian10Digit(cleanedPhone) : '';
    const trimmedAddress = address.trim();

    // Synchronize 1-Month plan fee if present
    const updatedPlans = (settings.plans || []).map((p) => {
      if (p.durationMonths === 1) {
        return { ...p, fee: parsedFee };
      }
      return p;
    });

    if (!await updateSettings({
      gymName: trimmedName,
      phone: trimmedPhone,
      gymAddress: trimmedAddress,
      location: trimmedAddress,
      monthlyFee: parsedFee,
      admissionFee: parsedAdmissionFee,
      plans: updatedPlans.length > 0 ? updatedPlans : settings.plans,
    })) return;
    playTaptic('success');

    try {
      await AsyncStorage.setItem(STORAGE_KEY_SETUP_ONBOARDING_DONE, 'true');
    } catch {
      // Ignore
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.headerBadge}>
              <Sparkles size={14} color={Colors.gold.dark} />
              <Text style={styles.headerBadgeText}>FIRST RUN SETUP</Text>
            </View>

            <Text style={styles.title}>Welcome to Your Gym</Text>
            <Text style={styles.subtitle}>
              Confirm or customize your gym profile details and standard membership pricing.
            </Text>

            {/* Gym Name */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>GYM NAME</Text>
              <View style={styles.inputRow}>
                <Dumbbell size={18} color={Colors.text.muted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  value={gymName}
                  onChangeText={setGymName}
                  placeholder="Enter gym name"
                  placeholderTextColor={Colors.text.tertiary}
                />
              </View>
            </View>

            {/* Owner Phone */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>OWNER / GYM PHONE</Text>
              <View style={styles.inputRow}>
                <Phone size={18} color={Colors.text.muted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="Enter 10-digit mobile number"
                  keyboardType="phone-pad"
                  maxLength={16}
                  placeholderTextColor={Colors.text.tertiary}
                />
              </View>
            </View>

            {/* Gym Location / Address */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>GYM ADDRESS / CITY</Text>
              <View style={styles.inputRow}>
                <MapPin size={18} color={Colors.text.muted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  value={address}
                  onChangeText={setAddress}
                  placeholder="Enter gym address or city"
                  placeholderTextColor={Colors.text.tertiary}
                />
              </View>
            </View>

            {/* Default Monthly Fee */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>DEFAULT MONTHLY FEE (₹)</Text>
              <View style={styles.inputRow}>
                <IndianRupee size={18} color={Colors.text.muted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  value={monthlyFee}
                  onChangeText={(t) => setMonthlyFee(sanitizeMoneyInputText(t))}
                  placeholder="Enter monthly fee in ₹"
                  keyboardType="decimal-pad"
                  placeholderTextColor={Colors.text.tertiary}
                />
              </View>
              <Text style={styles.helperText}>
                {monthlyFee.trim() === ''
                  ? 'Default ₹500/month fee applies if left blank'
                  : 'Used as standard rate for 1-month membership'}
              </Text>
            </View>

            {/* Admission Fee */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>ADMISSION / REGISTRATION FEE (₹)</Text>
              <View style={styles.inputRow}>
                <IndianRupee size={18} color={Colors.text.muted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  value={admissionFee}
                  onChangeText={(t) => setAdmissionFee(sanitizeMoneyInputText(t))}
                  placeholder="Enter admission fee in ₹"
                  keyboardType="decimal-pad"
                  placeholderTextColor={Colors.text.tertiary}
                />
              </View>
              <Text style={styles.helperText}>
                {admissionFee.trim() === ''
                  ? 'Standard one-time registration charge (set 0 for none)'
                  : 'Applied once when enrolling new members'}
              </Text>
            </View>

            {/* Actions */}
            <TouchableOpacity style={styles.saveBtn} onPress={handleSave} activeOpacity={0.85}>
              <Check size={18} color="#FFFFFF" strokeWidth={2.4} />
              <Text style={styles.saveBtnText}>Save &amp; Get Started</Text>
            </TouchableOpacity>

          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      <RoyalAlertDialog
        inline
        visible={alertDialog.visible}
        title={alertDialog.title}
        message={alertDialog.message}
        onConfirm={() => setAlertDialog((prev) => ({ ...prev, visible: false }))}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.overlay.backdrop,
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    ...GlassSurface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 36,
    maxHeight: '90%',
  },
  content: {
    paddingBottom: 20,
  },
  headerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.gold.subtle,
    borderWidth: 1,
    borderColor: Colors.gold.borderAlpha,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    alignSelf: 'center',
    marginBottom: 10,
  },
  headerBadgeText: {
    fontSize: 11.5,
    fontFamily: Fonts.bold,
    color: Colors.gold.deep,
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 24,
    fontFamily: Fonts.extraBold,
    color: Colors.text.primary,
    textAlign: 'center',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13.5,
    fontFamily: Fonts.regular,
    color: Colors.text.muted,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
    paddingHorizontal: 12,
  },
  inputGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: Colors.text.muted,
    letterSpacing: 0.6,
    marginBottom: 6,
    paddingLeft: 2,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface.input,
    borderWidth: 1,
    borderColor: Colors.surface.inputBorder,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 48,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: Colors.text.primary,
    fontFamily: Fonts.semiBold,
  },
  saveBtn: {
    ...GlassGoldButton,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    borderRadius: 16,
    marginTop: 14,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontFamily: Fonts.bold,
  },
  helperText: {
    fontSize: 11.5,
    color: Colors.text.muted,
    marginTop: 5,
    paddingLeft: 2,
  },
});

export default FirstRunSetupModal;
