import React, { useState, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  ScrollView,
  Linking,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {
  X,
  Phone,
  MessageCircle,
  MessageSquare,
  Trash2,
  CreditCard,
  ChevronLeft,
  Moon,
  Camera,
  Image as ImageIcon,
  Receipt,
  ChevronRight,
  Archive,
  Pencil,
  Check,
} from 'lucide-react-native';
import { Member, MemberHistoryItem, PaymentReceipt } from '../types';
import { formatRupees, isValidIndianPhone, getStandardIndian10Digit } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from './animated/ScalePressable';
import { ReceiptSlipModal } from './ReceiptSlipModal';
import { RoyalActionSheet, RoyalAlertDialog } from './RoyalActionSheet';
import { MemberAvatar } from './MemberAvatar';
import { useGym, DEFAULT_PLANS } from '../context/GymContext';
import {
  pickAvatarFromCamera,
  pickAvatarFromGallery,
  deleteLocalAvatarFile,
} from '../utils/avatarStorage';
import { styles } from './MemberDetailModal.styles';

interface MemberDetailModalProps {
  member: Member | null;
  visible: boolean;
  onClose: () => void;
  onOpenRecord: (memberId: string) => void;
  onOpenReminder: (member: Member) => void;
  onDeleteMember: (memberId: string, purgePayments?: boolean) => void;
  onWaiveFee?: (memberId: string) => void;
  onToggleAbsent?: (memberId: string) => void;
}

export const MemberDetailModal: React.FC<MemberDetailModalProps> = ({
  member,
  visible,
  onClose,
  onOpenRecord,
  onOpenReminder,
  onDeleteMember,
  onWaiveFee,
  onToggleAbsent,
}) => {
  const { settings, payments, updateMemberPhoto, updateMember } = useGym();
  const plans = settings.plans && settings.plans.length > 0 ? settings.plans : DEFAULT_PLANS;
  const [isPhotoSheetOpen, setIsPhotoSheetOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPlanId, setEditPlanId] = useState('');
  const [editPlanFee, setEditPlanFee] = useState('');
  const [editAdmissionFee, setEditAdmissionFee] = useState('');
  const [editDiscount, setEditDiscount] = useState('');
  const [selectedSlipReceipt, setSelectedSlipReceipt] = useState<PaymentReceipt | null>(null);
  const [removeSheetVisible, setRemoveSheetVisible] = useState(false);
  const [waiveSheetVisible, setWaiveSheetVisible] = useState(false);
  const [alertDialog, setAlertDialog] = useState<{
    visible: boolean;
    title: string;
    message: string;
  }>({
    visible: false,
    title: '',
    message: '',
  });



  const memberPayments = useMemo(() => {
    if (!member) return [];
    return payments.filter((p) => p.memberId === member.id);
  }, [payments, member]);

  const memberPaymentsTotal = useMemo(() => {
    return memberPayments
      .filter((p) => (!p.status || p.status === 'Completed') && p.subMode !== 'Advance Credit')
      .reduce((sum: number, p: { amount: number }) => sum + p.amount, 0);
  }, [memberPayments]);

  if (!member) return null;

  // Handle Avatar Photo Actions (Camera, Gallery, Remove) with 400x400 @ 0.7 JPEG compression
  const handleCameraPhoto = async () => {
    setIsPhotoSheetOpen(false);
    playTaptic('light');
    try {
      const newUri = await pickAvatarFromCamera();
      if (newUri) {
        if (member.photoUri) await deleteLocalAvatarFile(member.photoUri);
        updateMemberPhoto(member.id, newUri);
        playTaptic('success');
      }
    } catch {
      setAlertDialog({
        visible: true,
        title: 'Camera Error',
        message: 'Could not capture and compress photo.',
      });
    }
  };

  const handleGalleryPhoto = async () => {
    setIsPhotoSheetOpen(false);
    playTaptic('light');
    try {
      const newUri = await pickAvatarFromGallery();
      if (newUri) {
        if (member.photoUri) await deleteLocalAvatarFile(member.photoUri);
        updateMemberPhoto(member.id, newUri);
        playTaptic('success');
      }
    } catch {
      setAlertDialog({
        visible: true,
        title: 'Gallery Error',
        message: 'Could not select and compress photo.',
      });
    }
  };

  const handleRemoveAvatarPhoto = async () => {
    setIsPhotoSheetOpen(false);
    playTaptic('warning');
    if (member.photoUri) {
      await deleteLocalAvatarFile(member.photoUri);
    }
    updateMemberPhoto(member.id, undefined);
  };

  // Convert any Payment History item into a PaymentReceipt and open ReceiptSlipModal
  const handleOpenHistoryReceipt = (h: MemberHistoryItem) => {
    playTaptic('selection');
    const matchedTxn = h.receiptNumber
      ? payments.find((p) => p.receiptNumber === h.receiptNumber)
      : undefined;

    const inferredMode =
      h.mode ||
      matchedTxn?.mode ||
      (h.details.toLowerCase().includes('cash') ? 'CASH' : 'UPI');

    const remainingDue =
      typeof h.remainingBalance === 'number'
        ? h.remainingBalance
        : typeof matchedTxn?.remainingBalance === 'number'
        ? matchedTxn.remainingBalance
        : h.status === 'Pending'
        ? h.amount || member.dueAmount
        : h.status === 'Partial'
        ? Math.max(0, (member.planFee || 500) - h.amount)
        : 0;

    const totalFee =
      typeof h.totalFee === 'number' && h.totalFee > 0
        ? h.totalFee
        : typeof matchedTxn?.totalFee === 'number' && matchedTxn.totalFee > 0
        ? matchedTxn.totalFee
        : h.amount + remainingDue || member.planFee || 500;

    const receiptObj: PaymentReceipt = {
      receiptNumber: h.receiptNumber || matchedTxn?.receiptNumber || `STATEMENT-${member.id}`,
      date: h.date || h.monthYear || '—',
      time: matchedTxn?.time || '',
      memberName: member.fullName,
      phone: member.phone,
      memberId: member.id,
      amount: h.status === 'Pending' ? 0 : h.amount,
      totalFee,
      mode: inferredMode,
      plan: h.planName || member.plan,
      periodLabel: h.monthYear,
      gymName: settings.gymName || 'Royal Gym',
      location: settings.gymAddress || settings.location || '',
      remainingDue,
      status: h.status === 'Waived' ? 'Waived' : matchedTxn?.status,
    };

    setSelectedSlipReceipt(receiptObj);
  };

  const handleCall = async () => {
    if (!member.phone.trim()) {
      setAlertDialog({
        visible: true,
        title: 'No Phone',
        message: 'No contact number available for this member.',
      });
      return;
    }
    playTaptic('light');
    try {
      const cleanPhone = member.phone.replace(/[^0-9+]/g, '');
      const url = `tel:${cleanPhone}`;
      await Linking.openURL(url);
    } catch {
      setAlertDialog({
        visible: true,
        title: 'Call Error',
        message: 'Could not open the phone dialer.',
      });
    }
  };

  const handleSMS = async () => {
    if (!member.phone.trim()) {
      setAlertDialog({
        visible: true,
        title: 'No Phone',
        message: 'No contact number available for this member.',
      });
      return;
    }
    playTaptic('light');
    try {
      const cleanPhone = member.phone.replace(/[^0-9+]/g, '');
      const url = `sms:${cleanPhone}`;
      await Linking.openURL(url);
    } catch {
      setAlertDialog({
        visible: true,
        title: 'SMS Error',
        message: 'Could not open messaging.',
      });
    }
  };

  const handleDelete = () => {
    playTaptic('light');
    setRemoveSheetVisible(true);
  };

  const handleOpenEdit = () => {
    if (!member) return;
    playTaptic('selection');
    setEditName(member.fullName);
    setEditPhone(member.phone || '');
    const matchedPlan = plans.find((p) => p.name === member.plan);
    setEditPlanId(matchedPlan?.id || plans[0]?.id || 'plan_1');
    setEditPlanFee(String(member.planFee || 500));
    setEditAdmissionFee(
      member.admissionFee !== undefined ? String(member.admissionFee) : String(settings.admissionFee ?? 0)
    );
    setEditDiscount(member.discount ? String(member.discount) : '');
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = () => {
    if (!member) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      setAlertDialog({
        visible: true,
        title: 'Name Required',
        message: 'Member full name cannot be empty.',
      });
      return;
    }

    if (editPhone.trim() && !isValidIndianPhone(editPhone.trim())) {
      setAlertDialog({
        visible: true,
        title: 'Invalid Mobile Number',
        message: 'Mobile number must be a 10-digit number starting with 6, 7, 8, or 9.',
      });
      return;
    }

    const selectedPlan = plans.find((p) => p.id === editPlanId) || plans[0];
    const feeNum = Math.max(0, parseInt(editPlanFee.replace(/[^0-9]/g, ''), 10) || selectedPlan.fee || 500);
    const admFeeNum = Math.max(0, parseInt(editAdmissionFee.replace(/[^0-9]/g, ''), 10) || 0);
    const discountNum = Math.max(0, parseInt(editDiscount.replace(/[^0-9]/g, ''), 10) || 0);

    if (feeNum > 0 && discountNum >= feeNum) {
      setAlertDialog({
        visible: true,
        title: 'Invalid Discount',
        message: 'Plan discount cannot be equal to or greater than the membership plan fee.',
      });
      return;
    }

    const normalizedPhone = editPhone.trim() ? getStandardIndian10Digit(editPhone.trim()) : '';

    const success = updateMember(member.id, {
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
    }
  };

  const hasDue = member.dueAmount > 0;
  const admissionStatusLabel =
    member.admissionStatus === 'Waived'
      ? 'Waived'
      : (member.admissionFee ?? 0) === 0 || member.admissionStatus === 'Paid'
      ? 'Paid'
      : 'Pending';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          {/* Sheet Header Handle */}
          <View style={styles.handleBar} />

          {/* Top Bar with Back & Close */}
          <View style={styles.topNavRow}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <ChevronLeft size={20} color="#007AFF" strokeWidth={2.5} />
              <Text style={styles.backText}>Members</Text>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TouchableOpacity
                style={styles.editTopNavBtn}
                onPress={handleOpenEdit}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Pencil size={14} color="#007AFF" strokeWidth={2.4} />
                <Text style={styles.editTopNavText}>Edit</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.closeBtn}
                onPress={onClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={18} color="#8E8E93" />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* Centered Large Tappable Avatar & Identity */}
            <View style={styles.identitySection}>
              <TouchableOpacity
                style={styles.largeAvatarWrapper}
                onPress={() => {
                  playTaptic('selection');
                  setIsPhotoSheetOpen(true);
                }}
                activeOpacity={0.82}
              >
                <View style={styles.largeAvatar}>
                  <MemberAvatar
                    photoUri={member.photoUri}
                    initials={member.initials}
                    imageStyle={styles.largeAvatarImage}
                    textStyle={styles.largeAvatarText}
                  />
                </View>
                <View style={styles.cameraEditBadge}>
                  <Camera size={14} color="#FFFFFF" strokeWidth={2.5} />
                </View>
              </TouchableOpacity>

              <Text style={styles.memberName}>{member.fullName}</Text>
              <Text style={styles.memberStatusSubtitle}>
                {member.isAbsent ? 'Paused Member • ' : 'Active Member • '}
                {(member.advanceCredit || 0) > 0 ? (
                  <Text style={[styles.paidHighlightText, { color: '#16A34A' }]}>
                    Advance Credit: {formatRupees(member.advanceCredit || 0)}
                  </Text>
                ) : hasDue ? (
                  <Text style={styles.dueHighlightText}>
                    {formatRupees(member.dueAmount)} Due ({member.dueStatusText})
                  </Text>
                ) : (
                  <Text style={styles.paidHighlightText}>
                    {member.dueStatusText || 'Fees Cleared'}
                  </Text>
                )}
              </Text>
            </View>

            {/* Quick Action Circle Buttons (Call, WhatsApp, SMS, Remove) */}
            <View style={styles.actionCirclesRow}>
              <ScalePressable disabled={!member.phone.trim()} style={[styles.actionCircleItem, !member.phone.trim() && styles.disabledAction]} onPress={handleCall} haptic="light">
                <View style={styles.actionCircle}>
                  <Phone size={20} color="#1D1D1F" strokeWidth={2.2} />
                </View>
                <Text style={styles.actionCircleLabel}>Call</Text>
              </ScalePressable>

              <ScalePressable
                style={[styles.actionCircleItem, !member.phone.trim() && styles.disabledAction]}
                disabled={!member.phone.trim()}
                onPress={() => onOpenReminder(member)}
                haptic="light"
              >
                <View style={styles.actionCircle}>
                  <MessageCircle size={20} color="#34C759" strokeWidth={2.2} />
                </View>
                <Text style={styles.actionCircleLabel}>WhatsApp</Text>
              </ScalePressable>

              <ScalePressable disabled={!member.phone.trim()} style={[styles.actionCircleItem, !member.phone.trim() && styles.disabledAction]} onPress={handleSMS} haptic="light">
                <View style={styles.actionCircle}>
                  <MessageSquare size={20} color="#1D1D1F" strokeWidth={2.2} />
                </View>
                <Text style={styles.actionCircleLabel}>Message</Text>
              </ScalePressable>

              <ScalePressable style={styles.actionCircleItem} onPress={handleOpenEdit} haptic="selection">
                <View style={[styles.actionCircle, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', borderWidth: 1 }]}>
                  <Pencil size={20} color="#007AFF" strokeWidth={2.2} />
                </View>
                <Text style={[styles.actionCircleLabel, { color: '#007AFF' }]}>Edit</Text>
              </ScalePressable>

              <ScalePressable style={styles.actionCircleItem} onPress={handleDelete} haptic="warning">
                <View style={styles.actionCircle}>
                  <Trash2 size={20} color="#DC2626" strokeWidth={2.2} />
                </View>
                <Text style={[styles.actionCircleLabel, { color: '#DC2626' }]}>Remove</Text>
              </ScalePressable>
            </View>

            {/* Primary Action Buttons */}
            <View style={styles.ctasGroup}>
              <ScalePressable
                style={styles.primaryRecordBtn}
                onPress={() => onOpenRecord(member.id)}
                haptic="light"
              >
                <CreditCard size={18} color="#FFFFFF" strokeWidth={2.2} />
                <Text style={styles.primaryRecordText}>
                  {hasDue
                    ? `Clear Due (${formatRupees(member.dueAmount)})`
                    : `Pay Advance (${formatRupees(Math.max(0, (member.planFee || 500) - (member.discount || 0)))})`}
                </Text>
              </ScalePressable>

              {member.phone.trim() && hasDue && (
                <ScalePressable
                  style={styles.secondaryWaBtn}
                  onPress={() => onOpenReminder(member)}
                  haptic="light"
                >
                  <MessageCircle size={18} color="#34C759" strokeWidth={2.2} />
                  <Text style={styles.secondaryWaText}>Send WhatsApp Reminder</Text>
                </ScalePressable>
              )}

              {hasDue && onWaiveFee && (
                <ScalePressable
                  style={styles.secondaryWaiveBtn}
                  onPress={() => {
                    playTaptic('light');
                    setWaiveSheetVisible(true);
                  }}
                  haptic="selection"
                >
                  <Moon size={18} color="#007AFF" strokeWidth={2.2} />
                  <Text style={styles.secondaryWaiveText}>Waive This Month&apos;s Fee</Text>
                </ScalePressable>
              )}

              {onToggleAbsent && (
                <ScalePressable
                  style={[
                    styles.secondaryWaiveBtn,
                    member.isAbsent && { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
                  ]}
                  onPress={() => {
                    playTaptic('selection');
                    onToggleAbsent(member.id);
                  }}
                  haptic="selection"
                >
                  <Moon size={18} color={member.isAbsent ? '#16A34A' : '#64748B'} strokeWidth={2.2} />
                  <Text
                    style={[
                      styles.secondaryWaiveText,
                      member.isAbsent && { color: '#16A34A' },
                    ]}
                  >
                    {member.isAbsent ? 'Resume Active Billing (Present)' : 'Pause Billing (Member Absent)'}
                  </Text>
                </ScalePressable>
              )}
            </View>

            {/* Membership Details */}
            <Text style={styles.sectionHeading}>MEMBERSHIP DETAILS</Text>
            <View style={styles.insetCard}>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Member Since</Text>
                <Text style={styles.detailValue}>{member.joinedDate || 'Recent'}</Text>
              </View>

              <View style={styles.divider} />

              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Active Plan</Text>
                <Text style={styles.detailValue}>{member.plan}</Text>
              </View>

              <View style={styles.divider} />

              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Admission Fee</Text>
                <View style={styles.valWithBadge}>
                  <Text style={styles.detailValue}>
                    {formatRupees(member.admissionFee ?? settings.admissionFee ?? 0)}
                  </Text>
                  <Text
                    style={[
                      styles.paidTextBadge,
                      admissionStatusLabel === 'Pending' && { color: '#DC2626' },
                      admissionStatusLabel === 'Waived' && { color: '#64748B' },
                    ]}
                  >
                    {admissionStatusLabel}
                  </Text>
                </View>
              </View>

              {member.discount && member.discount > 0 ? (
                <>
                  <View style={styles.divider} />
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Special Discount</Text>
                    <Text style={[styles.detailValue, { color: '#16A34A', fontWeight: '700' }]}>
                      -{formatRupees(member.discount)}
                    </Text>
                  </View>
                </>
              ) : null}

              <View style={styles.divider} />

              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Contact Phone</Text>
                <Text style={styles.detailValue}>{member.phone || 'Not recorded'}</Text>
              </View>
            </View>

            {/* Payment History Section (Tapping ANY row opens Thermal ReceiptSlipModal) */}
            {member.history && member.history.length > 0 && (
              <>
                <View style={styles.historyHeaderRow}>
                  <Text style={styles.sectionHeading}>PAYMENT HISTORY</Text>
                  <Text style={styles.tapSlipHint}>Tap any row for Thermal Slip</Text>
                </View>
                <View style={styles.insetCard}>
                  {member.history.map((h, idx) => {
                    const isPending = h.status === 'Pending';
                    const isWaived = h.status === 'Waived';
                    return (
                      <View key={h.id}>
                        <TouchableOpacity
                          style={styles.historyRow}
                          onPress={() => handleOpenHistoryReceipt(h)}
                          activeOpacity={0.7}
                        >
                          <View style={styles.historyIconCircle}>
                            <Receipt size={16} color="#C5A059" strokeWidth={2.2} />
                          </View>
                          <View style={{ flex: 1, paddingRight: 10 }}>
                            <Text style={styles.historyDate}>{h.date || h.monthYear}</Text>
                            <Text style={styles.historyReceipt} numberOfLines={2}>
                              {h.receiptNumber ? `${h.receiptNumber} • ${h.details}` : h.details}
                            </Text>
                          </View>
                          <View style={styles.historyRightGroup}>
                            <Text
                              style={[
                                styles.historyAmount,
                                isPending && { color: '#DC2626' },
                                isWaived && { color: '#64748B' },
                              ]}
                            >
                              {isPending
                                ? `Due ${formatRupees(h.totalFee || h.amount || member.dueAmount)}`
                                : isWaived
                                ? 'Waived'
                                : `+${formatRupees(h.amount)}`}
                            </Text>
                            <ChevronRight size={15} color="#CBD5E1" strokeWidth={2.2} />
                          </View>
                        </TouchableOpacity>
                        {idx !== member.history.length - 1 && <View style={styles.divider} />}
                      </View>
                    );
                  })}
                </View>
              </>
            )}
          </ScrollView>

          {/* In-Modal Photo Picker Action Sheet */}
          {isPhotoSheetOpen && (
            <Pressable
              style={[StyleSheet.absoluteFill, styles.photoBackdrop]}
              onPress={() => setIsPhotoSheetOpen(false)}
            >
              <Pressable style={styles.photoActionSheet} onPress={(e) => e.stopPropagation()}>
                <Text style={styles.photoSheetHeader}>UPDATE MEMBER AVATAR (400×400 JPEG)</Text>

                <TouchableOpacity style={styles.photoSheetOption} onPress={handleCameraPhoto} activeOpacity={0.7}>
                  <Camera size={20} color="#C5A059" strokeWidth={2.2} />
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
                    <TouchableOpacity style={styles.photoSheetOption} onPress={handleRemoveAvatarPhoto} activeOpacity={0.7}>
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
        </Pressable>
      </Pressable>

      {/* Thermal POS Fee Receipt Slip Modal */}
      <ReceiptSlipModal
        inline
        receipt={selectedSlipReceipt}
        visible={Boolean(selectedSlipReceipt)}
        onClose={() => setSelectedSlipReceipt(null)}
      />

      {/* Remove Member Action Sheet */}
      <RoyalActionSheet
        inline
        visible={removeSheetVisible}
        title={`Remove Member — ${member.fullName.split(' ')[0]}`}
        options={[
          {
            id: 'archive',
            title: 'Archive Member',
            subtitle: 'Member hidden, payment history stays safe.',
            icon: <Archive size={22} color="#FFFFFF" strokeWidth={2.2} />,
            iconBgColor: '#007AFF',
            onPress: () => {
              setRemoveSheetVisible(false);
              onDeleteMember(member.id, false);
              onClose();
            },
          },
          {
            id: 'delete',
            title: 'Delete Permanently',
            subtitle: `Member and ${memberPayments.length} payment${
              memberPayments.length === 1 ? '' : 's'
            } of ${formatRupees(memberPaymentsTotal)} will be deleted forever.`,
            icon: <Trash2 size={22} color="#FFFFFF" strokeWidth={2.2} />,
            iconBgColor: '#FF3B30',
            destructive: true,
            onPress: () => {
              setRemoveSheetVisible(false);
              onDeleteMember(member.id, true);
              onClose();
            },
          },
        ]}
        onCancel={() => setRemoveSheetVisible(false)}
      />

      {/* Waive Fee Action Sheet */}
      <RoyalActionSheet
        inline
        visible={waiveSheetVisible}
        title={`Waive Fee — ${member.fullName.split(' ')[0]}`}
        subtitle={`Apply Absent Month policy for ${member.fullName}? This will waive the pending balance of ${formatRupees(
          member.dueAmount
        )}.`}
        options={[
          {
            id: 'waive',
            title: 'Waive Pending Fee',
            subtitle: 'Balance set to ₹0 under policy.',
            icon: <Receipt size={22} color="#FFFFFF" strokeWidth={2.2} />,
            iconBgColor: '#007AFF',
            onPress: () => {
              setWaiveSheetVisible(false);
              if (onWaiveFee) onWaiveFee(member.id);
              onClose();
            },
          },
        ]}
        onCancel={() => setWaiveSheetVisible(false)}
      />

      {/* In-Modal Alert Dialog */}
      <RoyalAlertDialog
        inline
        visible={alertDialog.visible}
        title={alertDialog.title}
        message={alertDialog.message}
        onConfirm={() => setAlertDialog((prev) => ({ ...prev, visible: false }))}
      />

      {/* Edit Member Profile Sheet Overlay */}
      {isEditModalOpen && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 9999 }]}>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <Pressable style={styles.editSheetOverlay} onPress={() => setIsEditModalOpen(false)}>
              <Pressable style={styles.editSheet} onPress={(e) => e.stopPropagation()}>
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
                      maxLength={10}
                    />
                  </View>
                </View>

                {/* Plan Selection */}
                <View style={styles.editFieldGroup}>
                  <Text style={styles.editFieldLabel}>Membership Plan</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.editPlansScroll}>
                    {plans.map((p) => {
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
                    onChangeText={setEditPlanFee}
                    placeholder="Enter plan fee in ₹"
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                  />
                </View>

                {/* Admission Fee */}
                <View style={styles.editFieldGroup}>
                  <Text style={styles.editFieldLabel}>Admission Fee (₹)</Text>
                  <TextInput
                    style={styles.editTextInput}
                    value={editAdmissionFee}
                    onChangeText={setEditAdmissionFee}
                    placeholder="Enter admission fee in ₹"
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                  />
                </View>

                {/* Special Discount */}
                <View style={styles.editFieldGroup}>
                  <Text style={styles.editFieldLabel}>Special Discount (₹)</Text>
                  <TextInput
                    style={styles.editTextInput}
                    value={editDiscount}
                    onChangeText={setEditDiscount}
                    placeholder="Enter discount in ₹ (optional)"
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                  />
                </View>

                {/* Save Button */}
                <ScalePressable style={styles.editSaveBtn} onPress={handleSaveEdit} haptic="success">
                  <Check size={18} color="#FFFFFF" strokeWidth={2.8} />
                  <Text style={styles.editSaveBtnText}>Save Member Changes</Text>
                </ScalePressable>
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </View>
      )}
    </Modal>
  );
};