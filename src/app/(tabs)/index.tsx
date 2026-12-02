import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Plus,
  Check,
  ChevronRight,
  RotateCcw,
  Clock,
  TrendingUp,
  User,
  Sparkles,
  MessageCircle,
  Dumbbell,
  Users,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { WhatsAppReminderModal } from '../../components/WhatsAppReminderModal';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { AddMemberModal } from '../../components/AddMemberModal';
import { MemberDetailModal } from '../../components/MemberDetailModal';
import { SuccessCelebrationModal } from '../../components/SuccessCelebrationModal';
import { FirstRunSetupModal } from '../../components/FirstRunSetupModal';
import { QuickPaySheet } from '../../components/QuickPaySheet';
import { MemberAvatar } from '../../components/MemberAvatar';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { FloatingCoin } from '../../components/animated/FloatingCoin';
import { WaveBackground } from '../../components/animated/WaveBackground';
import { AnimatedCircularProgress } from '../../components/animated/AnimatedCircularProgress';
import { NumberTicker } from '../../components/animated/NumberTicker';
import { AmbientParticles } from '../../components/animated/AmbientParticles';
import { formatRupees, formatMonthYearPeriod, formatFullDate } from '../../utils/format';
import { playTaptic } from '../../utils/haptics';
import { Member, CelebrationEventState } from '../../types';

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
    waiveMemberFee,
    toggleMemberAbsent,
  } = useGym();

  const [reminderMember, setReminderMember] = useState<Member | null>(null);
  const [isReminderOpen, setIsReminderOpen] = useState(false);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [recordMemberId, setRecordMemberId] = useState<string | undefined>();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [quickPayMember, setQuickPayMember] = useState<Member | null>(null);

  const [celebration, setCelebration] = useState<CelebrationEventState>({
    visible: false,
    memberName: '',
  });

  const activeMembers = useMemo(() => members.filter((m) => !m.isArchived), [members]);
  const pendingMembers = useMemo(() => activeMembers.filter((m) => m.dueAmount > 0), [activeMembers]);

  const handleQuickMarkPaid = (member: Member) => {
    setQuickPayMember(member);
  };

  const completeQuickPay = (mode: 'CASH' | 'UPI') => {
    if (!quickPayMember) return;
    const receipt = markMemberPaid(quickPayMember.id, mode);
    setQuickPayMember(null);
    if (receipt) {
      if (receipt.amount > 0) {
        setCelebration({
          visible: true,
          amount: receipt.amount,
          memberName: receipt.memberName,
          receiptNumber: receipt.receiptNumber,
        });
      } else {
        playTaptic('success');
      }
    }
  };

  const handleOpenReminder = (member: Member) => {
    playTaptic('light');
    setReminderMember(member);
    setIsReminderOpen(true);
  };

  const handleOpenMemberDetail = (member: Member) => {
    playTaptic('light');
    router.push({ pathname: '/member/[id]', params: { id: member.id } } as any);
  };

  const currentMonthName = formatMonthYearPeriod(new Date()).split(' ')[0].toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.responsiveContainer}>
          {/* Top Bar Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <View style={styles.gymBrandRow}>
                <View style={styles.brandBadgeMini}>
                  <Dumbbell size={18} color="#B38A38" strokeWidth={2.4} />
                </View>
                <View>
                  <Text style={styles.headerTitle} numberOfLines={1}>{settings.gymName || 'Royal Gym'}</Text>
                  <Text style={styles.todayDateText} allowFontScaling={false}>
                    TODAY • {formatFullDate().toUpperCase()}
                  </Text>
                </View>
              </View>
            </View>

            {/* Right Action Icons */}
            <View style={styles.headerRight}>
              <ScalePressable
                style={styles.profileCircleBtn}
                onPress={() => {
                  playTaptic('selection');
                  router.push('/(tabs)/settings');
                }}
                haptic="selection"
              >
                <User size={18} color="#0066FF" strokeWidth={2} />
              </ScalePressable>
            </View>
          </View>

          {/* Quick Glance Micro-Chips */}
          <View style={styles.glanceChipsContainer}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.glanceChipsScroll}
            >
              {/* Chip 1: Settlement Rate */}
              <ScalePressable
                style={[styles.glanceChip, styles.glanceChipGreen]}
                onPress={() => {
                  playTaptic('selection');
                  router.push('/(tabs)/payments');
                }}
                scaleTo={0.96}
                haptic="none"
              >
                <TrendingUp size={12} color="#059669" strokeWidth={2.4} />
                <Text style={styles.glanceChipTextGreen} allowFontScaling={false}>
                  {stats.settlementRatio}% Settled
                </Text>
              </ScalePressable>

              {/* Chip 2: Active Members */}
              <ScalePressable
                style={[styles.glanceChip, styles.glanceChipBlue]}
                onPress={() => {
                  playTaptic('selection');
                  router.push('/(tabs)/members');
                }}
                scaleTo={0.96}
                haptic="none"
              >
                <Users size={12} color="#0066FF" strokeWidth={2.4} />
                <Text style={styles.glanceChipTextBlue} allowFontScaling={false}>
                  {stats.activeCount} Active
                </Text>
              </ScalePressable>

              {/* Chip 3: Pending Dues */}
              <ScalePressable
                style={[styles.glanceChip, styles.glanceChipRose]}
                onPress={() => {
                  playTaptic('selection');
                  router.push({ pathname: '/(tabs)/members', params: { filter: 'pending' } });
                }}
                scaleTo={0.96}
                haptic="none"
              >
                <Clock size={12} color="#E11D48" strokeWidth={2.4} />
                <Text style={styles.glanceChipTextRose} allowFontScaling={false}>
                  {stats.pendingCount} Pending
                </Text>
              </ScalePressable>

              {/* Chip 4: Paid this cycle */}
              <ScalePressable
                style={[styles.glanceChip, styles.glanceChipAmber]}
                onPress={() => {
                  playTaptic('selection');
                  router.push({ pathname: '/(tabs)/members', params: { filter: 'paid' } });
                }}
                scaleTo={0.96}
                haptic="none"
              >
                <Sparkles size={12} color="#B45309" strokeWidth={2.4} />
                <Text style={styles.glanceChipTextAmber} allowFontScaling={false}>
                  {stats.paidCount} Paid Up
                </Text>
              </ScalePressable>
            </ScrollView>
          </View>

          {/* ========================================================
              MAIN PRIORITY: PREMIUM FINTECH FINANCIAL OVERVIEW CARD
              ======================================================== */}
          <View style={styles.overviewCard}>
            {/* Ambient Floating Sparks */}
            <AmbientParticles />

            {/* Header Row: Month Label & Circular Progress Indicator */}
            <View style={styles.cardHeaderRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.monthLabel} numberOfLines={1}>{currentMonthName} SUMMARY</Text>
                <Text style={styles.monthSublabel} numberOfLines={1}>Financial Health &amp; Dues Ledger</Text>
              </View>

              {/* Circular Settlement Progress Gauge */}
              <View style={styles.settlementGaugePill}>
                <Text style={styles.settlementGaugeLabel} allowFontScaling={false}>Settlement</Text>
                <AnimatedCircularProgress value={stats.settlementRatio} size={36} strokeWidth={3.5} />
              </View>
            </View>

            {/* DUAL FINTECH FINANCIAL CARDS (Collected & Pending) */}
            <View style={styles.dualCardsRow}>
              {/* =====================================
                  CARD A: COLLECTED (Green Fintech Theme)
                  ===================================== */}
              <ScalePressable
                style={styles.greenCardWrapper}
                onPress={() => {
                  playTaptic('selection');
                  router.push('/(tabs)/payments');
                }}
                scaleTo={0.97}
                haptic="none"
              >
                <LinearGradient
                  colors={['rgba(16, 185, 129, 0.08)', 'rgba(5, 150, 105, 0.03)', '#FFFFFF']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.greenCardGradient}
                >
                  {/* Animated Wave at Bottom */}
                  <WaveBackground color="#10B981" />

                  {/* Card Top: Label & Floating Rupee Coin */}
                  <View style={styles.cardTopRow}>
                    <View style={styles.cardTagRow}>
                      <View style={styles.dotGreen} />
                      <Text style={styles.collectedTagText} numberOfLines={1} allowFontScaling={false}>
                        Collected
                      </Text>
                    </View>
                    <FloatingCoin theme="green" size={38} />
                  </View>

                  {/* Card Center: Animated Number Ticker */}
                  <View style={styles.cardNumberBox}>
                    <NumberTicker
                      value={stats.thisMonthCollected}
                      isCurrency={true}
                      style={styles.collectedAmountText}
                    />
                  </View>

                  {/* Card Bottom: Micro Trend Indicator */}
                  <View style={styles.trendRow}>
                    <View style={styles.trendIconBox}>
                      <TrendingUp size={10} color="#16A34A" strokeWidth={2.4} />
                    </View>
                    <Text style={styles.trendText} numberOfLines={1} ellipsizeMode="tail">
                      {stats.collectionGrowthPct >= 0 ? `+${stats.collectionGrowthPct}%` : `${stats.collectionGrowthPct}%`} mo • Week ₹{stats.thisWeekCollected}
                    </Text>
                  </View>
                </LinearGradient>
              </ScalePressable>

              {/* =====================================
                  CARD B: PENDING (Pink/Red Fintech Theme)
                  ===================================== */}
              <ScalePressable
                style={styles.pinkCardWrapper}
                onPress={() => {
                  playTaptic('selection');
                  router.push({ pathname: '/(tabs)/members', params: { filter: 'pending' } });
                }}
                scaleTo={0.97}
                haptic="none"
              >
                <LinearGradient
                  colors={['rgba(244, 63, 94, 0.08)', 'rgba(225, 29, 72, 0.03)', '#FFFFFF']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.pinkCardGradient}
                >
                  {/* Animated Wave at Bottom */}
                  <WaveBackground color="#F43F5E" />

                  {/* Card Top: Label & Floating Rupee Coin */}
                  <View style={styles.cardTopRow}>
                    <View style={styles.cardTagRow}>
                      <View style={styles.dotRosePulse} />
                      <Text style={styles.pendingTagText} numberOfLines={1} allowFontScaling={false}>
                        Pending Dues
                      </Text>
                    </View>
                    <FloatingCoin theme="pink" size={38} delay={0.6} />
                  </View>

                  {/* Card Center: Animated Number Ticker */}
                  <View style={styles.cardNumberBox}>
                    <NumberTicker
                      value={stats.totalPending}
                      isCurrency={true}
                      style={styles.pendingAmountText}
                    />
                  </View>

                  {/* Card Bottom: Pending Members Count Badge */}
                  <View style={styles.pendingMembersRow}>
                    <View style={styles.pendingDotSmall} />
                    <Text style={styles.pendingMembersText} numberOfLines={1} ellipsizeMode="tail">
                      {stats.pendingCount} dues pending
                    </Text>
                  </View>
                </LinearGradient>
              </ScalePressable>
            </View>

            {/* SETTLEMENT PROGRESS BAR */}
            <View style={styles.progressSection}>
              <View style={styles.progressLabelRow}>
                <Text style={styles.progressTitle}>Settlement Progress</Text>
                <Text style={styles.progressPercentText}>
                  {stats.settlementRatio}% Settled
                </Text>
              </View>

              {/* Glowing Gradient Track */}
              <View style={styles.progressBarTrack}>
                <LinearGradient
                  colors={['#007AFF', '#6366F1', '#10B981']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[
                    styles.progressBarFill,
                    { width: `${Math.min(100, Math.max(4, stats.settlementRatio))}%` },
                  ]}
                />
              </View>
            </View>

            {/* STATS BREAKDOWN FOOTER */}
            <View style={styles.statsBreakdownRow}>
              <Text style={styles.breakdownItem}>
                <Text style={styles.breakdownBoldPrimary}>{stats.activeCount}</Text> Active
              </Text>
              <Text style={styles.breakdownDot}>•</Text>
              <View style={styles.breakdownGroup}>
                <View style={styles.dotGreenSolid} />
                <Text style={styles.breakdownItem}>
                  <Text style={styles.breakdownBold}>{stats.paidCount}</Text> paid
                </Text>
              </View>
              <Text style={styles.breakdownDot}>•</Text>
              <View style={styles.breakdownGroup}>
                <View style={styles.dotRoseSolid} />
                <Text style={styles.breakdownItem}>
                  <Text style={styles.breakdownBold}>{stats.pendingCount}</Text> pending
                </Text>
              </View>
            </View>
          </View>

          {/* Quick Action Buttons (Spring Scale-on-Press) */}
          <View style={styles.quickActionsRow}>
            {/* Record Payment Button */}
            <ScalePressable
              style={styles.recordActionBtn}
              onPress={() => {
                setRecordMemberId(undefined);
                setIsRecordOpen(true);
              }}
              haptic="light"
            >
              <Plus size={18} color="#FFFFFF" strokeWidth={2.6} />
              <Text
                style={styles.recordActionText}
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.8}
                allowFontScaling={false}
              >
                Record Payment
              </Text>
            </ScalePressable>

            {/* Add Member Button */}
            <ScalePressable
              style={styles.addActionBtn}
              onPress={() => {
                setIsAddOpen(true);
              }}
              haptic="light"
            >
              <Plus size={18} color="#0066FF" strokeWidth={2.6} />
              <Text
                style={styles.addActionText}
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.8}
                allowFontScaling={false}
              >
                Add Member
              </Text>
            </ScalePressable>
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
                <RotateCcw size={13} color="#007AFF" />
                <Text style={styles.undoBtnText}>Undo</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Pending Dues Section */}
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionHeaderLeft}>
              <Text style={styles.sectionHeading}>Pending dues</Text>
              {pendingMembers.length > 0 && (
                <View style={styles.duesCountBadge}>
                  <Text style={styles.duesCountText}>{pendingMembers.length}</Text>
                </View>
              )}
            </View>

            <TouchableOpacity
              style={styles.seeAllBtn}
              onPress={() => {
                playTaptic('selection');
                router.push({ pathname: '/(tabs)/members', params: { filter: 'pending' } });
              }}
            >
              <Text style={styles.seeAllText}>See all</Text>
              <ChevronRight size={14} color="#0066FF" strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          {/* Pending Dues List */}
          {pendingMembers.length === 0 ? (
            <View style={styles.allClearedCard}>
              <View style={styles.clearedIconCircle}>
                <Sparkles size={20} color="#16A34A" strokeWidth={2.2} />
              </View>
              <Text style={styles.allClearedTitle}>All Fees Cleared</Text>
              <Text style={styles.allClearedSubtitle}>
                Every active member has paid fees for this cycle.
              </Text>
            </View>
          ) : (
            <View style={styles.duesList}>
              {pendingMembers.map((member) => (
                <ScalePressable
                  key={member.id}
                  style={styles.dueItemCard}
                  onPress={() => handleOpenMemberDetail(member)}
                  haptic="none"
                >
                  <View style={styles.dueItemLeft}>
                    {/* Circle Avatar with Photo or Initials */}
                    <View style={styles.avatarCircle}>
                      <MemberAvatar
                        photoUri={member.photoUri}
                        initials={member.initials}
                        imageStyle={styles.avatarImage}
                        textStyle={styles.avatarText}
                      />
                    </View>

                    <View style={styles.dueItemDetails}>
                      <Text style={styles.dueItemName} numberOfLines={1} ellipsizeMode="tail">
                        {member.fullName}
                      </Text>
                      <View style={styles.dueMetaRow}>
                        <Clock size={11} color="#E11D48" strokeWidth={1.8} />
                        <Text style={styles.dueMetaText} numberOfLines={1}>
                          {member.dueStatusText || 'Overdue'}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.dueItemRight}>
                    <Text style={styles.dueAmount} numberOfLines={1} allowFontScaling={false}>
                      {formatRupees(member.dueAmount)}
                    </Text>

                    <View style={styles.actionButtonsRow}>
                      {/* WhatsApp Reminder Button */}
                      {member.phone ? (
                        <ScalePressable
                          style={styles.whatsappRoundBtn}
                          onPress={(e) => {
                            e.stopPropagation();
                            handleOpenReminder(member);
                          }}
                          haptic="light"
                        >
                          <MessageCircle size={17} color="#FFFFFF" strokeWidth={2.4} />
                        </ScalePressable>
                      ) : null}

                      {/* Quick Mark Paid Checkmark Button */}
                      <ScalePressable
                        style={styles.markPaidRoundBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          handleQuickMarkPaid(member);
                        }}
                        haptic="none"
                      >
                        <Check size={17} color="#FFFFFF" strokeWidth={2.8} />
                      </ScalePressable>
                    </View>
                  </View>
                </ScalePressable>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Modals: Lazy-mounted only when opened for maximum initial render performance */}
      {isReminderOpen && (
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
      )}

      {isRecordOpen && (
        <RecordPaymentModal
          visible={isRecordOpen}
          onClose={() => {
            setIsRecordOpen(false);
            setRecordMemberId(undefined);
          }}
          members={activeMembers}
          preSelectedMemberId={recordMemberId}
          onRecord={(id, amt, m, note) => {
            const receipt = recordCustomPayment(id, amt, m, note);
            setRecordMemberId(undefined);
            if (receipt) {
              setCelebration({
                visible: true,
                amount: receipt.amount,
                memberName: receipt.memberName,
                receiptNumber: receipt.receiptNumber,
              });
            }
          }}
        />
      )}

      {isAddOpen && (
        <AddMemberModal
          visible={isAddOpen}
          onClose={() => setIsAddOpen(false)}
          onAdd={(name, phone, plan, planFee, admFee, initPaid, mode, joiningDate, photoUri, discount) => {
            const { member, receipt } = addMember(name, phone, plan, planFee, admFee, initPaid, mode, joiningDate, photoUri, discount);
            setCelebration({
              visible: true,
              amount: receipt?.amount,
              memberName: member.fullName,
              receiptNumber: receipt?.receiptNumber,
              title: initPaid > 0 ? 'Member Enrolled & Paid' : 'Member Enrolled!',
              subtitle: initPaid > 0 ? undefined : 'Welcome to the Royal Family 🎉',
            });
          }}
        />
      )}

      {isDetailOpen && (
        <MemberDetailModal
          member={selectedMember ? members.find((m) => m.id === selectedMember.id) || selectedMember : null}
          visible={isDetailOpen}
          onClose={() => {
            setIsDetailOpen(false);
            setSelectedMember(null);
          }}
          onOpenRecord={(id) => {
            setIsDetailOpen(false);
            setSelectedMember(null);
            setRecordMemberId(id);
            setTimeout(() => setIsRecordOpen(true), 80);
          }}
          onOpenReminder={(m) => {
            setIsDetailOpen(false);
            setSelectedMember(null);
            setReminderMember(m);
            setTimeout(() => setIsReminderOpen(true), 80);
          }}
          onDeleteMember={(id, purgePayments) => {
            deleteMember(id, purgePayments);
          }}
          onWaiveFee={(id) => {
            waiveMemberFee(id);
          }}
          onToggleAbsent={(id) => {
            toggleMemberAbsent(id);
          }}
        />
      )}

      {/* Apple Pay Style Success Celebration Burst */}
      {celebration.visible && (
        <SuccessCelebrationModal
          visible={celebration.visible}
          amount={celebration.amount}
          memberName={celebration.memberName}
          receiptNumber={celebration.receiptNumber}
          title={celebration.title}
          subtitle={celebration.subtitle}
          onClose={() => setCelebration((prev) => ({ ...prev, visible: false }))}
        />
      )}

      {/* iOS Apple Wallet Style Tactile Quick-Pay Sheet */}
      <QuickPaySheet
        member={quickPayMember}
        visible={Boolean(quickPayMember)}
        onClose={() => setQuickPayMember(null)}
        onSelectMode={completeQuickPay}
      />

      {/* First-Run Gym Profile Onboarding Modal */}
      <FirstRunSetupModal />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 96,
  },
  responsiveContainer: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },

  /* Top Bar Header */
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingTop: 4,
  },
  headerLeft: {
    flex: 1,
  },
  gymBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandBadgeMini: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(197, 160, 89, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(197, 160, 89, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: '#0F172A',
  },
  todayDateText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.8,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },
  profileCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#E5F0FF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 5,
    elevation: 2,
  },

  /* Quick Glance Micro-Chips */
  glanceChipsContainer: {
    marginBottom: 14,
    marginHorizontal: -16,
  },
  glanceChipsScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  glanceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 20,
    borderWidth: 1,
  },
  glanceChipGreen: {
    backgroundColor: '#F0FDF4',
    borderColor: 'rgba(16, 185, 129, 0.25)',
  },
  glanceChipTextGreen: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#059669',
  },
  glanceChipBlue: {
    backgroundColor: '#EFF6FF',
    borderColor: 'rgba(0, 102, 255, 0.22)',
  },
  glanceChipTextBlue: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0066FF',
  },
  glanceChipRose: {
    backgroundColor: '#FFF1F2',
    borderColor: 'rgba(244, 63, 94, 0.22)',
  },
  glanceChipTextRose: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#E11D48',
  },
  glanceChipAmber: {
    backgroundColor: '#FFFBEB',
    borderColor: 'rgba(245, 158, 11, 0.25)',
  },
  glanceChipTextAmber: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#B45309',
  },

  /* =====================================
     MAIN OVERVIEW CARD CONTAINER
     ===================================== */
  overviewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 20,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 2,
    position: 'relative',
    overflow: 'hidden',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    zIndex: 2,
  },
  monthLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#64748B',
    textTransform: 'uppercase',
  },
  monthSublabel: {
    fontSize: 13,
    fontWeight: '400',
    color: '#94A3B8',
    marginTop: 2,
  },
  settlementGaugePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    paddingLeft: 12,
    paddingRight: 4,
    paddingVertical: 4,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
  },
  settlementGaugeLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },

  /* Dual Fintech Cards Row */
  dualCardsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 18,
    zIndex: 2,
  },
  greenCardWrapper: {
    flex: 1,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    overflow: 'hidden',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 1,
  },
  greenCardGradient: {
    padding: 14,
    minHeight: 136,
    justifyContent: 'space-between',
    position: 'relative',
  },
  pinkCardWrapper: {
    flex: 1,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.25)',
    overflow: 'hidden',
    shadowColor: '#F43F5E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 1,
  },
  pinkCardGradient: {
    padding: 14,
    minHeight: 136,
    justifyContent: 'space-between',
    position: 'relative',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 2,
  },
  cardTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dotGreen: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  dotRosePulse: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#F43F5E',
  },
  collectedTagText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#065F46',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  pendingTagText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#9F1239',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  cardNumberBox: {
    marginVertical: 4,
    zIndex: 2,
  },
  collectedAmountText: {
    fontSize: 23,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: '#0F172A',
    lineHeight: 28,
    includeFontPadding: false,
  },
  pendingAmountText: {
    fontSize: 23,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: '#E11D48',
    lineHeight: 28,
    includeFontPadding: false,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    zIndex: 2,
  },
  trendIconBox: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  trendText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#15803D',
  },
  pendingMembersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    zIndex: 2,
  },
  pendingDotSmall: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E11D48',
  },
  pendingMembersText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#BE123C',
  },

  /* Settlement Progress Section */
  progressSection: {
    marginBottom: 16,
    zIndex: 2,
  },
  progressLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 7,
  },
  progressTitle: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#64748B',
  },
  progressPercentText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  progressBarTrack: {
    width: '100%',
    height: 8,
    backgroundColor: '#F1F5F9',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },

  /* Stats Breakdown Footer */
  statsBreakdownRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(241, 245, 249, 0.9)',
    zIndex: 2,
  },
  breakdownGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  breakdownDot: {
    fontSize: 12,
    color: '#CBD5E1',
  },
  breakdownItem: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
  },
  breakdownBoldPrimary: {
    color: '#0066FF',
    fontWeight: '700',
  },
  breakdownBold: {
    color: '#1E293B',
    fontWeight: '700',
  },
  dotGreenSolid: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  dotRoseSolid: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#F43F5E',
  },

  /* Quick Actions */
  quickActionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  recordActionBtn: {
    flex: 1,
    height: 54,
    backgroundColor: '#0066FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 3,
  },
  recordActionText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  addActionBtn: {
    flex: 1,
    height: 54,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#0066FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  addActionText: {
    color: '#0066FF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },

  /* Global Undo Toast */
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
    fontSize: 12.5,
    fontWeight: '400',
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
    fontSize: 12.5,
    fontWeight: '600',
  },

  /* Pending Dues Section */
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.3,
    color: '#0F172A',
  },
  duesCountBadge: {
    backgroundColor: '#E11D48',
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  duesCountText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '600',
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#0066FF',
  },
  allClearedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  clearedIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  allClearedTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 3,
  },
  allClearedSubtitle: {
    fontSize: 12.5,
    fontWeight: '400',
    color: '#64748B',
    textAlign: 'center',
  },
  duesList: {
    gap: 9,
  },
  dueItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(241, 245, 249, 0.9)',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  dueItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 8,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E5F0FF',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0066FF',
    includeFontPadding: false,
  },
  dueItemDetails: {
    flex: 1,
  },
  dueItemName: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 3,
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  dueMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dueMetaText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#E11D48',
    includeFontPadding: false,
  },
  dueItemRight: {
    alignItems: 'flex-end',
    gap: 6,
    flexShrink: 0,
  },
  dueAmount: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#0F172A',
    includeFontPadding: false,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  whatsappRoundBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#25D366',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#25D366',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 2,
  },
  markPaidRoundBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 4,
    elevation: 2,
  },
});