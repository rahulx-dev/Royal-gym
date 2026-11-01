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
  Image,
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
} from 'lucide-react-native';
import { Member, MemberHistoryItem, PaymentReceipt } from '../types';
import { formatRupees } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from './animated/ScalePressable';
import { ReceiptSlipModal } from './ReceiptSlipModal';
import { RoyalActionSheet, RoyalAlertDialog } from './RoyalActionSheet';
import { useGym } from '../context/GymContext';
import {
  pickAvatarFromCamera,
  pickAvatarFromGallery,
  deleteLocalAvatarFile,
} from '../utils/avatarStorage';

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
  const { settings, payments, updateMemberPhoto } = useGym();
  const [isPhotoSheetOpen, setIsPhotoSheetOpen] = useState(false);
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
    return memberPayments.reduce((sum: number, p: { amount: number }) => sum + p.amount, 0);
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
  const handleOpenHistoryReceipt = (h: MemberHistoryItem, index: number) => {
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
      receiptNumber: h.receiptNumber || `RG-${new Date().getFullYear()}-${1000 + index}`,
      date: h.date || h.monthYear || 'Recent',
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
      location: settings.gymAddress || settings.location || 'Main Road, Bokaro',
      remainingDue,
    };

    setSelectedSlipReceipt(receiptObj);
  };

  const handleCall = async () => {
    if (!member.phone) {
      setAlertDialog({
        visible: true,
        title: 'No Phone',
        message: 'No contact number available for this member.',
      });
      return;
    }
    playTaptic('light');
    try {
      const url = `tel:${member.phone}`;
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        setAlertDialog({
          visible: true,
          title: 'Call Not Supported',
          message: `Cannot place calls to ${member.phone} on this device.`,
        });
      }
    } catch {
      setAlertDialog({
        visible: true,
        title: 'Call Error',
        message: 'Could not open the phone dialer.',
      });
    }
  };

  const handleSMS = async () => {
    if (!member.phone) {
      setAlertDialog({
        visible: true,
        title: 'No Phone',
        message: 'No contact number available for this member.',
      });
      return;
    }
    playTaptic('light');
    try {
      const url = `sms:${member.phone}`;
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        setAlertDialog({
          visible: true,
          title: 'SMS Not Supported',
          message: `Cannot send SMS to ${member.phone} on this device.`,
        });
      }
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

  const hasDue = member.dueAmount > 0;
  const admissionStatusLabel = member.admissionStatus || 'Paid';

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

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={18} color="#8E8E93" />
            </TouchableOpacity>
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
                  {member.photoUri ? (
                    <Image source={{ uri: member.photoUri }} style={styles.largeAvatarImage} />
                  ) : (
                    <Text style={styles.largeAvatarText}>{member.initials}</Text>
                  )}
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
              <ScalePressable style={styles.actionCircleItem} onPress={handleCall} haptic="light">
                <View style={styles.actionCircle}>
                  <Phone size={20} color="#1D1D1F" strokeWidth={2.2} />
                </View>
                <Text style={styles.actionCircleLabel}>Call</Text>
              </ScalePressable>

              <ScalePressable
                style={styles.actionCircleItem}
                onPress={() => {
                  onClose();
                  setTimeout(() => onOpenReminder(member), 250);
                }}
                haptic="light"
              >
                <View style={styles.actionCircle}>
                  <MessageCircle size={20} color="#34C759" strokeWidth={2.2} />
                </View>
                <Text style={styles.actionCircleLabel}>WhatsApp</Text>
              </ScalePressable>

              <ScalePressable style={styles.actionCircleItem} onPress={handleSMS} haptic="light">
                <View style={styles.actionCircle}>
                  <MessageSquare size={20} color="#1D1D1F" strokeWidth={2.2} />
                </View>
                <Text style={styles.actionCircleLabel}>Message</Text>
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
              {hasDue && (
                <ScalePressable
                  style={styles.primaryRecordBtn}
                  onPress={() => {
                    onClose();
                    setTimeout(() => onOpenRecord(member.id), 250);
                  }}
                  haptic="light"
                >
                  <CreditCard size={18} color="#FFFFFF" strokeWidth={2.2} />
                  <Text style={styles.primaryRecordText}>
                    Record Payment ({formatRupees(member.dueAmount)})
                  </Text>
                </ScalePressable>
              )}

              {member.phone && hasDue && (
                <ScalePressable
                  style={styles.secondaryWaBtn}
                  onPress={() => {
                    onClose();
                    setTimeout(() => onOpenReminder(member), 250);
                  }}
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
                  <Text style={styles.secondaryWaiveText}>Waive Month Fee (Absent)</Text>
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
                    {member.isAbsent ? 'Resume Active Billing (Present)' : 'Mark Absent (Pause Fees)'}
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
                    {formatRupees(member.admissionFee ?? 800)}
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
                          onPress={() => handleOpenHistoryReceipt(h, idx)}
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
        receipt={selectedSlipReceipt}
        visible={Boolean(selectedSlipReceipt)}
        onClose={() => setSelectedSlipReceipt(null)}
      />

      {/* Remove Member Action Sheet (Matches user design) */}
      <RoyalActionSheet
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
        visible={alertDialog.visible}
        title={alertDialog.title}
        message={alertDialog.message}
        onConfirm={() => setAlertDialog((prev) => ({ ...prev, visible: false }))}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#F3F4F8',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '92%',
    paddingBottom: 34,
    overflow: 'hidden',
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: 4,
  },
  topNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  backText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#007AFF',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#E4E4E9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingBottom: 24,
  },

  /* Identity */
  identitySection: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 22,
  },
  largeAvatarWrapper: {
    position: 'relative',
    marginBottom: 14,
  },
  largeAvatar: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: '#D2E9FF',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  largeAvatarImage: {
    width: 92,
    height: 92,
    borderRadius: 46,
  },
  largeAvatarText: {
    fontSize: 32,
    fontWeight: '800',
    color: '#007AFF',
  },
  cameraEditBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#C5A059',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  memberName: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: '#1D1D1F',
    marginBottom: 5,
  },
  memberStatusSubtitle: {
    fontSize: 14.5,
    color: '#636366',
  },
  dueHighlightText: {
    color: '#DC2626',
    fontWeight: '700',
  },
  paidHighlightText: {
    color: '#16A34A',
    fontWeight: '700',
  },

  /* Action Circles Row */
  actionCirclesRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 24,
    paddingHorizontal: 8,
  },
  actionCircleItem: {
    alignItems: 'center',
    gap: 7,
  },
  actionCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  actionCircleLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6E6E73',
  },

  /* CTAs */
  ctasGroup: {
    gap: 12,
    marginBottom: 24,
  },
  primaryRecordBtn: {
    backgroundColor: '#007AFF',
    height: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  primaryRecordText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryWaBtn: {
    backgroundColor: '#FFFFFF',
    height: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 1,
  },
  secondaryWaText: {
    color: '#1D1D1F',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryWaiveBtn: {
    backgroundColor: '#F0F6FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  secondaryWaiveText: {
    color: '#007AFF',
    fontSize: 15,
    fontWeight: '600',
  },

  /* Inset Card */
  sectionHeading: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#8E8E93',
    marginBottom: 8,
    marginLeft: 6,
    textTransform: 'uppercase',
  },
  historyHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingRight: 6,
  },
  tapSlipHint: {
    fontSize: 11,
    fontWeight: '600',
    color: '#C5A059',
    marginBottom: 8,
  },
  insetCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 22,
    borderWidth: 1,
    borderColor: 'rgba(241, 245, 249, 0.9)',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 1,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  detailLabel: {
    fontSize: 15.5,
    color: '#636366',
  },
  detailValue: {
    fontSize: 15.5,
    fontWeight: '600',
    color: '#1D1D1F',
  },
  valWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  paidTextBadge: {
    fontSize: 13,
    fontWeight: '700',
    color: '#34C759',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#F1F5F9',
    marginLeft: 18,
  },

  /* History */
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  historyIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: 'rgba(197, 160, 89, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  historyDate: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1D1D1F',
  },
  historyReceipt: {
    fontSize: 12,
    color: '#8E8E93',
    marginTop: 2,
  },
  historyRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  historyAmount: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#16A34A',
  },

  /* Photo Action Sheet */
  photoBackdrop: {
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
    padding: 16,
    zIndex: 60,
  },
  photoActionSheet: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    marginBottom: 12,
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