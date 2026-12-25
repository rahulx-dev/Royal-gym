import React, { useState, useMemo, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  TextInput,
  ScrollView,
  Switch,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  useReducedMotion,
} from 'react-native-reanimated';
import {
  ChevronLeft,
  User,
  Phone,
  Calendar,
  Clock,
  Check,
  Camera,
  Plus,
  Sparkles,
  X,
  Tag,
  Image as ImageIcon,
  Trash2,
  AlertTriangle,
} from 'lucide-react-native';
import {
  isValidIndianPhone,
  getStandardIndian10Digit,
  formatRupees,
  formatDate,
  parseMoneyInput,
  sanitizeMoneyInputText,
} from '../utils/format';
import { playTaptic } from '../utils/haptics';
import {
  pickAvatarFromCamera,
  pickAvatarFromGallery,
  deleteLocalAvatarFile,
} from '../utils/avatarStorage';
import { ScalePressable } from './animated/ScalePressable';
import { SlidingSegmentedControl } from './animated/SlidingSegmentedControl';
import { PaymentMode } from '../types';
import { useGym, DEFAULT_PLANS } from '../context/GymContext';
import { RoyalAlertDialog } from './RoyalActionSheet';
import { DatePickerSheet } from './DatePickerSheet';
import { Fonts } from '../constants/typography';
import { styles } from './AddMemberModal.styles';

interface AddMemberModalProps {
  visible: boolean;
  onClose: () => void;
  onAdd: (
    name: string,
    phone: string,
    plan: string,
    planFee: number,
    admissionFee: number,
    initialPaid: number,
    mode?: PaymentMode,
    joiningDate?: string,
    photoUri?: string,
    discount?: number,
    paidUpToToday?: boolean
  ) => void | boolean | Promise<void | boolean>;
}

export const AddMemberModal: React.FC<AddMemberModalProps> = ({
  visible,
  onClose,
  onAdd,
}) => {
  const reducedMotion = useReducedMotion();
  const { settings, members } = useGym();
  const plans = settings.plans && settings.plans.length > 0 ? settings.plans : DEFAULT_PLANS;

  // Form State
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState<string>(plans[0]?.id || 'plan_1');
  const [isPayLater, setIsPayLater] = useState(false);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [selectedPhotoUri, setSelectedPhotoUri] = useState<string | null>(null);
  const [discountStr, setDiscountStr] = useState('');
  const [alertDialog, setAlertDialog] = useState<{
    visible: boolean;
    title: string;
    message: string;
    icon?: React.ReactNode;
    iconBgColor?: string;
  }>({
    visible: false,
    title: '',
    message: '',
  });

  // Custom rates overrides (defaults dynamically from settings)
  const defaultAdmissionFee = typeof settings.admissionFee === 'number' ? settings.admissionFee : 0;
  const [customPlanFee, setCustomPlanFee] = useState<number | null>(null);
  const [overrideAdmissionFee, setOverrideAdmissionFee] = useState<number | null>(null);
  const customAdmissionFee = overrideAdmissionFee !== null ? overrideAdmissionFee : defaultAdmissionFee;

  // Active Plan
  const activePlan = useMemo(() => {
    return plans.find((p) => p.id === selectedPlanId) || plans[0];
  }, [plans, selectedPlanId]);

  const currentPlanFee = customPlanFee !== null ? customPlanFee : (activePlan?.fee ?? settings.monthlyFee ?? 500);
  const currentPlanName = activePlan?.name ?? '1 Month Plan';
  const currentDurationMonths = activePlan?.durationMonths ?? 1;

  // Modals for Custom Rate & Joining Date
  const [isCustomRateOpen, setIsCustomRateOpen] = useState(false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [selectedJoiningDate, setSelectedJoiningDate] = useState<Date>(new Date());
  const [isCustomDate, setIsCustomDate] = useState(false);
  const [paidUpToToday, setPaidUpToToday] = useState(true);
  const [partialInitialPaidStr, setPartialInitialPaidStr] = useState('');

  const resetJoiningDate = () => {
    setSelectedJoiningDate(new Date());
    setIsCustomDate(false);
    setPaidUpToToday(true);
  };

  const resetForm = () => {
    setFullName('');
    setPhone('');
    setSelectedPlanId(plans[0]?.id || 'plan_1');
    setCustomPlanFee(null);
    setOverrideAdmissionFee(null);
    setDiscountStr('');
    setPartialInitialPaidStr('');
    setIsPayLater(false);
    setSelectedPhotoUri(null);
    resetJoiningDate();
    setInputAdmissionFee(String(settings.admissionFee ?? 0));
    setInputPlanFee(String(plans[0]?.fee ?? settings.monthlyFee ?? 500));
  };

  const handleModalClose = () => {
    if (selectedPhotoUri) {
      deleteLocalAvatarFile(selectedPhotoUri).catch(() => {});
    }
    isSubmittingRef.current = false;
    resetForm();
    onClose();
  };

  const joiningDateStr = useMemo(() => {
    return `${formatDate(selectedJoiningDate)} ${selectedJoiningDate.getFullYear()}`;
  }, [selectedJoiningDate]);

  // Input strings for Custom Rate modal
  const [inputPlanFee, setInputPlanFee] = useState(String(plans[0]?.fee ?? settings.monthlyFee ?? 500));
  const [inputAdmissionFee, setInputAdmissionFee] = useState(String(settings.admissionFee ?? 0));

  const isSubmittingRef = useRef(false);

  // Reset fields when transitioning from hidden to visible
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setFullName('');
      setPhone('');
      setSelectedPlanId(plans[0]?.id || 'plan_1');
      setCustomPlanFee(null);
      setOverrideAdmissionFee(null);
      setDiscountStr('');
      setPartialInitialPaidStr('');
      setIsPayLater(false);
      setSelectedPhotoUri(null);
      setSelectedJoiningDate(new Date());
      setIsCustomDate(false);
      setPaidUpToToday(true);
      setInputAdmissionFee(String(settings.admissionFee ?? 0));
      setInputPlanFee(String(plans[0]?.fee ?? settings.monthlyFee ?? 500));
    }
  }

  // Calculations with Discount & Optional Partial Initial Payment
  const discountAmount = parseMoneyInput(discountStr, { allowZero: true }) ?? 0;
  const grossTotal = customAdmissionFee + currentPlanFee;
  const finalDiscount = Math.min(grossTotal, discountAmount);
  const netTotal = Math.max(0, grossTotal - finalDiscount);
  const parsedCustomInitialPaid = partialInitialPaidStr.trim()
    ? parseMoneyInput(partialInitialPaidStr, { allowZero: true })
    : null;
  const payableNow = isPayLater
    ? 0
    : parsedCustomInitialPaid !== null
    ? parsedCustomInitialPaid
    : netTotal;

  const [isPhotoSheetOpen, setIsPhotoSheetOpen] = useState(false);

  const handlePickPhoto = () => {
    playTaptic('selection');
    setIsPhotoSheetOpen(true);
  };

  const handleCameraCapture = async () => {
    setIsPhotoSheetOpen(false);
    playTaptic('light');
    try {
      const localUri = await pickAvatarFromCamera();
      if (localUri) {
        if (selectedPhotoUri) await deleteLocalAvatarFile(selectedPhotoUri);
        setSelectedPhotoUri(localUri);
        playTaptic('success');
      }
    } catch {
      setAlertDialog({
        visible: true,
        title: 'Camera Error',
        message: 'Could not capture and compress member photo.',
        icon: <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />,
        iconBgColor: '#FF9500',
      });
    }
  };

  const handleGallerySelect = async () => {
    setIsPhotoSheetOpen(false);
    playTaptic('light');
    try {
      const localUri = await pickAvatarFromGallery();
      if (localUri) {
        if (selectedPhotoUri) await deleteLocalAvatarFile(selectedPhotoUri);
        setSelectedPhotoUri(localUri);
        playTaptic('success');
      }
    } catch {
      setAlertDialog({
        visible: true,
        title: 'Gallery Error',
        message: 'Could not select and compress member photo.',
        icon: <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />,
        iconBgColor: '#FF9500',
      });
    }
  };

  const handleRemovePhoto = async () => {
    setIsPhotoSheetOpen(false);
    playTaptic('warning');
    if (selectedPhotoUri) {
      await deleteLocalAvatarFile(selectedPhotoUri);
    }
    setSelectedPhotoUri(null);
  };

  const handleOpenCustomRate = () => {
    playTaptic('selection');
    setInputPlanFee(currentPlanFee.toString());
    setInputAdmissionFee(customAdmissionFee.toString());
    setIsCustomRateOpen(true);
  };

  const handleApplyCustomRate = () => {
    const pFee = parseMoneyInput(inputPlanFee, { allowZero: true });
    const aFee = parseMoneyInput(inputAdmissionFee, { allowZero: true });
    if (pFee === null || aFee === null) {
      playTaptic('warning');
      setAlertDialog({
        visible: true,
        title: 'Invalid Fee Amount',
        message: 'Please enter valid fee amounts between ₹0 and ₹1,00,00,000.',
        icon: <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />,
        iconBgColor: '#FF9500',
      });
      return;
    }
    playTaptic('success');

    setCustomPlanFee(pFee);
    setOverrideAdmissionFee(aFee);

    setIsCustomRateOpen(false);
  };

  const handleSave = async (payLaterOverride?: boolean) => {
    if (isSubmittingRef.current) return;
    const finalPayLater = payLaterOverride !== undefined ? payLaterOverride : isPayLater;

    if (!fullName.trim()) {
      setAlertDialog({
        visible: true,
        title: 'Missing Name',
        message: 'Please enter the member full name.',
        icon: <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />,
        iconBgColor: '#FF9500',
      });
      return;
    }

    const canonicalPhone = phone.trim() ? getStandardIndian10Digit(phone.trim()) : '';

    if (phone.trim() && !isValidIndianPhone(phone.trim())) {
      setAlertDialog({
        visible: true,
        title: 'Invalid Mobile Number',
        message: 'Mobile number must be a valid 10-digit number starting with 6, 7, 8, or 9.',
        icon: <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />,
        iconBgColor: '#FF9500',
      });
      return;
    }

    if (canonicalPhone) {
      const duplicate = members.find(
        (m) => !m.isArchived && m.phone && getStandardIndian10Digit(m.phone) === canonicalPhone
      );
      if (duplicate) {
        setAlertDialog({
          visible: true,
          title: 'Duplicate Phone Number',
          message: `An active member (${duplicate.fullName}) is already registered with +91 ${canonicalPhone}.`,
          icon: <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />,
          iconBgColor: '#FF9500',
        });
        return;
      }
    }

    const trimmedDiscount = discountStr.trim();
    if (trimmedDiscount && parseMoneyInput(trimmedDiscount, { allowZero: true }) === null) {
      playTaptic('warning');
      setAlertDialog({
        visible: true,
        title: 'Invalid Discount Amount',
        message: 'Enter a valid discount amount between ₹0 and ₹1,00,00,000.',
        icon: <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />,
        iconBgColor: '#FF9500',
      });
      return;
    }

    const trimmedPartial = partialInitialPaidStr.trim();
    if (!finalPayLater && trimmedPartial && parseMoneyInput(trimmedPartial, { allowZero: true }) === null) {
      playTaptic('warning');
      setAlertDialog({
        visible: true,
        title: 'Invalid Payment Amount',
        message: 'Enter a valid amount collected between ₹0 and ₹1,00,00,000.',
        icon: <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />,
        iconBgColor: '#FF9500',
      });
      return;
    }

    isSubmittingRef.current = true;
    playTaptic('success');
    const initialPaid = finalPayLater
      ? 0
      : parsedCustomInitialPaid !== null
      ? parsedCustomInitialPaid
      : netTotal;

    let didSucceed = false;
    try {
      const result = await onAdd(
        fullName.trim(),
        canonicalPhone,
        currentPlanName,
        currentPlanFee,
        customAdmissionFee,
        initialPaid,
        paymentMode,
        joiningDateStr,
        selectedPhotoUri || undefined,
        finalDiscount,
        isCustomDate && !finalPayLater && initialPaid > 0 ? paidUpToToday : false
      );
      didSucceed = result !== false;
    } finally {
      if (didSucceed) {
        setFullName('');
        setPhone('');
        setSelectedPlanId(plans[0]?.id || 'plan_1');
        setCustomPlanFee(null);
        setOverrideAdmissionFee(null);
        setDiscountStr('');
        setPartialInitialPaidStr('');
        setIsPayLater(false);
        setSelectedPhotoUri(null);
        setSelectedJoiningDate(new Date());
        setIsCustomDate(false);
        setPaidUpToToday(true);
        onClose();
        setTimeout(() => {
          isSubmittingRef.current = false;
        }, 600);
      } else {
        isSubmittingRef.current = false;
      }
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onShow={() => {
        isSubmittingRef.current = false;
      }}
      onRequestClose={handleModalClose}
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* ========================================================
            1. TOP NAVIGATION BAR (< Members | Add Member | Avatar)
            ======================================================== */}
        <View style={styles.topNavBar}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={handleModalClose}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <ChevronLeft size={22} color="#007AFF" strokeWidth={2.4} />
            <Text style={styles.backButtonText}>Members</Text>
          </TouchableOpacity>

          <Text style={styles.navTitle}>Add Member</Text>

          <View style={styles.profileCircle}>
            <User size={17} color="#FFFFFF" strokeWidth={2.4} />
          </View>
        </View>

        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* ========================================================
              2. ADD PHOTO CIRCLE AVATAR (Centered with plus badge)
              ======================================================== */}
          <View style={styles.avatarContainer}>
            <TouchableOpacity
              style={styles.avatarCircle}
              onPress={handlePickPhoto}
              activeOpacity={0.8}
            >
              {selectedPhotoUri ? (
                <Image source={{ uri: selectedPhotoUri }} style={styles.avatarImage} />
              ) : (
                <View style={styles.cameraIconWrapper}>
                  <Camera size={34} color="#0066FF" strokeWidth={2} />
                </View>
              )}
              <View style={styles.addPhotoBadge}>
                <Plus size={16} color="#FFFFFF" strokeWidth={3} />
              </View>
            </TouchableOpacity>
            <Text style={styles.addPhotoLabel}>Add Photo (Optional)</Text>
          </View>

          {/* ========================================================
              3. MEMBER DETAILS INSET GROUPED CARD
              ======================================================== */}
          <Text style={styles.sectionHeader}>MEMBER DETAILS</Text>
          <View style={styles.groupedCard}>
            {/* Row 1: Full Name */}
            <View style={styles.detailRow}>
              <View style={styles.rowIconBox}>
                <User size={19} color="#636366" strokeWidth={2} />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.microLabel}>FULL NAME</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="Enter member's full name"
                  placeholderTextColor="#8E8E93"
                  value={fullName}
                  onChangeText={setFullName}
                  autoCorrect={false}
                />
              </View>
            </View>

            <View style={styles.hairlineDivider} />

            {/* Row 2: Phone Number */}
            <View style={styles.detailRow}>
              <View style={styles.rowIconBox}>
                <Phone size={18} color="#636366" strokeWidth={2} />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.microLabel}>PHONE NUMBER</Text>
                <View style={styles.phoneInputRow}>
                  <Text style={styles.countryCode}>+91 </Text>
                  <TextInput
                    style={[styles.textInput, styles.phoneTextInput]}
                    placeholder="Enter 10-digit mobile number"
                    placeholderTextColor="#8E8E93"
                    keyboardType="phone-pad"
                    maxLength={16}
                    value={phone}
                    onChangeText={setPhone}
                  />
                </View>
              </View>
            </View>

            <View style={styles.hairlineDivider} />

            {/* Row 3: Joining Date (Tap to select / customize) */}
            <TouchableOpacity
              style={styles.detailRow}
              activeOpacity={0.7}
              onPress={() => {
                playTaptic('selection');
                setIsDatePickerOpen(true);
              }}
            >
              <View style={styles.rowIconBox}>
                <Calendar size={18} color={isCustomDate ? '#007AFF' : '#636366'} strokeWidth={2} />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.microLabel}>JOINING DATE</Text>
                <Text style={styles.dateDisplayText}>{joiningDateStr}</Text>
                <Text style={styles.dateSubtext}>
                  {isCustomDate
                    ? 'Custom date selected • Tap to change'
                    : 'Auto Today • Tap to choose earlier date'}
                </Text>
              </View>
              <View style={[styles.autoPill, isCustomDate ? styles.customDatePill : undefined]}>
                <Text style={[styles.autoPillText, isCustomDate ? styles.customDatePillText : undefined]}>
                  {isCustomDate ? 'Custom' : 'Change'}
                </Text>
              </View>
            </TouchableOpacity>

            {isCustomDate && !isPayLater && (
              <>
                <View style={styles.hairlineDivider} />
                <View style={styles.detailRow}>
                  <View style={styles.rowIconBox}>
                    <Check size={18} color="#16A34A" strokeWidth={2.2} />
                  </View>
                  <View style={styles.rowContent}>
                    <Text style={styles.microLabel}>OFFLINE STATUS</Text>
                    <Text style={styles.dateDisplayText}>Already paid up to current cycle</Text>
                    <Text style={styles.dateSubtext}>
                      Skip past-month arrears for existing offline members
                    </Text>
                  </View>
                  <Switch
                    value={paidUpToToday}
                    onValueChange={(val) => {
                      playTaptic('selection');
                      setPaidUpToToday(val);
                    }}
                    trackColor={{ false: '#E5E5EA', true: '#16A34A' }}
                    thumbColor="#FFFFFF"
                    ios_backgroundColor="#E5E5EA"
                  />
                </View>
              </>
            )}
          </View>

          {/* ========================================================
              4. PAY LATER CARD WITH TOGGLE SWITCH
              ======================================================== */}
          <View style={styles.payLaterCard}>
            <View style={styles.clockIconCircle}>
              <Clock size={19} color="#636366" strokeWidth={2.2} />
            </View>
            <View style={styles.payLaterInfo}>
              <Text style={styles.payLaterTitle}>Pay Later</Text>
              <Text style={styles.payLaterSubtitle}>
                Skip upfront payment &amp; record as dues
              </Text>
            </View>
            <Switch
              value={isPayLater}
              onValueChange={(val) => {
                playTaptic('selection');
                setIsPayLater(val);
              }}
              trackColor={{ false: '#E5E5EA', true: '#007AFF' }}
              thumbColor="#FFFFFF"
              ios_backgroundColor="#E5E5EA"
            />
          </View>

          {/* ========================================================
              5. SELECT MEMBERSHIP PLAN (DURATION IN MONTHS)
              ======================================================== */}
          <View style={styles.planSectionHeaderRow}>
            <Text style={styles.sectionHeader}>SELECT MEMBERSHIP PLAN</Text>
            <TouchableOpacity onPress={handleOpenCustomRate} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.customRateLink}>Custom Rate</Text>
            </TouchableOpacity>
          </View>

          {plans.map((plan) => {
            const isSelected = activePlan?.id === plan.id;
            const monthlyRate = Math.round(plan.fee / (plan.durationMonths || 1));
            return (
              <ScalePressable
                key={plan.id}
                style={[
                  styles.planCard,
                  isSelected && styles.planCardActive,
                ]}
                onPress={() => {
                  playTaptic('selection');
                  setSelectedPlanId(plan.id);
                  setCustomPlanFee(null);
                }}
                haptic="selection"
              >
                <View style={styles.planRadioCircle}>
                  {isSelected ? (
                    <View style={styles.radioSelectedDot}>
                      <Check size={12} color="#FFFFFF" strokeWidth={3} />
                    </View>
                  ) : (
                    <View style={styles.radioUnselectedRing} />
                  )}
                </View>

                <View style={styles.planCenterInfo}>
                  <View style={styles.planTitleRow}>
                    <Text style={styles.planTitleText}>{plan.name}</Text>
                    <View style={styles.durationMonthPill}>
                      <Text style={styles.durationMonthText}>
                        {plan.durationMonths} {plan.durationMonths === 1 ? 'Month' : 'Months'}
                      </Text>
                    </View>
                    {plan.badge && (
                      <View style={styles.standardPill}>
                        <Text style={styles.standardPillText}>{plan.badge}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.planSubtitleText}>
                    {plan.durationMonths === 1
                      ? 'Billed every 30 days'
                      : `Valid for ${plan.durationMonths} months (₹${monthlyRate}/mo)`}
                  </Text>
                </View>

                <View style={styles.planPriceCol}>
                  <Text style={styles.planPriceText}>{formatRupees(plan.fee)}</Text>
                  <Text style={styles.planPricePeriod}>
                    {plan.durationMonths === 1 ? '/month' : `${plan.durationMonths} mos`}
                  </Text>
                </View>
              </ScalePressable>
            );
          })}

          {/* ========================================================
              DISCOUNT / CONCESSION CARD
              ======================================================== */}
          <Text style={[styles.sectionHeader, { marginTop: 14 }]}>SPECIAL DISCOUNT (OPTIONAL)</Text>
          <View style={styles.discountCard}>
            <View style={styles.discountIconCircle}>
              <Tag size={18} color="#16A34A" strokeWidth={2.2} />
            </View>
            <View style={styles.discountInputBox}>
              <Text style={styles.discountLabel}>DISCOUNT AMOUNT (₹)</Text>
              <TextInput
                style={styles.discountInput}
                keyboardType="decimal-pad"
                placeholder="Discount in ₹ (optional)"
                placeholderTextColor="#94A3B8"
                value={discountStr}
                onChangeText={(val) => setDiscountStr(sanitizeMoneyInputText(val))}
              />
            </View>
            {discountAmount > 0 && (
              <TouchableOpacity
                onPress={() => setDiscountStr('')}
                style={styles.clearDiscountBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={16} color="#8E8E93" />
              </TouchableOpacity>
            )}
          </View>

          {/* ========================================================
              6. FEE CALCULATION INSET CARD
              ======================================================== */}
          <Text style={[styles.sectionHeader, { marginTop: 16 }]}>FEE CALCULATION</Text>
          <View style={styles.feeCalculationCard}>
            {/* Registration / Admission Fee */}
            <View style={styles.calcRow}>
              <View style={styles.calcLabelWithPill}>
                <Text style={styles.calcLabelText}>Registration / Admission Fee</Text>
                <View style={styles.oneTimePill}>
                  <Text style={styles.oneTimePillText}>One-time</Text>
                </View>
              </View>
              <Text style={styles.calcAmountText}>{formatRupees(customAdmissionFee)}</Text>
            </View>

            {/* Membership Fee */}
            <View style={styles.calcRow}>
              <Text style={styles.calcLabelText}>
                {currentPlanName} ({currentDurationMonths} {currentDurationMonths === 1 ? 'Month' : 'Months'})
              </Text>
              <Text style={styles.calcAmountText}>{formatRupees(currentPlanFee)}</Text>
            </View>

            {/* Discount Row (If discount applied) */}
            {finalDiscount > 0 && (
              <View style={styles.calcRow}>
                <View style={styles.calcLabelWithPill}>
                  <Text style={[styles.calcLabelText, { color: '#16A34A', fontFamily: Fonts.bold }]}>
                    Special Discount Applied
                  </Text>
                  <View style={styles.discountPill}>
                    <Text style={styles.discountPillText}>Savings</Text>
                  </View>
                </View>
                <Text style={[styles.calcAmountText, { color: '#16A34A', fontFamily: Fonts.extraBold }]}>
                  -{formatRupees(finalDiscount)}
                </Text>
              </View>
            )}

            <View style={styles.hairlineDivider} />

            {/* Total Payable Now */}
            <View style={styles.totalPayableRow}>
              <View>
                <Text style={styles.totalPayableLabel}>Total Payable Now</Text>
                <Text style={styles.totalPayableSublabel}>
                  {isPayLater
                    ? `Recorded as pending due: ${formatRupees(netTotal)}`
                    : 'Due immediately on registration'}
                </Text>
              </View>
              <Text style={styles.totalPayableAmount}>{formatRupees(payableNow)}</Text>
            </View>

            {/* PAYMENT MODE Segmented Pill Control (Only if not Pay Later) */}
            {!isPayLater && (
              <Animated.View
                entering={reducedMotion ? undefined : FadeIn.duration(180)}
                exiting={reducedMotion ? undefined : FadeOut.duration(130)}
                layout={reducedMotion ? undefined : LinearTransition.duration(180)}
                style={styles.paymentModeSection}
              >
                <Text style={styles.paymentModeHeader}>
                  COLLECTING NOW (₹) — LEAVE BLANK FOR FULL {formatRupees(netTotal)}
                </Text>
                <View style={[styles.discountCard, { marginBottom: 12 }]}>
                  <View style={styles.discountInputBox}>
                    <TextInput
                      style={styles.discountInput}
                      keyboardType="decimal-pad"
                      placeholder={`Full amount (${netTotal}) or partial e.g. 500`}
                      placeholderTextColor="#94A3B8"
                      value={partialInitialPaidStr}
                      onChangeText={(val) => setPartialInitialPaidStr(sanitizeMoneyInputText(val))}
                    />
                  </View>
                  {partialInitialPaidStr.length > 0 && (
                    <TouchableOpacity
                      onPress={() => setPartialInitialPaidStr('')}
                      style={styles.clearDiscountBtn}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <X size={16} color="#8E8E93" />
                    </TouchableOpacity>
                  )}
                </View>

                <Text style={styles.paymentModeHeader}>PAYMENT MODE</Text>
                <SlidingSegmentedControl
                  tabs={[
                    { key: 'UPI', label: 'UPI / Online', dotColor: '#0066FF' },
                    { key: 'CASH', label: 'Cash', dotColor: '#16A34A' },
                  ]}
                  activeKey={paymentMode}
                  onChange={(key) => setPaymentMode(key as PaymentMode)}
                />
              </Animated.View>
            )}
          </View>

          {/* ========================================================
              7. ACTION BUTTONS (Save & Collect / Pay Later)
              ======================================================== */}
          <View style={styles.actionButtonsContainer}>
            {!isPayLater ? (
              <>
                <ScalePressable
                  style={styles.primaryCollectButton}
                  onPress={() => handleSave(false)}
                  haptic="success"
                >
                  <View style={styles.checkCircleWhite}>
                    <Check size={14} color="#0066FF" strokeWidth={3} />
                  </View>
                  <Text style={styles.primaryButtonText}>
                    Save &amp; Collect {formatRupees(payableNow)}
                  </Text>
                </ScalePressable>

                <TouchableOpacity
                  style={styles.secondaryTextButton}
                  onPress={() => handleSave(true)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.secondaryButtonText}>Save Member (Pay Later)</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <ScalePressable
                  style={styles.primaryCollectButton}
                  onPress={() => handleSave(true)}
                  haptic="success"
                >
                  <View style={styles.checkCircleWhite}>
                    <Check size={14} color="#0066FF" strokeWidth={3} />
                  </View>
                  <Text style={styles.primaryButtonText}>
                    Save Member ({formatRupees(netTotal)} Due)
                  </Text>
                </ScalePressable>

                <TouchableOpacity
                  style={styles.secondaryTextButton}
                  onPress={() => setIsPayLater(false)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.secondaryButtonText}>Collect Payment Now</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </ScrollView>
        </KeyboardAvoidingView>

        {/* ========================================================
            IN-MODAL OVERLAY: CUSTOM RATE ADJUSTMENT
            ======================================================== */}
        {isCustomRateOpen && (
          <Pressable style={[StyleSheet.absoluteFill, styles.modalBackdrop, { zIndex: 50 }]} onPress={() => setIsCustomRateOpen(false)}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={{ width: '100%', alignItems: 'center', justifyContent: 'center' }}
            >
              <Pressable style={styles.dialogCard} onPress={(e) => e.stopPropagation()}>
              <View style={styles.dialogHeaderRow}>
                <View style={styles.dialogIconBadge}>
                  <Sparkles size={18} color="#007AFF" />
                </View>
                <Text style={styles.dialogTitle}>Custom Rate Override</Text>
                <TouchableOpacity
                  onPress={() => setIsCustomRateOpen(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <X size={18} color="#8E8E93" />
                </TouchableOpacity>
              </View>

              <Text style={styles.dialogSub}>
                Customize fees for {currentPlanName} for special discounts or offers.
              </Text>

              <Text style={styles.microLabel}>PLAN MEMBERSHIP FEE (₹)</Text>
              <TextInput
                style={styles.dialogInput}
                keyboardType="decimal-pad"
                value={inputPlanFee}
                onChangeText={(v) => setInputPlanFee(sanitizeMoneyInputText(v))}
              />

              <Text style={[styles.microLabel, { marginTop: 12 }]}>ADMISSION / REGISTRATION (₹)</Text>
              <TextInput
                style={styles.dialogInput}
                keyboardType="decimal-pad"
                value={inputAdmissionFee}
                onChangeText={(v) => setInputAdmissionFee(sanitizeMoneyInputText(v))}
              />

              <View style={styles.dialogButtonsRow}>
                <TouchableOpacity
                  style={styles.dialogCancelBtn}
                  onPress={() => setIsCustomRateOpen(false)}
                >
                  <Text style={styles.dialogCancelText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.dialogApplyBtn}
                  onPress={handleApplyCustomRate}
                >
                  <Text style={styles.dialogApplyText}>Apply Rate</Text>
                </TouchableOpacity>
              </View>
            </Pressable>
            </KeyboardAvoidingView>
          </Pressable>
        )}



        {/* ========================================================
            IN-MODAL iOS ACTION SHEET: AVATAR PHOTO PICKER
            ======================================================== */}
        {isPhotoSheetOpen && (
          <Pressable
            style={[StyleSheet.absoluteFill, styles.modalBackdrop, { zIndex: 60, justifyContent: 'flex-end', padding: 16 }]}
            onPress={() => setIsPhotoSheetOpen(false)}
          >
            <Pressable style={styles.photoActionSheet} onPress={(e) => e.stopPropagation()}>
              <Text style={styles.photoSheetHeader}>MEMBER PROFILE PHOTO (400×400 JPEG)</Text>

              <TouchableOpacity style={styles.photoSheetOption} onPress={handleCameraCapture} activeOpacity={0.7}>
                <Camera size={20} color="#0066FF" strokeWidth={2.2} />
                <Text style={styles.photoSheetOptionText}>Take Photo (Camera)</Text>
              </TouchableOpacity>

              <View style={styles.hairlineDivider} />

              <TouchableOpacity style={styles.photoSheetOption} onPress={handleGallerySelect} activeOpacity={0.7}>
                <ImageIcon size={20} color="#111827" strokeWidth={2.2} />
                <Text style={styles.photoSheetOptionText}>Choose from Gallery</Text>
              </TouchableOpacity>

              {selectedPhotoUri ? (
                <>
                  <View style={styles.hairlineDivider} />
                  <TouchableOpacity style={styles.photoSheetOption} onPress={handleRemovePhoto} activeOpacity={0.7}>
                    <Trash2 size={20} color="#DC2626" strokeWidth={2.2} />
                    <Text style={[styles.photoSheetOptionText, { color: '#DC2626' }]}>Remove Photo</Text>
                  </TouchableOpacity>
                </>
              ) : null}

              <TouchableOpacity
                style={styles.photoSheetCancelBtn}
                onPress={() => setIsPhotoSheetOpen(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.photoSheetCancelText}>Cancel</Text>
              </TouchableOpacity>
            </Pressable>
          </Pressable>
        )}
        {/* Joining Date Picker Sheet */}
        <DatePickerSheet
          inline
          visible={isDatePickerOpen}
          initialDate={selectedJoiningDate}
          onClose={() => setIsDatePickerOpen(false)}
          onSelectDate={(newDate) => {
            setSelectedJoiningDate(newDate);
            const today = new Date();
            const isToday =
              newDate.getDate() === today.getDate() &&
              newDate.getMonth() === today.getMonth() &&
              newDate.getFullYear() === today.getFullYear();
            setIsCustomDate(!isToday);
          }}
          title="Select Joining Date"
          subtitle="Set joining date for earlier or existing members"
        />

        {/* Custom iOS Royal Alert Dialog */}
        <RoyalAlertDialog
          inline
          visible={alertDialog.visible}
          title={alertDialog.title}
          message={alertDialog.message}
          icon={alertDialog.icon}
          iconBgColor={alertDialog.iconBgColor}
          onConfirm={() => setAlertDialog((prev) => ({ ...prev, visible: false }))}
        />
      </SafeAreaView>
    </Modal>
  );
};