import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ChevronLeft,
  Phone,
  MessageSquare,
  Trash2,
  Calendar,
  CreditCard,
  Tag,
  Receipt,
  Check,
  AlertCircle,
  IndianRupee,
  ShieldCheck,
  Clock,
  Sparkles,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { useRoyalAlert } from '../../context/AlertContext';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { WhatsAppReminderModal } from '../../components/WhatsAppReminderModal';
import { ReceiptSlipModal } from '../../components/ReceiptSlipModal';
import { RoyalAlertDialog } from '../../components/RoyalActionSheet';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { formatRupees, formatDate, formatMonthYearPeriod } from '../../utils/format';
import { parseFlexibleDate } from '../../utils/migrations';
import { playTaptic } from '../../utils/haptics';
import { PaymentReceipt } from '../../types';

export default function MemberDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    members,
    settings,
    recordCustomPayment,
    deleteMember,
    isHydrated,
  } = useGym();
  const { showAlert } = useRoyalAlert();

  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [isReminderOpen, setIsReminderOpen] = useState(false);
  const [activeReceiptSlip, setActiveReceiptSlip] = useState<PaymentReceipt | null>(null);

  // Delete Confirm State
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);

  const member = useMemo(() => {
    return members.find((m) => m.id === id);
  }, [members, id]);

  if (!isHydrated) {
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
  const netPlanFee = Math.max(0, (member.planFee || 500) - (member.discount || 0));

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
    Linking.openURL(`tel:${member.phone.trim()}`).catch(() => {
      showAlert({
        title: 'Call Error',
        message: 'Could not open the phone dialer.',
        type: 'warning',
      });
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

  const confirmDelete = () => {
    setIsDeleteAlertOpen(false);
    playTaptic('success');
    deleteMember(member.id);
    showAlert({
      title: 'Member Removed',
      message: `${member.fullName} has been removed from active members.`,
      type: 'success',
    });
    router.back();
  };

  const handleViewReceipt = (item: any) => {
    playTaptic('light');
    const receipt: PaymentReceipt = {
      receiptNumber: item.receiptNumber || 'RG-2026-REC',
      date: item.date || formatDate(new Date()),
      time: item.time || '10:00 AM',
      memberName: member.fullName,
      phone: member.phone,
      memberId: member.id,
      amount: item.amount || 0,
      totalFee: item.totalFee || item.amount || 0,
      mode: item.mode || 'UPI',
      plan: item.planName || member.plan,
      periodLabel: item.monthYear || formatMonthYearPeriod(new Date()),
      gymName: settings.gymName,
      location: settings.gymAddress || settings.location,
      remainingDue: item.remainingBalance ?? 0,
    };
    setActiveReceiptSlip(receipt);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* ========================================================
          1. NAVIGATION TOP BAR
          ======================================================== */}
      <View style={styles.topNav}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <ChevronLeft size={24} color="#1C1C1E" />
          <Text style={styles.backBtnText}>Members</Text>
        </TouchableOpacity>

        <Text style={styles.navTitle} numberOfLines={1}>
          {member.fullName}
        </Text>

        <TouchableOpacity
          style={styles.navActionBtn}
          onPress={() => {
            playTaptic('light');
            setIsRecordOpen(true);
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <CreditCard size={20} color="#007AFF" />
        </TouchableOpacity>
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
            <View style={styles.avatar}>
              {member.photoUri ? (
                <Image source={{ uri: member.photoUri }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarText}>{member.initials}</Text>
              )}
            </View>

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
            {hasDue ? (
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
              <View style={styles.actionCircleIcon}>
                <Phone size={20} color="#1C1C1E" strokeWidth={2} />
              </View>
              <Text style={styles.actionCircleLabel}>Call</Text>
            </ScalePressable>

            <ScalePressable style={styles.actionCircleBtn} onPress={handleOpenWhatsApp} haptic="light">
              <View style={[styles.actionCircleIcon, { backgroundColor: '#DEF7EC', borderColor: '#BBF7D0' }]}>
                <MessageSquare size={20} color="#16A34A" strokeWidth={2} />
              </View>
              <Text style={[styles.actionCircleLabel, { color: '#16A34A' }]}>WhatsApp</Text>
            </ScalePressable>

            <ScalePressable
              style={styles.actionCircleBtn}
              onPress={() => {
                playTaptic('light');
                setIsRecordOpen(true);
              }}
              haptic="light"
            >
              <View style={[styles.actionCircleIcon, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
                <IndianRupee size={20} color="#007AFF" strokeWidth={2.5} />
              </View>
              <Text style={[styles.actionCircleLabel, { color: '#007AFF' }]}>Pay Fee</Text>
            </ScalePressable>

            <ScalePressable style={styles.actionCircleBtn} onPress={handleDelete} haptic="warning">
              <View style={[styles.actionCircleIcon, { backgroundColor: '#FFF1F2', borderColor: '#FECDD3' }]}>
                <Trash2 size={20} color="#BE123C" strokeWidth={2} />
              </View>
              <Text style={[styles.actionCircleLabel, { color: '#BE123C' }]}>Remove</Text>
            </ScalePressable>
          </View>
        </View>

        {/* ========================================================
            3. PRIMARY PAYMENT CTA BANNER
            ======================================================== */}
        <View style={styles.ctaBannerContainer}>
          <ScalePressable
            style={[
              styles.primaryCtaBtn,
              hasDue ? styles.primaryCtaBtnDue : styles.primaryCtaBtnAdvance,
            ]}
            onPress={() => {
              playTaptic('light');
              setIsRecordOpen(true);
            }}
            haptic="light"
          >
            <CreditCard size={20} color="#FFFFFF" strokeWidth={2.2} />
            <Text style={styles.primaryCtaBtnText}>
              {hasDue
                ? `Clear Due (${formatRupees(member.dueAmount)})`
                : `Pay Advance (₹${netPlanFee})`}
            </Text>
          </ScalePressable>
          <Text style={styles.ctaSubtext}>
            {hasDue
              ? 'Clear outstanding balance and renew membership cycle'
              : `Member is up to date • Tap to pay advance for next cycle`}
          </Text>
        </View>

        {/* ========================================================
            4. MEMBERSHIP PLAN & DUE DETAILS CARD
            ======================================================== */}
        <View style={styles.detailsCard}>
          <Text style={styles.cardSectionTitle}>MEMBERSHIP &amp; BILLING</Text>

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <Tag size={18} color="#6B7280" />
              <Text style={styles.detailLabel}>Active Plan</Text>
            </View>
            <Text style={styles.detailValue}>{member.plan || 'Standard'}</Text>
          </View>

          <View style={styles.detailDivider} />

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <IndianRupee size={18} color="#6B7280" strokeWidth={2.2} />
              <Text style={styles.detailLabel}>Plan Fee</Text>
            </View>
            <Text style={styles.detailValue}>
              {formatRupees(member.planFee || 500)}
              {member.discount ? ` (-₹${member.discount} discount)` : ''}
            </Text>
          </View>

          <View style={styles.detailDivider} />

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <Calendar size={18} color="#6B7280" />
              <Text style={styles.detailLabel}>Next Due Date</Text>
            </View>
            <Text
              style={[
                styles.detailValue,
                hasDue ? styles.detailValueOverdue : styles.detailValueGreen,
              ]}
            >
              {member.nextDueDate ? formatDate(parseFlexibleDate(member.nextDueDate)) : '—'}
            </Text>
          </View>

          <View style={styles.detailDivider} />

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <ShieldCheck size={18} color="#6B7280" />
              <Text style={styles.detailLabel}>Admission Fee</Text>
            </View>
            <Text style={styles.detailValue}>
              {formatRupees(member.admissionFee || 0)} ({member.admissionStatus || 'Paid'})
            </Text>
          </View>

          <View style={styles.detailDivider} />

          <View style={styles.detailRow}>
            <View style={styles.detailLeft}>
              <Clock size={18} color="#6B7280" />
              <Text style={styles.detailLabel}>Total Paid Lifetime</Text>
            </View>
            <Text style={styles.detailValueBold}>{formatRupees(member.totalPaid || 0)}</Text>
          </View>
        </View>

        {/* ========================================================
            5. PAYMENT & RENEWAL HISTORY
            ======================================================== */}
        <View style={styles.historyCard}>
          <Text style={styles.cardSectionTitle}>PAYMENT HISTORY &amp; SLIPS</Text>

          {member.history && member.history.length > 0 ? (
            member.history.map((item, idx) => {
              const isCleared = item.status === 'Cleared';
              return (
                <View key={item.id || idx}>
                  <TouchableOpacity
                    style={styles.historyRow}
                    onPress={() => handleViewReceipt(item)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.historyIconCircle}>
                      <Receipt size={18} color={isCleared ? '#16A34A' : '#BE123C'} />
                    </View>

                    <View style={styles.historyInfo}>
                      <Text style={styles.historyTitle} numberOfLines={1}>
                        {item.details || `${member.plan} Payment`}
                      </Text>
                      <Text style={styles.historySub}>
                        {item.date} • {item.mode || 'UPI'}
                        {item.receiptNumber ? ` • ${item.receiptNumber}` : ''}
                      </Text>
                    </View>

                    <View style={styles.historyRight}>
                      <Text style={styles.historyAmount}>{formatRupees(item.amount || 0)}</Text>
                      <Text
                        style={[
                          styles.historyStatusText,
                          isCleared ? styles.historyStatusCleared : styles.historyStatusPending,
                        ]}
                      >
                        {item.status}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  {idx < member.history.length - 1 && <View style={styles.historyDivider} />}
                </View>
              );
            })
          ) : (
            <View style={styles.historyEmpty}>
              <Receipt size={32} color="#CBD5E1" />
              <Text style={styles.historyEmptyTitle}>No recorded payments yet</Text>
              <Text style={styles.historyEmptySub}>
                Fee collections and receipts will appear here automatically.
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
        onRecord={(mId, amount, mode, note) => {
          const receipt = recordCustomPayment(mId, amount, mode, note);
          if (receipt) {
            setActiveReceiptSlip(receipt);
          }
        }}
      />

      {/* WhatsApp Reminder Modal */}
      <WhatsAppReminderModal
        visible={isReminderOpen}
        onClose={() => setIsReminderOpen(false)}
        member={member}
        gymName={settings.gymName}
        template={settings.whatsAppTemplate}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8F9FA',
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
    fontWeight: '800',
    color: '#1C1C1E',
    marginTop: 16,
  },
  notFoundSub: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 24,
  },
  goBackBtn: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },
  goBackBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },

  /* Top Navigation */
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0, 0, 0, 0.05)',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backBtnText: {
    fontSize: 16,
    color: '#1C1C1E',
    fontWeight: '600',
  },
  navTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1C1C1E',
    maxWidth: 180,
  },
  navActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F2F2F7',
    alignItems: 'center',
    justifyContent: 'center',
  },

  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },

  /* Profile Card */
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 18,
    elevation: 2,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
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
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '800',
    color: '#007AFF',
  },
  profileInfo: {
    flex: 1,
  },
  fullName: {
    fontSize: 21,
    fontWeight: '800',
    color: '#111827',
    letterSpacing: -0.3,
  },
  phoneText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#4B5563',
    marginTop: 3,
  },
  joinDateText: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 2,
  },

  /* Status Badge Row */
  statusBadgeRow: {
    marginTop: 16,
    flexDirection: 'row',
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
    fontWeight: '700',
    color: '#BE123C',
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
    fontWeight: '700',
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
    fontWeight: '700',
    color: '#16A34A',
  },

  /* Action Circles */
  actionCirclesRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  actionCircleBtn: {
    alignItems: 'center',
    gap: 6,
  },
  actionCircleIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCircleLabel: {
    fontSize: 12,
    fontWeight: '600',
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
    paddingVertical: 15,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  primaryCtaBtnDue: {
    backgroundColor: '#E11D48',
  },
  primaryCtaBtnAdvance: {
    backgroundColor: '#007AFF',
  },
  primaryCtaBtnText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  ctaSubtext: {
    fontSize: 12,
    color: '#8E8E93',
    textAlign: 'center',
  },

  /* Details Card */
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 18,
    elevation: 2,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
  },
  cardSectionTitle: {
    fontSize: 11,
    fontWeight: '700',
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
  detailLabel: {
    fontSize: 14,
    color: '#4B5563',
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  detailValueBold: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111827',
  },
  detailValueOverdue: {
    color: '#BE123C',
    fontWeight: '700',
  },
  detailValueGreen: {
    color: '#16A34A',
    fontWeight: '700',
  },
  detailDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
  },

  /* History Card */
  historyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 18,
    elevation: 2,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  historyIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F8F9FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyInfo: {
    flex: 1,
  },
  historyTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111827',
  },
  historySub: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  historyRight: {
    alignItems: 'flex-end',
  },
  historyAmount: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111827',
  },
  historyStatusText: {
    fontSize: 11,
    fontWeight: '600',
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
    fontWeight: '600',
    color: '#4B5563',
  },
  historyEmptySub: {
    fontSize: 13,
    color: '#9CA3AF',
    textAlign: 'center',
  },
});
