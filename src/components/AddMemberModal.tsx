import React, { useState, useMemo } from 'react';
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
import {
  ChevronLeft,
  User,
  Phone,
  Calendar,
  ChevronRight,
  Clock,
  Check,
  Camera,
  Plus,
  QrCode,
  Banknote,
  Sparkles,
  X,
  Tag,
  Image as ImageIcon,
  Trash2,
  AlertTriangle,
} from 'lucide-react-native';
import { isValidIndianPhone, cleanPhoneNumber, formatRupees, formatDate } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import {
  pickAvatarFromCamera,
  pickAvatarFromGallery,
  deleteLocalAvatarFile,
} from '../utils/avatarStorage';
import { ScalePressable } from './animated/ScalePressable';
import { PaymentMode } from '../types';
import { useGym, DEFAULT_PLANS } from '../context/GymContext';
import { RoyalAlertDialog } from './RoyalActionSheet';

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
    discount?: number
  ) => void;
}

export const AddMemberModal: React.FC<AddMemberModalProps> = ({
  visible,
  onClose,
  onAdd,
}) => {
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

  // Custom rates overrides (defaults from settings)
  const [customPlanFee, setCustomPlanFee] = useState<number | null>(null);
  const [overrideAdmissionFee, setOverrideAdmissionFee] = useState<number | null>(null);
  const customAdmissionFee = overrideAdmissionFee !== null ? overrideAdmissionFee : (settings.admissionFee || 800);

  // Active Plan
  const activePlan = useMemo(() => {
    return plans.find((p) => p.id === selectedPlanId) || plans[0];
  }, [plans, selectedPlanId]);

  const currentPlanFee = customPlanFee !== null ? customPlanFee : (activePlan?.fee ?? 500);
  const currentPlanName = activePlan?.name ?? '1 Month Plan';
  const currentDurationMonths = activePlan?.durationMonths ?? 1;

  // Modals for Custom Rate & Date
  const [isCustomRateOpen, setIsCustomRateOpen] = useState(false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const formatDateWithYear = (d: Date) => `${formatDate(d)} ${d.getFullYear()}`;
  const [joiningDateStr, setJoiningDateStr] = useState(formatDateWithYear(new Date()));

  const quickDateOptions = useMemo(() => {
    const now = new Date();
    return [
      formatDateWithYear(now),
      formatDateWithYear(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)),
      formatDateWithYear(new Date(now.getFullYear(), now.getMonth(), 1)),
      formatDateWithYear(new Date(now.getFullYear(), now.getMonth(), 15)),
    ];
  }, []);

  // Input strings for Custom Rate modal
  const [inputPlanFee, setInputPlanFee] = useState('500');
  const [inputAdmissionFee, setInputAdmissionFee] = useState('800');

  // Calculations with Discount
  const discountAmount = Math.max(0, Math.floor(Number(discountStr) || 0));
  const grossTotal = customAdmissionFee + currentPlanFee;
  const finalDiscount = Math.min(grossTotal, discountAmount);
  const netTotal = Math.max(0, grossTotal - finalDiscount);
  const payableNow = isPayLater ? 0 : netTotal;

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
    playTaptic('success');
    const pFee = Number(inputPlanFee) || 0;
    const aFee = Number(inputAdmissionFee) || 0;

    setCustomPlanFee(pFee);
    setOverrideAdmissionFee(aFee);

    setIsCustomRateOpen(false);
  };

  const handleSave = (payLaterOverride?: boolean) => {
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

    if (phone.trim() && !isValidIndianPhone(phone.trim())) {
      setAlertDialog({
        visible: true,
        title: 'Invalid Mobile Number',
        message: 'Mobile number must be a 10-digit number starting with 6, 7, 8, or 9 (e.g. 9876543210).',
        icon: <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />,
        iconBgColor: '#FF9500',
      });
      return;
    }

    if (phone.trim()) {
      const cleanedNew = cleanPhoneNumber(phone.trim());
      const duplicate = members.find(
        (m) => !m.isArchived && m.phone && cleanPhoneNumber(m.phone) === cleanedNew
      );
      if (duplicate) {
        setAlertDialog({
          visible: true,
          title: 'Duplicate Phone Number',
          message: `An active member (${duplicate.fullName}) is already registered with +91 ${cleanedNew}.`,
          icon: <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />,
          iconBgColor: '#FF9500',
        });
        return;
      }
    }

    playTaptic('success');
    const initialPaid = finalPayLater ? 0 : netTotal;

    onAdd(
      fullName.trim(),
      phone.trim(),
      currentPlanName,
      currentPlanFee,
      customAdmissionFee,
      initialPaid,
      paymentMode,
      joiningDateStr,
      selectedPhotoUri || undefined,
      finalDiscount
    );

    // Reset fields
    setFullName('');
    setPhone('');
    setSelectedPlanId(plans[0]?.id || 'plan_1');
    setCustomPlanFee(null);
    setOverrideAdmissionFee(null);
    setDiscountStr('');
    setIsPayLater(false);
    setSelectedPhotoUri(null);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* ========================================================
            1. TOP NAVIGATION BAR (< Members | Add Member | Avatar)
            ======================================================== */}
        <View style={styles.topNavBar}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={onClose}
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
                  placeholder="e.g. Ramesh Kumar"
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
                    placeholder="98765 43210"
                    placeholderTextColor="#8E8E93"
                    keyboardType="phone-pad"
                    maxLength={10}
                    value={phone}
                    onChangeText={setPhone}
                  />
                </View>
              </View>
            </View>

            <View style={styles.hairlineDivider} />

            {/* Row 3: Joining Date */}
            <TouchableOpacity
              style={styles.detailRow}
              onPress={() => {
                playTaptic('selection');
                setIsDatePickerOpen(true);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.rowIconBox}>
                <Calendar size={18} color="#636366" strokeWidth={2} />
              </View>
              <View style={styles.rowContent}>
                <Text style={styles.microLabel}>JOINING DATE</Text>
                <Text style={styles.dateDisplayText}>{joiningDateStr}</Text>
              </View>
              <ChevronRight size={17} color="#8E8E93" strokeWidth={2.2} />
            </TouchableOpacity>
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
            const isSelected = selectedPlanId === plan.id;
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
                keyboardType="numeric"
                placeholder="0 (e.g. 100, 200)"
                placeholderTextColor="#94A3B8"
                value={discountStr}
                onChangeText={setDiscountStr}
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
                  <Text style={[styles.calcLabelText, { color: '#16A34A', fontWeight: '700' }]}>
                    Special Discount Applied
                  </Text>
                  <View style={styles.discountPill}>
                    <Text style={styles.discountPillText}>Savings</Text>
                  </View>
                </View>
                <Text style={[styles.calcAmountText, { color: '#16A34A', fontWeight: '800' }]}>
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
              <View style={styles.paymentModeSection}>
                <Text style={styles.paymentModeHeader}>PAYMENT MODE</Text>
                <View style={styles.modeSegmentTrack}>
                  {/* UPI / Online Tab */}
                  <TouchableOpacity
                    style={[
                      styles.modeSegmentTab,
                      paymentMode === 'UPI' && styles.modeSegmentTabActive,
                    ]}
                    onPress={() => {
                      playTaptic('selection');
                      setPaymentMode('UPI');
                    }}
                    activeOpacity={0.8}
                  >
                    <QrCode
                      size={16}
                      color={paymentMode === 'UPI' ? '#0066FF' : '#64748B'}
                      strokeWidth={2.2}
                    />
                    <Text
                      style={[
                        styles.modeSegmentText,
                        paymentMode === 'UPI' && styles.modeSegmentTextActiveBlue,
                      ]}
                    >
                      UPI / Online
                    </Text>
                  </TouchableOpacity>

                  {/* Cash Tab */}
                  <TouchableOpacity
                    style={[
                      styles.modeSegmentTab,
                      paymentMode === 'CASH' && styles.modeSegmentTabActive,
                    ]}
                    onPress={() => {
                      playTaptic('selection');
                      setPaymentMode('CASH');
                    }}
                    activeOpacity={0.8}
                  >
                    <Banknote
                      size={16}
                      color={paymentMode === 'CASH' ? '#16A34A' : '#64748B'}
                      strokeWidth={2.2}
                    />
                    <Text
                      style={[
                        styles.modeSegmentText,
                        paymentMode === 'CASH' && styles.modeSegmentTextActiveGreen,
                      ]}
                    >
                      Cash
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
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
            <Pressable style={styles.dialogCard} onPress={(e) => e.stopPropagation()}>
              <View style={styles.dialogHeaderRow}>
                <View style={styles.dialogIconBadge}>
                  <Sparkles size={18} color="#007AFF" />
                </View>
                <Text style={styles.dialogTitle}>Custom Rate Override</Text>
                <TouchableOpacity onPress={() => setIsCustomRateOpen(false)}>
                  <X size={18} color="#8E8E93" />
                </TouchableOpacity>
              </View>

              <Text style={styles.dialogSub}>
                Customize fees for {currentPlanName} for special discounts or offers.
              </Text>

              <Text style={styles.microLabel}>PLAN MEMBERSHIP FEE (₹)</Text>
              <TextInput
                style={styles.dialogInput}
                keyboardType="numeric"
                value={inputPlanFee}
                onChangeText={setInputPlanFee}
              />

              <Text style={[styles.microLabel, { marginTop: 12 }]}>ADMISSION / REGISTRATION (₹)</Text>
              <TextInput
                style={styles.dialogInput}
                keyboardType="numeric"
                value={inputAdmissionFee}
                onChangeText={setInputAdmissionFee}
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
          </Pressable>
        )}

        {/* ========================================================
            IN-MODAL OVERLAY: JOINING DATE SELECTOR
            ======================================================== */}
        {isDatePickerOpen && (
          <Pressable style={[StyleSheet.absoluteFill, styles.modalBackdrop, { zIndex: 50 }]} onPress={() => setIsDatePickerOpen(false)}>
            <Pressable style={styles.dialogCard} onPress={(e) => e.stopPropagation()}>
              <Text style={styles.dialogTitle}>Select Joining Date</Text>
              <Text style={styles.dialogSub}>Choose effective admission date:</Text>

              <View style={{ gap: 8, marginVertical: 12 }}>
                {quickDateOptions.map((dStr) => (
                  <TouchableOpacity
                    key={dStr}
                    style={[
                      styles.dateOptionRow,
                      joiningDateStr === dStr && styles.dateOptionRowActive,
                    ]}
                    onPress={() => {
                      playTaptic('selection');
                      setJoiningDateStr(dStr);
                      setIsDatePickerOpen(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.dateOptionText,
                        joiningDateStr === dStr && styles.dateOptionTextActive,
                      ]}
                    >
                      {dStr}
                    </Text>
                    {joiningDateStr === dStr && <Check size={16} color="#007AFF" />}
                  </TouchableOpacity>
                ))}
              </View>
            </Pressable>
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
                <Camera size={20} color="#C5A059" strokeWidth={2.2} />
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
        {/* Custom iOS Royal Alert Dialog */}
        <RoyalAlertDialog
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

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F2F2F7',
  },
  topNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#F2F2F7',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: -4,
  },
  backButtonText: {
    fontSize: 17,
    color: '#007AFF',
    fontWeight: '500',
    marginLeft: -2,
  },
  navTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1C1C1E',
    letterSpacing: -0.3,
  },
  profileCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },

  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },

  /* 2. Avatar Container */
  avatarContainer: {
    alignItems: 'center',
    marginVertical: 16,
  },
  avatarCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#D6E9FF',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 3,
  },
  avatarImage: {
    width: 104,
    height: 104,
    borderRadius: 52,
  },
  cameraIconWrapper: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  addPhotoBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
  },
  addPhotoLabel: {
    fontSize: 14,
    color: '#8E8E93',
    fontWeight: '600',
    marginTop: 10,
  },

  /* Typography */
  sectionHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: '#636366',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  microLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#8E8E93',
    letterSpacing: 0.6,
    marginBottom: 2,
  },

  /* 3. Grouped Card */
  groupedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 1,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
  },
  rowIconBox: {
    width: 34,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  rowContent: {
    flex: 1,
  },
  textInput: {
    fontSize: 17,
    fontWeight: '500',
    color: '#1C1C1E',
    paddingVertical: 2,
  },
  phoneInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  countryCode: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1C1C1E',
  },
  phoneTextInput: {
    flex: 1,
  },
  dateDisplayText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1C1C1E',
  },
  hairlineDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E5EA',
    marginLeft: 34,
  },

  /* 4. Pay Later Card */
  payLaterCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    marginVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 1,
  },
  clockIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F2F2F7',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  payLaterInfo: {
    flex: 1,
    paddingRight: 8,
  },
  payLaterTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1C1C1E',
    marginBottom: 2,
  },
  payLaterSubtitle: {
    fontSize: 13.5,
    color: '#8E8E93',
    fontWeight: '400',
  },

  /* 5. Plans */
  planSectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  customRateLink: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0066FF',
  },
  planCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  planCardActive: {
    borderColor: '#007AFF',
    backgroundColor: '#FAFCFF',
  },
  planRadioCircle: {
    width: 26,
    height: 26,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  radioSelectedDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioUnselectedRing: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#C7C7CC',
  },
  planCenterInfo: {
    flex: 1,
    paddingRight: 8,
  },
  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  planTitleText: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#1C1C1E',
  },
  standardPill: {
    backgroundColor: '#F2F2F7',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  standardPillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#636366',
  },
  saveGreenPill: {
    backgroundColor: '#DEF7EC',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  saveGreenPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#16A34A',
  },
  bestValuePill: {
    backgroundColor: '#E0EDFF',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  bestValuePillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0066FF',
  },
  planSubtitleText: {
    fontSize: 13,
    color: '#8E8E93',
  },
  planPriceCol: {
    alignItems: 'flex-end',
  },
  planPriceText: {
    fontSize: 19,
    fontWeight: '800',
    color: '#1C1C1E',
  },
  planPricePeriod: {
    fontSize: 12,
    color: '#8E8E93',
  },
  durationMonthPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  durationMonthText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0066FF',
  },
  discountCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  discountIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#DEF7EC',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  discountInputBox: {
    flex: 1,
  },
  discountLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#16A34A',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  discountInput: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#1C1C1E',
    paddingVertical: 2,
  },
  clearDiscountBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F2F2F7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  discountPill: {
    backgroundColor: '#DEF7EC',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  discountPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#16A34A',
  },
  planSaveYearText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16A34A',
  },

  /* 6. Fee Calculation */
  feeCalculationCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  calcRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  calcLabelWithPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  calcLabelText: {
    fontSize: 14.5,
    color: '#636366',
    fontWeight: '500',
  },
  oneTimePill: {
    backgroundColor: '#F2F2F7',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  oneTimePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#636366',
  },
  calcAmountText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1C1C1E',
  },
  totalPayableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 14,
    paddingBottom: 10,
  },
  totalPayableLabel: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1C1C1E',
  },
  totalPayableSublabel: {
    fontSize: 13,
    color: '#8E8E93',
    marginTop: 3,
  },
  totalPayableAmount: {
    fontSize: 32,
    fontWeight: '800',
    color: '#1C1C1E',
    letterSpacing: -0.6,
  },

  /* Payment Mode */
  paymentModeSection: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E5EA',
  },
  paymentModeHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: '#8E8E93',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  modeSegmentTrack: {
    flexDirection: 'row',
    backgroundColor: '#E5E5EA',
    borderRadius: 14,
    padding: 3,
    height: 46,
  },
  modeSegmentTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    gap: 7,
  },
  modeSegmentTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 2,
  },
  modeSegmentText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#636366',
  },
  modeSegmentTextActiveBlue: {
    color: '#0066FF',
  },
  modeSegmentTextActiveGreen: {
    color: '#16A34A',
  },

  /* 7. Action Buttons */
  actionButtonsContainer: {
    marginTop: 24,
    marginBottom: 24,
    gap: 14,
  },
  primaryCollectButton: {
    backgroundColor: '#0066FF',
    height: 56,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 3,
  },
  checkCircleWhite: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  secondaryTextButton: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0066FF',
  },

  /* Modals */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 4,
  },
  dialogHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  dialogIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dialogTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1C1C1E',
  },
  dialogSub: {
    fontSize: 13,
    color: '#8E8E93',
    marginBottom: 14,
  },
  dialogInput: {
    backgroundColor: '#F2F2F7',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 16,
    fontWeight: '600',
    color: '#1C1C1E',
  },
  dialogButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  dialogCancelBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#F2F2F7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dialogCancelText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#636366',
  },
  dialogApplyBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dialogApplyText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  dateOptionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#F2F2F7',
  },
  dateOptionRowActive: {
    backgroundColor: '#EFF6FF',
  },
  dateOptionText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1C1C1E',
  },
  dateOptionTextActive: {
    fontWeight: '700',
    color: '#007AFF',
  },
  photoActionSheet: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
    elevation: 6,
  },
  photoSheetHeader: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#8E8E93',
    textAlign: 'center',
    marginBottom: 10,
  },
  photoSheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 10,
  },
  photoSheetOptionText: {
    fontSize: 16.5,
    fontWeight: '600',
    color: '#111827',
  },
  photoSheetCancelBtn: {
    marginTop: 10,
    backgroundColor: '#F2F2F7',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  photoSheetCancelText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
});