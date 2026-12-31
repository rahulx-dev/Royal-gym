import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Pressable,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ChevronLeft,
  ChevronRight,
  Phone,
  MessageSquare,
  Trash2,
  Calendar,
  CalendarOff,
  CreditCard,
  Tag,
  Receipt,
  Check,
  AlertCircle,
  IndianRupee,
  ShieldCheck,
  Clock,
  Sparkles,
  Pencil,
  Camera,
  ImageIcon,
  X,
  RotateCcw,
  Moon,
  Archive,
} from 'lucide-react-native';
import { useGym, DEFAULT_PLANS } from '../../context/GymContext';
import { useRoyalAlert } from '../../context/AlertContext';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { WhatsAppReminderModal } from '../../components/WhatsAppReminderModal';
import { ReceiptSlipModal } from '../../components/ReceiptSlipModal';
import { RoyalAlertDialog } from '../../components/RoyalActionSheet';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { SwipeToWipeButton } from '../../components/animated/SwipeToWipeButton';
import { ChromeUndoSnackbar } from '../../components/animated/ChromeUndoSnackbar';
import { MemberAvatar } from '../../components/MemberAvatar';
import { GlassScreenBackdrop } from '../../components/GlassScreenBackdrop';
import { GlassIconBadge, TONE_ICON_COLOR } from '../../components/GlassIconBadge';
import { Fonts } from '../../constants/typography';
import {
  GlassPillButton,
  GlassPrimaryButton,
  GlassRoseButton,
  GlassSurface,
} from '../../constants/glass';
import {
  pickAvatarFromCamera,
  pickAvatarFromGallery,

} from '../../utils/avatarStorage';
import {
  formatRupees,
  formatDate,
  formatFullDate,
  isValidIndianPhone,
  getStandardIndian10Digit,
  toLocalISODate,
  parseMoneyInput,
  sanitizeMoneyInputText,
} from '../../utils/format';
import {
  parseFlexibleDate,
  calculateNextDueDate,
  resolvePlanDurationMonths,
} from '../../utils/migrations';
import {
  rewindDueDate,
  computeMemberPackBadge,
  buildReceiptFromHistoryItem,
  resolveEffectivePlanFee,
  resolveAdmissionDisplay,
  resolveLastPaidCycleEndIso,
  findDuplicatePhoneMember,
  buildEditablePlanOptions,
} from '../../utils/billing';
import { playTaptic } from '../../utils/haptics';
import { openPhoneDialer } from '../../utils/whatsapp';
import { canNavigate, canRunTap } from '../../utils/navigationGuard';
import { Member, MemberHistoryItem, PaymentReceipt } from '../../types';

export default function MemberDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    members,
    payments,
    settings,
    recordCustomPayment,
    deleteMember,
    unarchiveMember,
    waiveMemberFee,
    toggleMemberAbsent,
    wipeMemberDue,
    wipeMemberAdvance,
    restoreMemberSnapshot,
    updateMember,
    updateMemberPhoto,
    isHydrated,
    isSessionUnlocked,
  } = useGym();
  const { showAlert } = useRoyalAlert();

  // Route security guard: prevent direct deep link access without verified device activation
  useEffect(() => {
    if (isHydrated && !isSessionUnlocked) {
      router.replace('/');
    }
  }, [isHydrated, isSessionUnlocked]);

  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [isReminderOpen, setIsReminderOpen] = useState(false);
  const [activeReceiptSlip, setActiveReceiptSlip] = useState<PaymentReceipt | null>(null);

  // Delete & Waive Confirm State
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [isWaiveAlertOpen, setIsWaiveAlertOpen] = useState(false);
  const [wipedUndoState, setWipedUndoState] = useState<{
    snapshot: Member;
    title: string;
    subtitle: string;
    key: number;
  } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modalQueueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
      }
      if (modalQueueTimerRef.current) {
        clearTimeout(modalQueueTimerRef.current);
      }
    };
  }, []);

  // Edit Member State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPlanId, setEditPlanId] = useState('plan_1');
  const [editPlanFee, setEditPlanFee] = useState('');
  const [editAdmissionFee, setEditAdmissionFee] = useState('');
  const [editDiscount, setEditDiscount] = useState('');
  const [isPhotoSheetOpen, setIsPhotoSheetOpen] = useState(false);
  const [editDialog, setEditDialog] = useState<{ visible: boolean; title: string; message: string }>({
    visible: false,
    title: '',
    message: '',
  });

  const plans = useMemo(() => {
    return settings.plans && settings.plans.length > 0 ? settings.plans : DEFAULT_PLANS;
  }, [settings.plans]);

  const member = useMemo(() => {
    return members.find((m) => m.id === id);
  }, [members, id]);

  const editPlanOptions = useMemo(
    () => buildEditablePlanOptions(member, plans, settings),
    [member, plans, settings]
  );

  // Jio-Style Recharge Pack & Expiry Countdown Calculation
  const packInfo = useMemo(() => {
    if (!member) return null;
    const now = new Date();

    const startDateParsed = parseFlexibleDate(member.billingStartDate || member.joinedDate);
    const startDate = !isNaN(startDateParsed.getTime()) ? startDateParsed : now;

    let endDate: Date;
    if (member.nextDueDate) {
      const parsedEnd = parseFlexibleDate(member.nextDueDate);
      endDate = !isNaN(parsedEnd.getTime()) ? parsedEnd : now;
    } else {
      endDate = now;
    }

    const badge = computeMemberPackBadge({
      dueAmount: member.dueAmount,
      isArchived: Boolean(member.isArchived),
      isAbsent: member.isAbsent,
      absentMonthPolicy: settings.absentMonthPolicy,
      nextDueDate: member.nextDueDate,
      referenceDate: now,
    });
    const diffDays = badge.diffDays;

    const durationMonths = resolvePlanDurationMonths(
      member.plan,
      settings,
      member.planDurationMonths
    );
    const rewoundCycleIso = member.nextDueDate
      ? rewindDueDate(toLocalISODate(endDate), Math.max(1, durationMonths), startDate.getDate())
      : undefined;
    const rewoundCycleStart = rewoundCycleIso ? parseFlexibleDate(rewoundCycleIso) : undefined;
    const effectiveStart =
      rewoundCycleStart && !isNaN(rewoundCycleStart.getTime()) ? rewoundCycleStart : startDate;

    const startDateStr = formatFullDate(effectiveStart);
    const endDateStr = formatFullDate(endDate);

    const hasUnpaidDue =
      !member.isArchived &&
      !badge.isPaused &&
      Math.max(0, Number(member.dueAmount || 0)) > 0;
    const paidValidTillIso = hasUnpaidDue
      ? resolveLastPaidCycleEndIso(member, settings, now)
      : null;
    const paidValidTillDate = paidValidTillIso ? parseFlexibleDate(paidValidTillIso) : null;
    const paidValidTillStr =
      paidValidTillDate && !isNaN(paidValidTillDate.getTime())
        ? formatFullDate(paidValidTillDate)
        : null;
    const joinedDateParsed = parseFlexibleDate(member.joinedDate || member.billingStartDate || '');
    const joinedDateStr = !isNaN(joinedDateParsed.getTime())
      ? formatFullDate(joinedDateParsed)
      : member.joinedDate || startDateStr;

    // Queued Upcoming Plan (if advance credit exists)
    let upcomingPlan: {
      name: string;
      validity: string;
      advanceAmount: number;
    } | null = null;

    if (member.advanceCredit && member.advanceCredit > 0 && !member.isArchived) {
      const upcomingEndDateStr = calculateNextDueDate(
        toLocalISODate(endDate),
        durationMonths,
        settings.dueDatePolicy,
        startDate.getDate()
      );
      const upcomingEndParsed = parseFlexibleDate(upcomingEndDateStr);

      upcomingPlan = {
        name: member.plan || 'Standard Plan',
        validity: `${endDateStr} to ${formatFullDate(upcomingEndParsed)}`,
        advanceAmount: member.advanceCredit,
      };
    }

    return {
      startDateStr,
      endDateStr,
      diffDays,
      countdownBadgeText: badge.countdownBadgeText,
      countdownBadgeType: badge.countdownBadgeType,
      isPaused: badge.isPaused,
      isArchived: Boolean(member.isArchived),
      hasUnpaidDue,
      paidValidTillIso,
      paidValidTillStr,
      joinedDateStr,
      upcomingPlan,
    };
  }, [member, settings]);

  if (!isHydrated || !isSessionUnlocked) {
    return null;
  }

  if (!member) {
    return (
      <SafeAreaView style={styles.notFoundContainer} edges={['top']}>
        <View style={styles.topNav}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <ChevronLeft size={24} color="#1C1C1E" />
          </TouchableOpacity>
        </View>
        <View style={styles.notFoundContent}>
          <AlertCircle size={48} color="#8E8E93" />
          <Text style={styles.notFoundTitle}>Member Not Found</Text>
          <Text style={styles.notFoundSub}>
            This member record may have been removed or archived.
          </Text>
          <TouchableOpacity style={styles.goBackBtn} onPress={() => router.back()}>
            <Text style={styles.goBackBtnText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const hasDue = member.dueAmount > 0;
  const openMemberPayment = () => {
    if (member.isArchived && !hasDue) {
      showAlert({
        title: 'Restore Member First',
        message: 'Restore this member before collecting an advance or renewing their plan.',
        type: 'warning',
      });
      return;
    }
    setIsRecordOpen(true);
  };
  const isAbsentPaused = Boolean(member.isAbsent && settings.absentMonthPolicy);
  const netPlanFee = Math.max(
    0,
    resolveEffectivePlanFee(member.planFee, settings.monthlyFee) - (member.discount || 0)
  );

  const handleCall = () => {
    if (!member.phone) {
      showAlert({
        title: 'No Phone Number',
        message: 'This member does not have a registered mobile number.',
        type: 'warning',
      });
      return;
    }
    playTaptic('light');
    openPhoneDialer(member.phone).then((opened) => {
      if (!opened) {
        showAlert({
          title: 'Call Error',
          message: 'Could not open the phone dialer. Check the saved mobile number.',
          type: 'warning',
        });
      }
    });
  };

  const handleOpenWhatsApp = () => {
    if (!member.phone) {
      showAlert({
        title: 'No Phone Number',
        message: 'This member does not have a registered mobile number.',
        type: 'warning',
      });
      return;
    }
    playTaptic('light');
    setIsReminderOpen(true);
  };

  const handleDelete = () => {
    playTaptic('warning');
    setIsDeleteAlertOpen(true);
  };

  const handleUnarchive = async () => {
    if (!member) return;
    if (findDuplicatePhoneMember(members, member.phone, member.id)) {
      playTaptic('warning');
      showAlert({
        title: 'Duplicate Phone Number',
        message: `Cannot restore ${member.fullName} because another active member already uses +91 ${member.phone}.`,
        type: 'warning',
      });
      return;
    }
    if (!await unarchiveMember(member.id)) return;
    playTaptic('success');
    showAlert({
      title: 'Member Restored',
      message: `${member.fullName} has been restored to active members list.`,
      type: 'success',
    });
  };

  const handleOpenEdit = () => {
    if (!member || !canRunTap()) return;
    playTaptic('selection');
    setEditName(member.fullName);
    setEditPhone(member.phone || '');
    const matchedPlan = editPlanOptions.find((p) => p.name === member.plan);
    setEditPlanId(matchedPlan?.id || editPlanOptions[0]?.id || 'plan_1');
    setEditPlanFee(String(resolveEffectivePlanFee(member.planFee, settings.monthlyFee)));
    setEditAdmissionFee(
      member.admissionFee !== undefined ? String(member.admissionFee) : String(settings.admissionFee ?? 0)
    );
    setEditDiscount(member.discount ? String(member.discount) : '');
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!member) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      setEditDialog({
        visible: true,
        title: 'Name Required',
        message: 'Member full name cannot be empty.',
      });
      return;
    }

    if (editPhone.trim() && !isValidIndianPhone(editPhone.trim())) {
      setEditDialog({
        visible: true,
        title: 'Invalid Mobile Number',
        message: 'Mobile number must be a 10-digit number starting with 6, 7, 8, or 9.',
      });
      return;
    }

    const selectedPlan = editPlanOptions.find((p) => p.id === editPlanId) || editPlanOptions[0];
    if (member.isArchived && (selectedPlan.name !== member.plan ||
        (member.planDurationMonths && selectedPlan.durationMonths !== member.planDurationMonths))) {
      setEditDialog({ visible: true, title: 'Restore Member First', message: 'Restore this member before changing plans.' });
      return;
    }
    const parsedPlanFee = editPlanFee.trim()
      ? parseMoneyInput(editPlanFee, { allowZero: true })
      : resolveEffectivePlanFee(selectedPlan?.fee, settings.monthlyFee);
    if (parsedPlanFee === null) {
      setEditDialog({
        visible: true,
        title: 'Invalid Plan Fee',
        message: 'Plan fee must be between ₹0 and ₹1,00,00,000.',
      });
      return;
    }
    const feeNum = parsedPlanFee;
    const admFeeNum = editAdmissionFee.trim()
      ? parseMoneyInput(editAdmissionFee, { allowZero: true })
      : 0;
    const discountNum = editDiscount.trim()
      ? parseMoneyInput(editDiscount, { allowZero: true })
      : 0;
    if (admFeeNum === null || discountNum === null) {
      setEditDialog({
        visible: true,
        title: 'Invalid Amount',
        message: 'Admission fee and discount must be valid amounts between ₹0 and ₹1,00,00,000.',
      });
      return;
    }

    if ((feeNum === 0 && discountNum > 0) || (feeNum > 0 && discountNum >= feeNum)) {
      setEditDialog({
        visible: true,
        title: 'Invalid Discount',
        message: 'Plan discount cannot be equal to or greater than the membership plan fee.',
      });
      return;
    }

    const normalizedPhone = editPhone.trim() ? getStandardIndian10Digit(editPhone.trim()) : '';
    if (normalizedPhone) {
      const duplicate = findDuplicatePhoneMember(members, normalizedPhone, member.id);
      if (duplicate) {
        setEditDialog({
          visible: true,
          title: 'Duplicate Phone Number',
          message: `An active member (${duplicate.fullName}) already uses +91 ${normalizedPhone}.`,
        });
        return;
      }
    }

    const success = await updateMember(member.id, {
      fullName: trimmed,
      phone: normalizedPhone,
      plan: selectedPlan.name,
      planFee: feeNum,
      planDurationMonths: selectedPlan.durationMonths || 1,
      admissionFee: admFeeNum,
      discount: discountNum,
    });

    if (success) {
      playTaptic('success');
      setIsEditModalOpen(false);
      showAlert({
        title: 'Member Updated',
        message: `${trimmed}'s profile details have been successfully updated.`,
        type: 'success',
      });
    }
  };

  const handleGalleryPhoto = async () => {
    if (!member) return;
    setIsPhotoSheetOpen(false);
    playTaptic('light');
    try {
      const localUri = await pickAvatarFromGallery();
      if (localUri) {
        if (!await updateMemberPhoto(member.id, localUri)) return;
        playTaptic('success');
        showAlert({
          title: 'Photo Updated',
          message: 'Member profile photo has been updated.',
          type: 'success',
        });
      }
    } catch {
      showAlert({
        title: 'Gallery Error',
        message: 'Could not select and compress photo.',
        type: 'warning',
      });
    }
  };

  const handleCameraPhoto = async () => {
    if (!member) return;
    setIsPhotoSheetOpen(false);
    playTaptic('light');
    try {
      const localUri = await pickAvatarFromCamera();
      if (localUri) {
        if (!await updateMemberPhoto(member.id, localUri)) return;
        playTaptic('success');
        showAlert({
          title: 'Photo Updated',
          message: 'Member profile photo has been updated.',
          type: 'success',
        });
      }
    } catch {
      showAlert({
        title: 'Camera Error',
        message: 'Could not capture and compress photo.',
        type: 'warning',
      });
    }
  };

  const handleRemovePhoto = async () => {
    if (!member) return;
    setIsPhotoSheetOpen(false);
    playTaptic('light');
    if (!await updateMemberPhoto(member.id, undefined)) return;
    showAlert({
      title: 'Photo Removed',
      message: 'Member photo has been removed.',
      type: 'info',
    });
  };

  const handleToggleAbsent = async () => {
    if (!member) return;
    const wasAbsent = Boolean(member.isAbsent);
    if (await toggleMemberAbsent(member.id)) {
      playTaptic('success');
      showAlert({
        title: wasAbsent ? 'Member Resumed' : 'Marked Absent',
        message: wasAbsent
          ? `${member.fullName} is active again. Billing resumes from today.`
          : `${member.fullName}'s fees are paused until you mark them present again.`,
        type: 'success',
      });
    }
  };

  const confirmWaiveFee = async () => {
    if (!member) return;
    setIsWaiveAlertOpen(false);
    const success = await waiveMemberFee(member.id);
    if (success) {
      playTaptic('success');
      showAlert({
        title: 'Fee Waived',
        message: `${member.fullName}'s pending fee has been waived for this cycle.`,
        type: 'success',
      });
    }
  };

  const confirmDelete = async () => {
    setIsDeleteAlertOpen(false);
    if (!await deleteMember(member.id)) return;
    playTaptic('success');
    showAlert({
      title: 'Member Removed',
      message: `${member.fullName} has been removed from active members.`,
      type: 'success',
    });
    router.back();
  };

  const handleViewReceipt = (item: MemberHistoryItem) => {
    playTaptic('light');
    setActiveReceiptSlip(
      buildReceiptFromHistoryItem({
        item,
        member,
        settings,
        payments,
      })
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <GlassScreenBackdrop />
      {/* ========================================================
          1. NAVIGATION TOP BAR
          ======================================================== */}
      <View style={styles.topNav}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            if (!canNavigate()) return;
            router.back();
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ChevronLeft size={24} color="#1C1C1E" />
          <Text style={styles.backBtnText}>Members</Text>
        </TouchableOpacity>

        <Text style={styles.navTitle} numberOfLines={1}>
          {member.fullName}
        </Text>

        <View style={styles.topNavActions}>
          <TouchableOpacity
            style={styles.editTopNavPill}
            onPress={handleOpenEdit}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Pencil size={14} color="#007AFF" strokeWidth={2.3} />
            <Text style={styles.editTopNavText}>Edit</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.navActionBtn}
            onPress={() => {
              if (!canRunTap()) return;
              playTaptic('light');
              openMemberPayment();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <CreditCard size={19} color="#10B981" strokeWidth={2.2} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* ========================================================
            2. MEMBER PROFILE CARD
            ======================================================== */}
        <View style={styles.profileCard}>
          <View style={styles.avatarRow}>
            <TouchableOpacity
              style={styles.avatar}
              onPress={() => {
                playTaptic('selection');
                setIsPhotoSheetOpen(true);
              }}
              activeOpacity={0.8}
            >
              <MemberAvatar
                photoUri={member.photoUri}
                initials={member.initials}
                imageStyle={styles.avatarImage}
                textStyle={styles.avatarText}
              />
              <View style={styles.cameraIconBadge}>
                <Camera size={11} color="#FFFFFF" strokeWidth={2.4} />
              </View>
            </TouchableOpacity>

            <View style={styles.profileInfo}>
              <Text style={styles.fullName} numberOfLines={1}>
                {member.fullName}
              </Text>
              <Text style={styles.phoneText}>
                {member.phone ? `+91 ${member.phone}` : 'No mobile registered'}
              </Text>
              <Text style={styles.joinDateText}>
                Joined {member.joinedDate || 'Recently'}
              </Text>
            </View>
          </View>

          {/* Status Badge */}
          <View style={styles.statusBadgeRow}>
            {member.isArchived ? (
              <View style={styles.archivedBadge}>
                <Archive size={14} color="#6B7280" strokeWidth={2.5} />
                <Text style={styles.archivedBadgeText}>Archived Member</Text>
              </View>
            ) : isAbsentPaused ? (
              <View style={styles.pausedBadge}>
                <Clock size={14} color="#B45309" strokeWidth={2.5} />
                <Text style={styles.pausedBadgeText}>Absent • Fee Paused</Text>
              </View>
            ) : hasDue ? (
              <View style={styles.dueBadge}>
                <AlertCircle size={14} color="#BE123C" strokeWidth={2.5} />
                <Text style={styles.dueBadgeText}>
                  Pending Due: {formatRupees(member.dueAmount)}
                </Text>
              </View>
            ) : member.advanceCredit && member.advanceCredit > 0 ? (
              <View style={styles.advanceBadge}>
                <Sparkles size={14} color="#007AFF" strokeWidth={2.5} />
                <Text style={styles.advanceBadgeText}>
                  Advance Credit: ₹{member.advanceCredit}
                </Text>
              </View>
            ) : (
              <View style={styles.paidBadge}>
                <Check size={14} color="#16A34A" strokeWidth={3} />
                <Text style={styles.paidBadgeText}>Fees Fully Cleared</Text>
              </View>
            )}
          </View>

          {/* Action Circles Row */}
          <View style={styles.actionCirclesRow}>
            <ScalePressable style={styles.actionCircleBtn} onPress={handleCall} haptic="light">
              <GlassIconBadge tone="sapphire" size={46} style={{ borderRadius: 23 }}>
                <Phone size={18} color={TONE_ICON_COLOR.sapphire} strokeWidth={1.9} />
              </GlassIconBadge>
              <Text style={styles.actionCircleLabel}>Call</Text>
            </ScalePressable>

            <ScalePressable style={styles.actionCircleBtn} onPress={handleOpenWhatsApp} haptic="light">
              <GlassIconBadge tone="jade" size={46} style={{ borderRadius: 23 }}>
                <MessageSquare size={18} color={TONE_ICON_COLOR.jade} strokeWidth={1.9} />
              </GlassIconBadge>
              <Text style={[styles.actionCircleLabel, { color: TONE_ICON_COLOR.jade }]}>WhatsApp</Text>
            </ScalePressable>

            <ScalePressable
              style={styles.actionCircleBtn}
              onPress={() => {
                playTaptic('light');
                openMemberPayment();
              }}
              haptic="light"
            >
              <GlassIconBadge tone="emerald" size={46} style={{ borderRadius: 23 }}>
                <IndianRupee size={18} color={TONE_ICON_COLOR.emerald} strokeWidth={2} />
              </GlassIconBadge>
              <Text style={[styles.actionCircleLabel, { color: TONE_ICON_COLOR.emerald }]}>Pay Fee</Text>
            </ScalePressable>

            {member.isArchived ? (
              <ScalePressable style={styles.actionCircleBtn} onPress={handleUnarchive} haptic="success">
                <GlassIconBadge tone="emerald" size={46} style={{ borderRadius: 23 }}>
                  <RotateCcw size={18} color={TONE_ICON_COLOR.emerald} strokeWidth={1.9} />
                </GlassIconBadge>
                <Text style={[styles.actionCircleLabel, { color: TONE_ICON_COLOR.emerald }]}>Restore</Text>
              </ScalePressable>
            ) : (
              <ScalePressable style={styles.actionCircleBtn} onPress={handleDelete} haptic="warning">
                <GlassIconBadge tone="crimson" size={46} style={{ borderRadius: 23 }}>
                  <Trash2 size={18} color={TONE_ICON_COLOR.crimson} strokeWidth={1.9} />
                </GlassIconBadge>
                <Text style={[styles.actionCircleLabel, { color: TONE_ICON_COLOR.crimson }]}>Remove</Text>
              </ScalePressable>
            )}
          </View>
        </View>

        {/* ========================================================
            3. PRIMARY PAYMENT CTA BANNER
            ======================================================== */}
        {!member.isArchived && (
        <View style={styles.ctaBannerContainer}>
          {hasDue ? (
            <SwipeToWipeButton
              variant="due"
              label={`Clear Due (${formatRupees(member.dueAmount)})`}
              onPress={() => {
                playTaptic('light');
                openMemberPayment();
              }}
              onSwipeWipe={async () => {
                const prevDue = member.dueAmount;
                const snapshot = await wipeMemberDue(member.id);
                if (!snapshot) return;
                if (undoTimerRef.current) {
                  clearTimeout(undoTimerRef.current);
                }
                setWipedUndoState({
                  snapshot,
                  title: `Due wiped (${formatRupees(prevDue)})`,
                  subtitle: `Cleared with no record • ${snapshot.fullName}`,
                  key: Date.now(),
                });
                undoTimerRef.current = setTimeout(() => {
                  setWipedUndoState(null);
                  undoTimerRef.current = null;
                }, 3000);
              }}
              resetToken={wipedUndoState?.key ?? member.dueAmount}
            />
          ) : (() => {
            const todayIso = toLocalISODate(new Date());
            const durationMonths = resolvePlanDurationMonths(
              member.plan,
              settings,
              member.planDurationMonths
            );
            const joinedDayParsed = parseFlexibleDate(
              member.billingStartDate || member.joinedDate
            );
            const preferredCycleDay = !isNaN(joinedDayParsed.getTime())
              ? joinedDayParsed.getDate()
              : undefined;
            const rewoundOnce = member.nextDueDate
              ? rewindDueDate(member.nextDueDate, durationMonths, preferredCycleDay)
              : undefined;
            const canWipeAdvance =
              !member.isArchived &&
              ((member.advanceCredit || 0) > 0 || Boolean(rewoundOnce && rewoundOnce > todayIso));

            if (canWipeAdvance) {
              return (
                <SwipeToWipeButton
                  variant="advance"
                  label={`Pay Advance (₹${netPlanFee})`}
                  onPress={() => {
                    playTaptic('light');
                    openMemberPayment();
                  }}
                  onSwipeWipe={async () => {
                    const result = await wipeMemberAdvance(member.id);
                    if (!result) return;
                    if (undoTimerRef.current) {
                      clearTimeout(undoTimerRef.current);
                    }
                    setWipedUndoState({
                      snapshot: result.snapshot,
                      title: `${result.wipedLabel} wiped`,
                      subtitle: `Removed with no record • ${result.snapshot.fullName}`,
                      key: Date.now(),
                    });
                    undoTimerRef.current = setTimeout(() => {
                      setWipedUndoState(null);
                      undoTimerRef.current = null;
                    }, 3000);
                  }}
                  resetToken={wipedUndoState?.key ?? `${member.advanceCredit || 0}_${member.nextDueDate || ''}`}
                />
              );
            }

            return (
              <ScalePressable
                style={[
                  styles.primaryCtaBtn,
                  hasDue ? styles.primaryCtaBtnDue : styles.primaryCtaBtnAdvance,
                ]}
                onPress={() => {
                  playTaptic('light');
                  openMemberPayment();
                }}
                haptic="light"
              >
                <CreditCard size={20} color="#FFFFFF" strokeWidth={2.2} />
                <Text
                  style={styles.primaryCtaBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit={true}
                  minimumFontScale={0.78}
                >
                  {hasDue
                    ? `Clear Due (${formatRupees(member.dueAmount)})`
                    : `Pay Advance (₹${netPlanFee})`}
                </Text>
              </ScalePressable>
            );
          })()}

          {hasDue && (
            <ScalePressable
              style={styles.waiveCtaBtn}
              onPress={() => {
                playTaptic('selection');
                setIsWaiveAlertOpen(true);
              }}
              haptic="selection"
            >
              <Moon size={16} color="#007AFF" strokeWidth={2.2} />
              <Text style={styles.waiveCtaText}>Waive This Month&apos;s Fee</Text>
            </ScalePressable>
          )}

          {!member.isArchived && (settings.absentMonthPolicy || Boolean(member.isAbsent)) && (
            <ScalePressable
              style={styles.waiveCtaBtn}
              onPress={handleToggleAbsent}
              haptic="selection"
            >
              <CalendarOff size={16} color="#B45309" strokeWidth={2.2} />
              <Text style={[styles.waiveCtaText, { color: '#B45309' }]}>
                {member.isAbsent ? 'Mark Present (Resume Billing)' : 'Mark Absent (Pause Billing)'}
              </Text>
            </ScalePressable>
          )}
        </View>
        )}

        {/* ========================================================
            4A. JIO-STYLE ACTIVE PLAN & COUNTDOWN CARD
            ======================================================== */}
        {packInfo && (
          <View style={styles.jioPackCard}>
            {/* Header: Pack Status & Active Dot */}
            <View style={styles.jioPackHeaderRow}>
              <View style={styles.jioTagRow}>
                <View
                  style={[
                    styles.jioDot,
                    packInfo.countdownBadgeType === 'active'
                      ? styles.jioDotGreen
                      : packInfo.countdownBadgeType === 'warning'
                      ? styles.jioDotAmber
                      : styles.jioDotRed,
                  ]}
                />
                <Text style={styles.jioPackTagText}>
                  {packInfo.isArchived
                    ? 'ARCHIVED MEMBER'
                    : packInfo.countdownBadgeType === 'expired'
                    ? 'EXPIRED PLAN'
                    : packInfo.isPaused
                    ? 'ABSENT • FEE PAUSED'
                    : hasDue
                    ? 'PENDING DUE'
                    : 'ACTIVE MEMBERSHIP PACK'}
                </Text>
              </View>

              {/* Countdown Pill (e.g. "18 Days Left") */}
              <View
                style={[
                  styles.jioCountdownPill,
                  packInfo.countdownBadgeType === 'active'
                    ? styles.jioPillGreen
                    : packInfo.countdownBadgeType === 'warning'
                    ? styles.jioPillAmber
                    : styles.jioPillRed,
                ]}
              >
                <Clock
                  size={12}
                  color={
                    packInfo.countdownBadgeType === 'active'
                      ? '#15803D'
                      : packInfo.countdownBadgeType === 'warning'
                      ? '#B45309'
                      : '#DC2626'
                  }
                  strokeWidth={2.4}
                />
                <Text
                  style={[
                    styles.jioCountdownPillText,
                    packInfo.countdownBadgeType === 'active'
                      ? styles.jioPillTextGreen
                      : packInfo.countdownBadgeType === 'warning'
                      ? styles.jioPillTextAmber
                      : styles.jioPillTextRed,
                  ]}
                >
                  {packInfo.countdownBadgeText}
                </Text>
              </View>
            </View>

            {/* Plan Title & Monthly Price */}
            <View style={styles.jioPlanMainRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.jioPlanTitle}>{member.plan || 'Standard Plan'}</Text>
                <Text style={styles.jioValidityDates}>
                  {packInfo.hasUnpaidDue
                    ? packInfo.paidValidTillStr
                      ? `Paid valid till ${packInfo.paidValidTillStr}`
                      : `Joined ${packInfo.joinedDateStr} • First payment pending`
                    : `${packInfo.startDateStr} → ${packInfo.endDateStr}`}
                </Text>
              </View>
              <Text style={styles.jioPlanPrice}>{formatRupees(netPlanFee)}</Text>
            </View>

            {/* Expiry / Due Banner (Only when overdue or unpaid) */}
            {(hasDue || packInfo.countdownBadgeType === 'expired') && (
              <View
                style={[
                  styles.jioExpiryBanner,
                  packInfo.countdownBadgeType === 'expired' && styles.jioExpiryBannerExpired,
                ]}
              >
                <Text
                  style={[
                    styles.jioExpiryText,
                    packInfo.countdownBadgeType === 'expired' && styles.jioExpiryTextExpired,
                  ]}
                >
                  {hasDue && packInfo.diffDays > 0
                    ? packInfo.paidValidTillStr
                      ? `Pending Due: ${formatRupees(member.dueAmount)} • Unpaid since ${packInfo.paidValidTillStr}`
                      : `Pending Due: ${formatRupees(member.dueAmount)} • Payment awaiting clearance`
                    : hasDue
                    ? `Pending Due: ${formatRupees(member.dueAmount)} • Expired on ${packInfo.endDateStr}`
                    : `Due Date: ${packInfo.endDateStr}`}
                </Text>
              </View>
            )}

            {/* UPCOMING QUEUED PACK (When Advance is Paid!) */}
            {packInfo.upcomingPlan && (
              <View style={styles.jioQueuedSection}>
                <View style={styles.jioQueuedDivider} />
                <View style={styles.jioQueuedHeaderRow}>
                  <View style={styles.jioQueuedTagRow}>
                    <Sparkles size={13} color="#007AFF" strokeWidth={2.4} />
                    <Text style={styles.jioQueuedTagText}>UPCOMING QUEUED PLAN</Text>
                  </View>
                  <View style={styles.jioQueuedPill}>
                    <Text style={styles.jioQueuedPillText}>⚡ Advance Queued</Text>
                  </View>
                </View>

                <View style={styles.jioQueuedBodyRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.jioQueuedTitle}>{packInfo.upcomingPlan.name}</Text>
                    <Text style={styles.jioQueuedValidity}>
                      Validity: {packInfo.upcomingPlan.validity}
                    </Text>
                  </View>
                  <Text style={styles.jioQueuedAdvancePrice}>
                    ₹{packInfo.upcomingPlan.advanceAmount}
                  </Text>
                </View>
                <Text style={styles.jioQueuedSubtext}>
                  Will activate automatically when current plan ends on {packInfo.endDateStr}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* ========================================================
            4. MEMBERSHIP PLAN & DUE DETAILS CARD
            ======================================================== */}
        <View style={styles.detailsCard}>
          <Text style={styles.cardSectionTitle}>MEMBERSHIP &amp; BILLING</Text>

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <View style={styles.detailIconBox}>
                <Tag size={15} color="#0066FF" strokeWidth={2} />
              </View>
              <Text style={styles.detailLabel}>Active Plan</Text>
            </View>
            <Text style={styles.detailValue}>{member.plan || 'Standard'}</Text>
          </View>

          <View style={styles.detailDivider} />

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <View style={styles.detailIconBox}>
                <IndianRupee size={15} color="#0066FF" strokeWidth={2} />
              </View>
              <Text style={styles.detailLabel}>Plan Fee</Text>
            </View>
            <Text style={styles.detailValue}>
              {formatRupees(resolveEffectivePlanFee(member.planFee, settings.monthlyFee))}
              {member.discount ? ` (-₹${member.discount} discount)` : ''}
            </Text>
          </View>

          <View style={styles.detailDivider} />

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <View style={styles.detailIconBox}>
                <Calendar size={15} color="#64748B" strokeWidth={2} />
              </View>
              <Text style={styles.detailLabel}>
                {hasDue && packInfo?.diffDays && packInfo.diffDays > 0 && !isAbsentPaused && !member.isArchived
                  ? packInfo.paidValidTillStr
                    ? 'Due Since'
                    : 'Payment Status'
                  : 'Next Due Date'}
              </Text>
            </View>
            <Text
              style={[
                styles.detailValue,
                member.isArchived || isAbsentPaused
                  ? styles.detailValue
                  : hasDue
                  ? styles.detailValueOverdue
                  : styles.detailValueGreen,
              ]}
            >
              {hasDue && packInfo?.diffDays && packInfo.diffDays > 0 && !isAbsentPaused && !member.isArchived
                ? packInfo.paidValidTillIso
                  ? `${formatDate(parseFlexibleDate(packInfo.paidValidTillIso))} (Due Now)`
                  : 'Due Immediately'
                : member.nextDueDate
                ? formatDate(parseFlexibleDate(member.nextDueDate))
                : '—'}
            </Text>
          </View>

          <View style={styles.detailDivider} />

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <View style={styles.detailIconBox}>
                <ShieldCheck size={15} color="#059669" strokeWidth={2} />
              </View>
              <Text style={styles.detailLabel}>Admission Fee</Text>
            </View>
            {(() => {
              const admInfo = resolveAdmissionDisplay(member, settings);
              return (
                <Text style={[styles.detailValue, { color: admInfo.toneColor }]}>
                  {admInfo.label}
                </Text>
              );
            })()}
          </View>

          <View style={styles.detailDivider} />

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <View style={styles.detailIconBox}>
                <Clock size={15} color="#64748B" strokeWidth={2} />
              </View>
              <Text style={styles.detailLabel}>Total Paid Lifetime</Text>
            </View>
            <Text style={styles.detailValueBold}>{formatRupees(member.totalPaid || 0)}</Text>
          </View>
        </View>

        {/* ========================================================
            5. PAYMENT & RENEWAL HISTORY
            ======================================================== */}
        <View style={styles.historyCard}>
          <Text style={styles.cardSectionTitle}>PAYMENT HISTORY</Text>

          {member.history && member.history.length > 0 ? (
            member.history.map((item, idx) => {
              const isCleared = item.status === 'Cleared';
              const isRefunded = (item.details || '').toUpperCase().includes('(REFUNDED)');
              return (
                <View key={item.id || idx}>
                  <ScalePressable
                    style={styles.historyRow}
                    onPress={() => handleViewReceipt(item)}
                    scaleTo={0.98}
                    haptic="none"
                  >
                    <GlassIconBadge tone={isCleared && !isRefunded ? 'emerald' : 'crimson'} size={38}>
                      <Receipt
                        size={17}
                        color={isCleared && !isRefunded ? TONE_ICON_COLOR.emerald : TONE_ICON_COLOR.crimson}
                        strokeWidth={1.9}
                      />
                    </GlassIconBadge>

                    <View style={styles.historyInfo}>
                      <Text style={styles.historyTitle} numberOfLines={1}>
                        {item.details || `${member.plan} Payment`}
                      </Text>
                      <Text style={styles.historySub} numberOfLines={1}>
                        {item.date} • {item.mode || 'UPI'}
                        {item.receiptNumber ? ` • ${item.receiptNumber}` : ''}
                      </Text>
                    </View>

                    <View style={styles.historyRight}>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text
                          style={[
                            styles.historyAmount,
                            isRefunded && { color: '#94A3B8', textDecorationLine: 'line-through' },
                          ]}
                        >
                          {formatRupees(
                            item.status === 'Pending'
                              ? item.remainingBalance ?? item.totalFee ?? (item.amount || 0)
                              : isRefunded
                              ? item.amount && item.amount > 0
                                ? item.amount
                                : item.totalFee || 0
                              : item.amount || 0
                          )}
                        </Text>
                        <Text
                          style={[
                            styles.historyStatusText,
                            isCleared && !isRefunded
                              ? styles.historyStatusCleared
                              : styles.historyStatusPending,
                          ]}
                        >
                          {isRefunded ? 'Refunded' : item.status}
                        </Text>
                      </View>
                      <View style={styles.chevronGlassPill}>
                        <ChevronRight size={14} color="#64748B" strokeWidth={2.4} />
                      </View>
                    </View>
                  </ScalePressable>
                  {idx < member.history.length - 1 && <View style={styles.historyDivider} />}
                </View>
              );
            })
          ) : (
            <View style={styles.historyEmpty}>
              <Receipt size={30} color="#CBD5E1" />
              <Text style={styles.historyEmptyTitle}>No payments yet</Text>
              <Text style={styles.historyEmptySub}>
                Receipts will appear here.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Record Payment Modal */}
      <RecordPaymentModal
        visible={isRecordOpen}
        onClose={() => setIsRecordOpen(false)}
        members={members}
        preSelectedMemberId={member.id}
        onRecord={async (mId, amount, mode, note) => {
          const receipt = await recordCustomPayment(mId, amount, mode, note);
          if (!receipt) return false;
          if (modalQueueTimerRef.current) clearTimeout(modalQueueTimerRef.current);
          modalQueueTimerRef.current = setTimeout(() => {
            setActiveReceiptSlip(receipt);
          }, 280);
          return true;
        }}
      />

      {/* WhatsApp Reminder Modal */}
      <WhatsAppReminderModal
        visible={isReminderOpen}
        onClose={() => setIsReminderOpen(false)}
        member={member}
        gymName={settings.gymName}
        template={settings.whatsAppTemplate}
        monthlyFee={settings.monthlyFee}
      />

      {/* Thermal Receipt Slip Modal */}
      <ReceiptSlipModal
        receipt={activeReceiptSlip}
        visible={activeReceiptSlip !== null}
        onClose={() => setActiveReceiptSlip(null)}
      />

      {/* Delete Confirmation Alert */}
      <RoyalAlertDialog
        visible={isDeleteAlertOpen}
        title="Remove Member?"
        message={`Are you sure you want to remove ${member.fullName}? You can still undo this from the overview screen.`}
        confirmText="Remove Member"
        cancelText="Cancel"
        onConfirm={confirmDelete}
        onCancel={() => setIsDeleteAlertOpen(false)}
      />

      {/* Waive Fee Confirmation Alert */}
      <RoyalAlertDialog
        visible={isWaiveAlertOpen}
        title="Waive Pending Fee?"
        message={`Waive ${formatRupees(member.dueAmount)} for ${member.fullName}? Their pending balance will be marked as Waived (₹0) and the billing cycle will advance.`}
        confirmText="Waive Fee"
        cancelText="Cancel"
        onConfirm={confirmWaiveFee}
        onCancel={() => setIsWaiveAlertOpen(false)}
      />

      {/* Photo Picker Bottom Action Sheet */}
      <Modal
        visible={isPhotoSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsPhotoSheetOpen(false)}
      >
        <Pressable style={styles.photoOverlay} onPress={() => setIsPhotoSheetOpen(false)}>
          <Pressable style={styles.photoActionSheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.photoSheetHeader}>UPDATE MEMBER AVATAR</Text>

            <TouchableOpacity style={styles.photoSheetOption} onPress={handleCameraPhoto} activeOpacity={0.7}>
              <Camera size={20} color="#007AFF" strokeWidth={2.2} />
              <Text style={styles.photoSheetOptionText}>Take Photo (Camera)</Text>
            </TouchableOpacity>

            <View style={styles.divider} />

            <TouchableOpacity style={styles.photoSheetOption} onPress={handleGalleryPhoto} activeOpacity={0.7}>
              <ImageIcon size={20} color="#111827" strokeWidth={2.2} />
              <Text style={styles.photoSheetOptionText}>Choose from Gallery</Text>
            </TouchableOpacity>

            {member.photoUri ? (
              <>
                <View style={styles.divider} />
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
      </Modal>

      {/* Edit Member Profile Modal Sheet */}
      <Modal
        visible={isEditModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsEditModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.editSheetOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setIsEditModalOpen(false)} />
            <View style={styles.editSheet}>
              <View style={styles.handleBar} />

              <View style={styles.editSheetHeader}>
                <Text style={styles.editSheetTitle}>Edit Member Profile</Text>
                <TouchableOpacity
                  onPress={() => setIsEditModalOpen(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {/* Full Name */}
                <View style={styles.editFieldGroup}>
                  <Text style={styles.editFieldLabel}>Full Name</Text>
                  <TextInput
                    style={styles.editTextInput}
                    value={editName}
                    onChangeText={setEditName}
                    placeholder="Enter member's full name"
                    placeholderTextColor="#94A3B8"
                  />
                </View>

                {/* Phone Number */}
                <View style={styles.editFieldGroup}>
                  <Text style={styles.editFieldLabel}>Phone Number</Text>
                  <View style={styles.editPhoneRow}>
                    <Text style={styles.editPhonePrefix}>+91</Text>
                    <TextInput
                      style={styles.editPhoneInput}
                      value={editPhone}
                      onChangeText={setEditPhone}
                      placeholder="Enter 10-digit mobile number"
                      placeholderTextColor="#94A3B8"
                      keyboardType="phone-pad"
                      maxLength={16}
                    />
                  </View>
                </View>

                {/* Plan Selection */}
                <View style={styles.editFieldGroup}>
                  <Text style={styles.editFieldLabel}>Membership Plan</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.editPlansScroll}>
                    {editPlanOptions.map((p) => {
                      const isSelected = p.id === editPlanId;
                      return (
                        <TouchableOpacity
                          key={p.id}
                          style={[styles.editPlanChip, isSelected && styles.editPlanChipActive]}
                          onPress={() => {
                            playTaptic('selection');
                            setEditPlanId(p.id);
                            setEditPlanFee(String(p.fee));
                          }}
                        >
                          <Text style={[styles.editPlanChipText, isSelected && styles.editPlanChipTextActive]}>
                            {p.name} (₹{p.fee})
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Plan Fee */}
                <View style={styles.editFieldGroup}>
                  <Text style={styles.editFieldLabel}>Plan Fee (₹)</Text>
                  <TextInput
                    style={styles.editTextInput}
                    value={editPlanFee}
                    onChangeText={(v) => setEditPlanFee(sanitizeMoneyInputText(v))}
                    placeholder="Enter plan fee in ₹"
                    placeholderTextColor="#94A3B8"
                    keyboardType="decimal-pad"
                  />
                </View>

                {/* Admission Fee */}
                <View style={styles.editFieldGroup}>
                  <Text style={styles.editFieldLabel}>Admission Fee (₹)</Text>
                  <TextInput
                    style={styles.editTextInput}
                    value={editAdmissionFee}
                    onChangeText={(v) => setEditAdmissionFee(sanitizeMoneyInputText(v))}
                    placeholder="Enter admission fee in ₹"
                    placeholderTextColor="#94A3B8"
                    keyboardType="decimal-pad"
                  />
                </View>

                {/* Special Discount */}
                <View style={styles.editFieldGroup}>
                  <Text style={styles.editFieldLabel}>Special Discount (₹)</Text>
                  <TextInput
                    style={styles.editTextInput}
                    value={editDiscount}
                    onChangeText={(v) => setEditDiscount(sanitizeMoneyInputText(v))}
                    placeholder="Enter discount in ₹ (optional)"
                    placeholderTextColor="#94A3B8"
                    keyboardType="decimal-pad"
                  />
                </View>

                {/* Save Button */}
                <ScalePressable style={styles.editSaveBtn} onPress={handleSaveEdit} haptic="success">
                  <Check size={18} color="#FFFFFF" strokeWidth={2.8} />
                  <Text style={styles.editSaveBtnText}>Save Member Changes</Text>
                </ScalePressable>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
        <RoyalAlertDialog
          inline
          visible={editDialog.visible}
          title={editDialog.title}
          message={editDialog.message}
          onConfirm={() => setEditDialog((prev) => ({ ...prev, visible: false }))}
        />
      </Modal>

      {/* Chrome-Style 3s Bottom Undo Snackbar after wiping a due or advance */}
      <ChromeUndoSnackbar
        visible={Boolean(wipedUndoState)}
        title={wipedUndoState ? wipedUndoState.title : ''}
        subtitle={wipedUndoState ? wipedUndoState.subtitle : undefined}
        durationMs={3000}
        onUndo={async () => {
          if (undoTimerRef.current) {
            clearTimeout(undoTimerRef.current);
            undoTimerRef.current = null;
          }
          if (wipedUndoState) {
            await restoreMemberSnapshot(wipedUndoState.snapshot);
            playTaptic('selection');
          }
          setWipedUndoState(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#EEF3FB',
  },
  notFoundContainer: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  notFoundContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  notFoundTitle: {
    fontSize: 20,
    fontFamily: Fonts.extraBold,
    color: '#1C1C1E',
    marginTop: 16,
  },
  notFoundSub: {
    fontSize: 14,
    fontFamily: Fonts.regular,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 24,
  },
  goBackBtn: {
    ...GlassPrimaryButton,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },
  goBackBtnText: {
    color: '#FFFFFF',
    fontFamily: Fonts.bold,
    fontSize: 15,
  },

  /* Top Navigation */
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.72)',
    borderBottomWidth: 1,
    borderBottomColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.9)' : 'rgba(255, 255, 255, 0.9)',
    ...Platform.select({
      web: {
        backdropFilter: 'blur(18px) saturate(170%)',
      },
    }),
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backBtnText: {
    fontSize: 16,
    fontFamily: Fonts.semiBold,
    color: '#1C1C1E',
  },
  navTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 17,
    fontFamily: Fonts.bold,
    color: '#1C1C1E',
    textAlign: 'center',
    marginHorizontal: 8,
  },
  navActionBtn: {
    ...GlassPillButton,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topNavActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },

  scrollContent: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },

  /* Profile Card */
  profileCard: {
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.78)',
    borderRadius: 24,
    padding: 20,
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 20,
    elevation: 2,
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.85)' : 'rgba(255, 255, 255, 0.96)',
    ...Platform.select({
      web: {
        backdropFilter: 'blur(20px) saturate(170%)',
      },
    }),
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#EBF4FF',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 3,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 34,
  },
  cameraIconBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#007AFF',
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  avatarText: {
    fontSize: 24,
    fontFamily: Fonts.extraBold,
    color: '#007AFF',
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
  },
  editTopNavPill: {
    ...GlassPillButton,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(239, 246, 255, 0.92)',
    borderColor: 'rgba(191, 219, 254, 0.95)',
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
  },
  editTopNavText: {
    fontSize: 13.5,
    fontFamily: Fonts.bold,
    color: '#007AFF',
  },
  fullName: {
    fontSize: 21,
    fontFamily: Fonts.extraBold,
    color: '#0F172A',
    letterSpacing: -0.4,
  },
  phoneText: {
    fontSize: 14,
    fontFamily: Fonts.medium,
    color: '#4B5563',
    marginTop: 3,
  },
  joinDateText: {
    fontSize: 12,
    fontFamily: Fonts.regular,
    color: '#9CA3AF',
    marginTop: 2,
  },

  /* Status Badge Row */
  statusBadgeRow: {
    marginTop: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  dueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF1F2',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  dueBadgeText: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    color: '#BE123C',
  },
  pausedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  pausedBadgeText: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    color: '#B45309',
  },
  archivedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  archivedBadgeText: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    color: '#6B7280',
  },
  advanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  advanceBadgeText: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    color: '#007AFF',
  },
  paidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DEF7EC',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  paidBadgeText: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    color: '#16A34A',
  },

  /* Action Circles */
  actionCirclesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  actionCircleBtn: {
    flex: 1,
    minWidth: 52,
    alignItems: 'center',
    gap: 7,
  },
  actionCircleLabel: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: '#4B5563',
  },

  /* CTA Banner Container */
  ctaBannerContainer: {
    alignItems: 'center',
    gap: 6,
  },
  primaryCtaBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 15,
    borderRadius: 18,
  },
  primaryCtaBtnDue: {
    ...GlassRoseButton,
  },
  primaryCtaBtnAdvance: {
    ...GlassPrimaryButton,
  },
  primaryCtaBtnText: {
    fontSize: 17,
    fontFamily: Fonts.extraBold,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  ctaSubtext: {
    fontSize: 12,
    fontFamily: Fonts.medium,
    color: '#8E8E93',
    textAlign: 'center',
  },
  waiveCtaBtn: {
    ...GlassPillButton,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    marginTop: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(239, 246, 255, 0.92)',
    borderColor: 'rgba(191, 219, 254, 0.95)',
  },
  waiveCtaText: {
    fontSize: 14,
    fontFamily: Fonts.bold,
    color: '#007AFF',
  },

  /* Jio-Style Active Pack Card */
  jioPackCard: {
    ...GlassSurface,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderRadius: 24,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(0, 102, 255, 0.14)',
  },
  jioPackHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  jioTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  jioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  jioDotGreen: {
    backgroundColor: '#16A34A',
  },
  jioDotAmber: {
    backgroundColor: '#D97706',
  },
  jioDotRed: {
    backgroundColor: '#DC2626',
  },
  jioPackTagText: {
    fontSize: 11,
    fontFamily: Fonts.extraBold,
    letterSpacing: 1.2,
    color: '#64748B',
  },
  jioCountdownPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  jioPillGreen: {
    backgroundColor: '#DCFCE7',
  },
  jioPillAmber: {
    backgroundColor: '#FEF3C7',
  },
  jioPillRed: {
    backgroundColor: '#FEE2E2',
  },
  jioCountdownPillText: {
    fontSize: 12,
    fontFamily: Fonts.extraBold,
  },
  jioPillTextGreen: {
    color: '#15803D',
  },
  jioPillTextAmber: {
    color: '#B45309',
  },
  jioPillTextRed: {
    color: '#DC2626',
  },
  jioPlanMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  jioPlanTitle: {
    fontSize: 19,
    fontFamily: Fonts.extraBold,
    color: '#111827',
    letterSpacing: -0.3,
  },
  jioValidityDates: {
    fontSize: 13,
    fontFamily: Fonts.semiBold,
    color: '#0066FF',
    marginTop: 3,
  },
  jioPlanPrice: {
    fontSize: 20,
    fontFamily: Fonts.extraBold,
    color: '#111827',
  },
  jioExpiryBanner: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  jioExpiryBannerExpired: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECDD3',
  },
  jioExpiryText: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: '#475569',
  },
  jioExpiryTextExpired: {
    color: '#BE123C',
  },
  jioQueuedSection: {
    marginTop: 16,
  },
  jioQueuedDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginBottom: 14,
  },
  jioQueuedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  jioQueuedTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  jioQueuedTagText: {
    fontSize: 11,
    fontFamily: Fonts.extraBold,
    letterSpacing: 1.1,
    color: '#0066FF',
  },
  jioQueuedPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  jioQueuedPillText: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: '#0066FF',
  },
  jioQueuedBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  jioQueuedTitle: {
    fontSize: 16,
    fontFamily: Fonts.bold,
    color: '#1E293B',
  },
  jioQueuedValidity: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: '#64748B',
    marginTop: 2,
  },
  jioQueuedAdvancePrice: {
    fontSize: 16,
    fontFamily: Fonts.extraBold,
    color: '#0066FF',
  },
  jioQueuedSubtext: {
    fontSize: 11,
    fontFamily: Fonts.regular,
    color: '#94A3B8',
    marginTop: 6,
  },

  /* Details Card */
  detailsCard: {
    ...GlassSurface,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderRadius: 24,
    padding: 20,
  },
  cardSectionTitle: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: '#8E8E93',
    letterSpacing: 1.2,
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  detailLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  detailIconBox: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: 'rgba(241, 245, 249, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailLabel: {
    fontSize: 14,
    color: '#4B5563',
    fontFamily: Fonts.medium,
  },
  detailValue: {
    fontSize: 15,
    fontFamily: Fonts.semiBold,
    color: '#111827',
  },
  detailValueBold: {
    fontSize: 16,
    fontFamily: Fonts.extraBold,
    color: '#111827',
  },
  detailValueOverdue: {
    color: '#BE123C',
    fontFamily: Fonts.bold,
  },
  detailValueGreen: {
    color: '#16A34A',
    fontFamily: Fonts.bold,
  },
  detailDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
  },

  /* History Card */
  historyCard: {
    ...GlassSurface,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderRadius: 24,
    padding: 20,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  historyInfo: {
    flex: 1,
    minWidth: 0,
  },
  historyTitle: {
    fontSize: 14,
    fontFamily: Fonts.semiBold,
    color: '#111827',
  },
  historySub: {
    fontSize: 12,
    fontFamily: Fonts.regular,
    color: '#6B7280',
    marginTop: 2,
  },
  historyRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chevronGlassPill: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(241, 245, 249, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyAmount: {
    fontSize: 15,
    fontFamily: Fonts.bold,
    color: '#111827',
  },
  historyStatusText: {
    fontSize: 11,
    fontFamily: Fonts.semiBold,
    marginTop: 2,
  },
  historyStatusCleared: {
    color: '#16A34A',
  },
  historyStatusPending: {
    color: '#BE123C',
  },
  historyDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
  },
  historyEmpty: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  historyEmptyTitle: {
    fontSize: 15,
    fontFamily: Fonts.semiBold,
    color: '#4B5563',
  },
  historyEmptySub: {
    fontSize: 13,
    fontFamily: Fonts.regular,
    color: '#9CA3AF',
    textAlign: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E5EA',
  },

  /* Photo Sheet */
  photoOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  photoActionSheet: {
    width: '100%',
    ...GlassSurface,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 24,
    padding: 16,
    marginBottom: 16,
  },
  photoSheetHeader: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    letterSpacing: 0.8,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 10,
  },
  photoSheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  photoSheetOptionText: {
    fontSize: 16,
    fontFamily: Fonts.semiBold,
    color: '#111827',
  },
  photoSheetCancelBtn: {
    ...GlassPillButton,
    marginTop: 10,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  photoSheetCancelText: {
    fontSize: 16,
    fontFamily: Fonts.bold,
    color: '#111827',
  },

  /* Edit Member Profile Sheet */
  editSheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  editSheet: {
    ...GlassSurface,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '90%',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 34,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  handleBar: {
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#E2E8F0',
    alignSelf: 'center',
    marginBottom: 12,
  },
  editSheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5EA',
    marginBottom: 16,
  },
  editSheetTitle: {
    fontSize: 18,
    fontFamily: Fonts.extraBold,
    color: '#111827',
  },
  editFieldGroup: {
    marginBottom: 14,
  },
  editFieldLabel: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: '#64748B',
    letterSpacing: 0.8,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  editTextInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#0F172A',
    fontFamily: Fonts.semiBold,
  },
  editPhoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
  },
  editPhonePrefix: {
    fontSize: 16,
    fontFamily: Fonts.bold,
    color: '#64748B',
    marginRight: 6,
  },
  editPhoneInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 16,
    color: '#0F172A',
    fontFamily: Fonts.semiBold,
  },
  editPlansScroll: {
    gap: 8,
    paddingVertical: 4,
  },
  editPlanChip: {
    ...GlassPillButton,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  editPlanChipActive: {
    ...GlassPrimaryButton,
  },
  editPlanChipText: {
    fontSize: 13,
    fontFamily: Fonts.semiBold,
    color: '#334155',
  },
  editPlanChipTextActive: {
    color: '#FFFFFF',
    fontFamily: Fonts.bold,
  },
  editSaveBtn: {
    ...GlassPrimaryButton,
    borderRadius: 16,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
  },
  editSaveBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontFamily: Fonts.bold,
  },
});
