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
  Alert,
  Switch,
  Image,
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
} from 'lucide-react-native';
import { isValidIndianPhone, formatRupees, formatDate } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from './animated/ScalePressable';
import { PaymentMode } from '../types';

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
    photoUri?: string
  ) => void;
  defaultMonthlyFee?: number;
  defaultQuarterlyFee?: number;
  defaultAdmissionFee?: number;
}

type PlanKey = 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';

export const AddMemberModal: React.FC<AddMemberModalProps> = ({
  visible,
  onClose,
  onAdd,
  defaultMonthlyFee = 500,
  defaultQuarterlyFee = 1400,
  defaultAdmissionFee = 800,
}) => {
  // Form State
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<PlanKey>('MONTHLY');
  const [isPayLater, setIsPayLater] = useState(false);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [selectedPhotoUri, setSelectedPhotoUri] = useState<string | null>(null);

  // Custom rates overrides (defaults from props)
  const [customMonthlyFee, setCustomMonthlyFee] = useState(defaultMonthlyFee);
  const [customQuarterlyFee, setCustomQuarterlyFee] = useState(defaultQuarterlyFee);
  const [customAnnualFee, setCustomAnnualFee] = useState(5000);
  const [customAdmissionFee, setCustomAdmissionFee] = useState(defaultAdmissionFee);

  // Modals for Custom Rate & Date
  const [isCustomRateOpen, setIsCustomRateOpen] = useState(false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [joiningDateStr, setJoiningDateStr] = useState('24 Oct 2024');

  // Input strings for Custom Rate modal
  const [inputPlanFee, setInputPlanFee] = useState('500');
  const [inputAdmissionFee, setInputAdmissionFee] = useState('800');

  // Active Plan Fee Calculation
  const currentPlanFee = useMemo(() => {
    switch (selectedPlan) {
      case 'MONTHLY':
        return customMonthlyFee;
      case 'QUARTERLY':
        return customQuarterlyFee;
      case 'ANNUAL':
        return customAnnualFee;
    }
  }, [selectedPlan, customMonthlyFee, customQuarterlyFee, customAnnualFee]);

  const currentPlanName = useMemo(() => {
    switch (selectedPlan) {
      case 'MONTHLY':
        return 'Monthly Plan';
      case 'QUARTERLY':
        return 'Quarterly';
      case 'ANNUAL':
        return 'Annual Plan';
    }
  }, [selectedPlan]);

  const totalRequired = customAdmissionFee + currentPlanFee;
  const payableNow = isPayLater ? 0 : totalRequired;

  // Toggle simulated demo avatar photos on tap
  const sampleAvatars = [
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=200&auto=format&fit=crop&q=80',
  ];

  const handlePickPhoto = () => {
    playTaptic('selection');
    if (!selectedPhotoUri) {
      setSelectedPhotoUri(sampleAvatars[0]);
    } else {
      const idx = sampleAvatars.indexOf(selectedPhotoUri);
      if (idx === sampleAvatars.length - 1) {
        setSelectedPhotoUri(null);
      } else {
        setSelectedPhotoUri(sampleAvatars[idx + 1]);
      }
    }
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

    if (selectedPlan === 'MONTHLY') setCustomMonthlyFee(pFee);
    if (selectedPlan === 'QUARTERLY') setCustomQuarterlyFee(pFee);
    if (selectedPlan === 'ANNUAL') setCustomAnnualFee(pFee);
    setCustomAdmissionFee(aFee);

    setIsCustomRateOpen(false);
  };

  const handleSave = (payLaterOverride?: boolean) => {
    const finalPayLater = payLaterOverride !== undefined ? payLaterOverride : isPayLater;

    if (!fullName.trim()) {
      Alert.alert('Missing Name', 'Please enter the member full name.');
      return;
    }

    if (phone.trim() && !isValidIndianPhone(phone.trim())) {
      Alert.alert(
        'Invalid Mobile Number',
        'Mobile number must be a 10-digit number starting with 6, 7, 8, or 9 (e.g. 9876543210).'
      );
      return;
    }

    playTaptic('success');
    const initialPaid = finalPayLater ? 0 : totalRequired;

    onAdd(
      fullName.trim(),
      phone.trim(),
      currentPlanName,
      currentPlanFee,
      customAdmissionFee,
      initialPaid,
      paymentMode,
      joiningDateStr,
      selectedPhotoUri || undefined
    );

    // Reset fields
    setFullName('');
    setPhone('');
    setSelectedPlan('MONTHLY');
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
              5. SELECT MEMBERSHIP PLAN
              ======================================================== */}
          <View style={styles.planSectionHeaderRow}>
            <Text style={styles.sectionHeader}>SELECT MEMBERSHIP PLAN</Text>
            <TouchableOpacity onPress={handleOpenCustomRate} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.customRateLink}>Custom Rate</Text>
            </TouchableOpacity>
          </View>

          {/* Plan 1: Monthly Plan */}
          <ScalePressable
            style={[
              styles.planCard,
              selectedPlan === 'MONTHLY' && styles.planCardActive,
            ]}
            onPress={() => {
              playTaptic('selection');
              setSelectedPlan('MONTHLY');
            }}
            haptic="selection"
          >
            <View style={styles.planRadioCircle}>
              {selectedPlan === 'MONTHLY' ? (
                <View style={styles.radioSelectedDot}>
                  <Check size={12} color="#FFFFFF" strokeWidth={3} />
                </View>
              ) : (
                <View style={styles.radioUnselectedRing} />
              )}
            </View>

            <View style={styles.planCenterInfo}>
              <View style={styles.planTitleRow}>
                <Text style={styles.planTitleText}>Monthly Plan</Text>
                <View style={styles.standardPill}>
                  <Text style={styles.standardPillText}>Standard</Text>
                </View>
              </View>
              <Text style={styles.planSubtitleText}>Billed every 30 days</Text>
            </View>

            <View style={styles.planPriceCol}>
              <Text style={styles.planPriceText}>{formatRupees(customMonthlyFee)}</Text>
              <Text style={styles.planPricePeriod}>/month</Text>
            </View>
          </ScalePressable>

          {/* Plan 2: Quarterly */}
          <ScalePressable
            style={[
              styles.planCard,
              selectedPlan === 'QUARTERLY' && styles.planCardActive,
            ]}
            onPress={() => {
              playTaptic('selection');
              setSelectedPlan('QUARTERLY');
            }}
            haptic="selection"
          >
            <View style={styles.planRadioCircle}>
              {selectedPlan === 'QUARTERLY' ? (
                <View style={styles.radioSelectedDot}>
                  <Check size={12} color="#FFFFFF" strokeWidth={3} />
                </View>
              ) : (
                <View style={styles.radioUnselectedRing} />
              )}
            </View>

            <View style={styles.planCenterInfo}>
              <View style={styles.planTitleRow}>
                <Text style={styles.planTitleText}>Quarterly</Text>
                <View style={styles.saveGreenPill}>
                  <Text style={styles.saveGreenPillText}>Save ₹100</Text>
                </View>
              </View>
              <Text style={styles.planSubtitleText}>Valid for 3 months</Text>
            </View>

            <View style={styles.planPriceCol}>
              <Text style={styles.planPriceText}>{formatRupees(customQuarterlyFee)}</Text>
              <Text style={styles.planPricePeriod}>₹466/mo</Text>
            </View>
          </ScalePressable>

          {/* Plan 3: Annual Plan */}
          <ScalePressable
            style={[
              styles.planCard,
              selectedPlan === 'ANNUAL' && styles.planCardActive,
            ]}
            onPress={() => {
              playTaptic('selection');
              setSelectedPlan('ANNUAL');
            }}
            haptic="selection"
          >
            <View style={styles.planRadioCircle}>
              {selectedPlan === 'ANNUAL' ? (
                <View style={styles.radioSelectedDot}>
                  <Check size={12} color="#FFFFFF" strokeWidth={3} />
                </View>
              ) : (
                <View style={styles.radioUnselectedRing} />
              )}
            </View>

            <View style={styles.planCenterInfo}>
              <View style={styles.planTitleRow}>
                <Text style={styles.planTitleText}>Annual Plan</Text>
                <View style={styles.bestValuePill}>
                  <Text style={styles.bestValuePillText}>Best Value</Text>
                </View>
              </View>
              <Text style={styles.planSubtitleText}>365 days access</Text>
            </View>

            <View style={styles.planPriceCol}>
              <Text style={styles.planPriceText}>{formatRupees(customAnnualFee)}</Text>
              <Text style={styles.planSaveYearText}>Save ₹1,000</Text>
            </View>
          </ScalePressable>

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
                {selectedPlan === 'MONTHLY'
                  ? 'First Month Membership'
                  : selectedPlan === 'QUARTERLY'
                  ? 'Quarterly Membership'
                  : 'Annual Membership'}
              </Text>
              <Text style={styles.calcAmountText}>{formatRupees(currentPlanFee)}</Text>
            </View>

            <View style={styles.hairlineDivider} />

            {/* Total Payable Now */}
            <View style={styles.totalPayableRow}>
              <View>
                <Text style={styles.totalPayableLabel}>Total Payable Now</Text>
                <Text style={styles.totalPayableSublabel}>
                  {isPayLater
                    ? `Recorded as pending due: ${formatRupees(totalRequired)}`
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
                    Save &amp; Collect {formatRupees(totalRequired)}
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
                    Save Member ({formatRupees(totalRequired)} Due)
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

        {/* ========================================================
            MODAL: CUSTOM RATE ADJUSTMENT
            ======================================================== */}
        <Modal visible={isCustomRateOpen} transparent animationType="fade" onRequestClose={() => setIsCustomRateOpen(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setIsCustomRateOpen(false)}>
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
        </Modal>

        {/* ========================================================
            MODAL: JOINING DATE SELECTOR
            ======================================================== */}
        <Modal visible={isDatePickerOpen} transparent animationType="fade" onRequestClose={() => setIsDatePickerOpen(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setIsDatePickerOpen(false)}>
            <Pressable style={styles.dialogCard} onPress={(e) => e.stopPropagation()}>
              <Text style={styles.dialogTitle}>Select Joining Date</Text>
              <Text style={styles.dialogSub}>Choose effective admission date:</Text>

              <View style={{ gap: 8, marginVertical: 12 }}>
                {[
                  '24 Oct 2024',
                  formatDate(new Date()),
                  '01 Oct 2024',
                  '15 Oct 2024',
                ].map((dStr) => (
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
        </Modal>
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
});
