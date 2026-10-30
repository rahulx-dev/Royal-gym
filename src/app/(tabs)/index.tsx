import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  UserPlus,
  CreditCard,
  Check,
  MessageSquare,
  Sparkles,
  MapPin,
  ChevronRight,
  RotateCcw,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { FloatingCoin } from '../../components/FloatingCoin';
import { AnimatedCircularProgress } from '../../components/AnimatedCircularProgress';
import { WhatsAppReminderModal } from '../../components/WhatsAppReminderModal';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { AddMemberModal } from '../../components/AddMemberModal';
import { MemberDetailModal } from '../../components/MemberDetailModal';
import { formatRupees } from '../../utils/format';
import { playTaptic } from '../../utils/haptics';
import { Member } from '../../types';

export default function OverviewScreen() {
  const {
    members,
    stats,
    settings,
    markMemberPaid,
    recordCustomPayment,
    addMember,
    deleteMember,
    undoDeleteMember,
    hasDeletedMemberToUndo,
  } = useGym();

  const [reminderMember, setReminderMember] = useState<Member | null>(null);
  const [isReminderOpen, setIsReminderOpen] = useState(false);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [recordMemberId, setRecordMemberId] = useState<string | undefined>();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  const pendingMembers = members.filter((m) => m.dueAmount > 0);

  const handleQuickMarkPaid = (member: Member) => {
    playTaptic('success');
    markMemberPaid(member.id, 'UPI');
  };

  const handleOpenReminder = (member: Member) => {
    playTaptic('light');
    setReminderMember(member);
    setIsReminderOpen(true);
  };

  const handleOpenMemberDetail = (member: Member) => {
    playTaptic('light');
    setSelectedMember(member);
    setIsDetailOpen(true);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* Top Header */}
        <View style={styles.header}>
          <View>
            <View style={styles.gymBadge}>
              <MapPin size={11} color="#007AFF" />
              <Text style={styles.gymLocationText}>
                {settings.location.split('bokaro')[0].trim() || 'Chandankiyari'}
              </Text>
            </View>
            <Text style={styles.headerTitle}>{settings.gymName}</Text>
          </View>

          <TouchableOpacity
            style={styles.addBtnHeader}
            onPress={() => {
              playTaptic('light');
              setIsAddOpen(true);
            }}
          >
            <UserPlus size={18} color="#007AFF" />
          </TouchableOpacity>
        </View>

        {/* Financial Overview Cards */}
        <View style={styles.financialRow}>
          {/* Collected Card (Green Theme) */}
          <View style={[styles.finCard, styles.collectedCard]}>
            <View style={styles.cardTopRow}>
              <Text style={styles.cardTagGreen}>COLLECTED</Text>
              <FloatingCoin theme="green" size={32} />
            </View>
            <Text style={styles.amountGreen}>{formatRupees(stats.totalCollected)}</Text>
            <Text style={styles.subtextGreen}>{stats.paidCount} members paid</Text>
          </View>

          {/* Pending Card (Pink/Red Theme) */}
          <View style={[styles.finCard, styles.pendingCard]}>
            <View style={styles.cardTopRow}>
              <Text style={styles.cardTagRed}>PENDING</Text>
              <FloatingCoin theme="pink" size={32} />
            </View>
            <Text style={styles.amountRed}>{formatRupees(stats.totalPending)}</Text>
            <Text style={styles.subtextRed}>{stats.pendingCount} members due</Text>
          </View>
        </View>

        {/* Settlement Ratio Banner */}
        <View style={styles.settlementBanner}>
          <View style={styles.settlementLeft}>
            <Text style={styles.settlementTitle}>Settlement Ratio</Text>
            <Text style={styles.settlementSubtitle}>
              {stats.paidCount} of {stats.activeCount} members cleared fees this cycle
            </Text>
          </View>
          <AnimatedCircularProgress value={stats.settlementRatio} size={54} />
        </View>

        {/* Quick Action Buttons */}
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.primaryActionBtn}
            onPress={() => {
              playTaptic('light');
              setIsAddOpen(true);
            }}
            activeOpacity={0.85}
          >
            <UserPlus size={18} color="#FFFFFF" />
            <Text style={styles.primaryActionBtnText}>Add Member</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryActionBtn}
            onPress={() => {
              playTaptic('light');
              setRecordMemberId(undefined);
              setIsRecordOpen(true);
            }}
            activeOpacity={0.85}
          >
            <CreditCard size={18} color="#007AFF" />
            <Text style={styles.secondaryActionBtnText}>Record Payment</Text>
          </TouchableOpacity>
        </View>

        {/* Global Undo Toast */}
        {hasDeletedMemberToUndo && (
          <View style={styles.undoToast}>
            <Text style={styles.undoText}>Member removed</Text>
            <TouchableOpacity
              style={styles.undoBtn}
              onPress={() => {
                playTaptic('medium');
                undoDeleteMember();
              }}
            >
              <RotateCcw size={14} color="#007AFF" />
              <Text style={styles.undoBtnText}>Undo</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Pending Dues Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>PENDING DUES</Text>
          <Text style={styles.sectionBadge}>{pendingMembers.length} due</Text>
        </View>

        {pendingMembers.length === 0 ? (
          <View style={styles.allClearedCard}>
            <View style={styles.clearedIconCircle}>
              <Sparkles size={24} color="#10B981" />
            </View>
            <Text style={styles.allClearedTitle}>All Gym Fees Cleared!</Text>
            <Text style={styles.allClearedSubtitle}>
              Great work! No members have pending fees at this moment.
            </Text>
          </View>
        ) : (
          <View style={styles.membersList}>
            {pendingMembers.map((member) => (
              <Pressable
                key={member.id}
                style={styles.memberCard}
                onPress={() => handleOpenMemberDetail(member)}
              >
                <View style={styles.memberAvatar}>
                  <Text style={styles.avatarText}>{member.initials}</Text>
                </View>

                <View style={styles.memberInfo}>
                  <Text style={styles.memberName}>{member.fullName}</Text>
                  <Text style={styles.memberPlanText}>
                    {member.plan} • <Text style={styles.dueHighlight}>{member.dueStatusText}</Text>
                  </Text>
                </View>

                <View style={styles.memberActions}>
                  <Text style={styles.dueAmountText}>{formatRupees(member.dueAmount)}</Text>
                  <View style={styles.actionButtonsRow}>
                    <TouchableOpacity
                      style={styles.markPaidBtn}
                      onPress={(e) => {
                        e.stopPropagation();
                        handleQuickMarkPaid(member);
                      }}
                    >
                      <Check size={14} color="#10B981" strokeWidth={3} />
                    </TouchableOpacity>

                    {member.phone ? (
                      <TouchableOpacity
                        style={styles.waBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          handleOpenReminder(member);
                        }}
                      >
                        <MessageSquare size={14} color="#007AFF" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Modals */}
      <WhatsAppReminderModal
        member={reminderMember}
        visible={isReminderOpen}
        onClose={() => {
          setIsReminderOpen(false);
          setReminderMember(null);
        }}
        gymName={settings.gymName}
        template={settings.whatsAppTemplate}
      />

      <RecordPaymentModal
        visible={isRecordOpen}
        onClose={() => setIsRecordOpen(false)}
        members={members}
        preSelectedMemberId={recordMemberId}
        onRecord={(id, amt, m, note) => {
          recordCustomPayment(id, amt, m, note);
        }}
      />

      <AddMemberModal
        visible={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onAdd={(name, phone, plan, planFee, admFee, initPaid) => {
          addMember(name, phone, plan, planFee, admFee, initPaid);
        }}
        defaultMonthlyFee={settings.monthlyFee}
        defaultQuarterlyFee={settings.quarterlyFee}
        defaultAdmissionFee={settings.admissionFee}
      />

      <MemberDetailModal
        member={selectedMember}
        visible={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setSelectedMember(null);
        }}
        onOpenRecord={(id) => {
          setRecordMemberId(id);
          setIsRecordOpen(true);
        }}
        onOpenReminder={(m) => {
          setReminderMember(m);
          setIsReminderOpen(true);
        }}
        onDeleteMember={(id) => {
          deleteMember(id);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  gymBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    alignSelf: 'flex-start',
    marginBottom: 4,
  },
  gymLocationText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#007AFF',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  addBtnHeader: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  financialRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  finCard: {
    flex: 1,
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
  },
  collectedCard: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  pendingCard: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  cardTagGreen: {
    fontSize: 11,
    fontWeight: '800',
    color: '#059669',
    letterSpacing: 0.5,
  },
  cardTagRed: {
    fontSize: 11,
    fontWeight: '800',
    color: '#E11D48',
    letterSpacing: 0.5,
  },
  amountGreen: {
    fontSize: 22,
    fontWeight: '800',
    color: '#065F46',
    marginBottom: 4,
  },
  amountRed: {
    fontSize: 22,
    fontWeight: '800',
    color: '#9F1239',
    marginBottom: 4,
  },
  subtextGreen: {
    fontSize: 12,
    color: '#059669',
    fontWeight: '500',
  },
  subtextRed: {
    fontSize: 12,
    color: '#E11D48',
    fontWeight: '500',
  },
  settlementBanner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 1,
  },
  settlementLeft: {
    flex: 1,
    paddingRight: 12,
  },
  settlementTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 3,
  },
  settlementSubtitle: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 16,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  primaryActionBtn: {
    flex: 1,
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryActionBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
  },
  secondaryActionBtnText: {
    color: '#007AFF',
    fontSize: 15,
    fontWeight: '700',
  },
  undoToast: {
    backgroundColor: '#1E293B',
    borderRadius: 30,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 16,
  },
  undoText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '500',
  },
  undoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 12,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 255, 255, 0.2)',
  },
  undoBtnText: {
    color: '#007AFF',
    fontSize: 13,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 1,
  },
  sectionBadge: {
    fontSize: 11,
    fontWeight: '600',
    color: '#EF4444',
  },
  allClearedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  clearedIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  allClearedTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  allClearedSubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  membersList: {
    gap: 10,
  },
  memberCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 6,
    elevation: 1,
  },
  memberAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#007AFF',
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  memberPlanText: {
    fontSize: 12,
    color: '#64748B',
  },
  dueHighlight: {
    color: '#EF4444',
    fontWeight: '600',
  },
  memberActions: {
    alignItems: 'flex-end',
    gap: 6,
  },
  dueAmountText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#EF4444',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  markPaidBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  waBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
});
