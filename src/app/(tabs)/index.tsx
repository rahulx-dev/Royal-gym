import React, { useState } from 'react';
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
  MapPin,
  ChevronRight,
  RotateCcw,
  Bell,
  Clock,
  TrendingUp,
  User,
  Sparkles,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { WhatsAppReminderModal } from '../../components/WhatsAppReminderModal';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { AddMemberModal } from '../../components/AddMemberModal';
import { MemberDetailModal } from '../../components/MemberDetailModal';
import { SuccessCelebrationModal } from '../../components/SuccessCelebrationModal';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { FloatingCoin } from '../../components/animated/FloatingCoin';
import { WaveBackground } from '../../components/animated/WaveBackground';
import { AnimatedCircularProgress } from '../../components/animated/AnimatedCircularProgress';
import { NumberTicker } from '../../components/animated/NumberTicker';
import { AmbientParticles } from '../../components/animated/AmbientParticles';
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

  const [celebration, setCelebration] = useState<{
    visible: boolean;
    amount: number;
    memberName: string;
    receiptNumber?: string;
  }>({
    visible: false,
    amount: 0,
    memberName: '',
  });

  const pendingMembers = members.filter((m) => m.dueAmount > 0);

  const handleQuickMarkPaid = (member: Member) => {
    const receipt = markMemberPaid(member.id, 'UPI');
    if (receipt) {
      setCelebration({
        visible: true,
        amount: receipt.amount,
        memberName: receipt.memberName,
        receiptNumber: receipt.receiptNumber,
      });
    }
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

  const currentMonthName = new Date().toLocaleString('en-US', { month: 'long' }).toUpperCase();
  const locationLabel = settings.location ? settings.location.split(',')[0].trim() : 'Chandankiyari';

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
              <Text style={styles.headerTitle}>Overview</Text>
              {/* Location Pill */}
              <View style={styles.locationPill}>
                <MapPin size={11} color="#0066FF" strokeWidth={2.2} />
                <Text style={styles.locationText} numberOfLines={1}>
                  {locationLabel}
                </Text>
                <View style={styles.liveDot} />
              </View>
            </View>

            {/* Right Action Icons */}
            <View style={styles.headerRight}>
              <ScalePressable
                style={styles.iconCircleBtn}
                onPress={() => {
                  playTaptic('selection');
                  if (pendingMembers.length > 0) {
                    router.push({ pathname: '/(tabs)/members', params: { filter: 'pending' } });
                  }
                }}
                haptic="selection"
              >
                <Bell size={18} color="#475569" strokeWidth={1.8} />
                {pendingMembers.length > 0 && <View style={styles.badgeNotification} />}
              </ScalePressable>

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

          {/* ========================================================
              MAIN PRIORITY: PREMIUM FINTECH FINANCIAL OVERVIEW CARD
              ======================================================== */}
          <View style={styles.overviewCard}>
            {/* Ambient Floating Sparks */}
            <AmbientParticles />

            {/* Header Row: Month Label & Circular Progress Indicator */}
            <View style={styles.cardHeaderRow}>
              <View>
                <Text style={styles.monthLabel}>{currentMonthName} SUMMARY</Text>
                <Text style={styles.monthSublabel}>Financial Health &amp; Dues Ledger</Text>
              </View>

              {/* Circular Settlement Progress Gauge */}
              <View style={styles.settlementGaugePill}>
                <Text style={styles.settlementGaugeLabel}>Settlement</Text>
                <AnimatedCircularProgress value={stats.settlementRatio} size={36} strokeWidth={3.5} />
              </View>
            </View>

            {/* DUAL FINTECH FINANCIAL CARDS (Collected & Pending) */}
            <View style={styles.dualCardsRow}>
              {/* =====================================
                  CARD A: COLLECTED (Green Fintech Theme)
                  ===================================== */}
              <View style={styles.greenCardWrapper}>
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
                      <Text style={styles.collectedTagText}>Collected</Text>
                    </View>
                    <FloatingCoin theme="green" size={32} />
                  </View>

                  {/* Card Center: Animated Number Ticker */}
                  <View style={styles.cardNumberBox}>
                    <NumberTicker
                      value={stats.totalCollected}
                      isCurrency={true}
                      style={styles.collectedAmountText}
                    />
                  </View>

                  {/* Card Bottom: Micro Trend Indicator */}
                  <View style={styles.trendRow}>
                    <View style={styles.trendIconBox}>
                      <TrendingUp size={10} color="#16A34A" strokeWidth={2.4} />
                    </View>
                    <Text style={styles.trendText}>+12% vs last month</Text>
                  </View>
                </LinearGradient>
              </View>

              {/* =====================================
                  CARD B: PENDING (Pink/Red Fintech Theme)
                  ===================================== */}
              <View style={styles.pinkCardWrapper}>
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
                      <Text style={styles.pendingTagText}>Pending Dues</Text>
                    </View>
                    <FloatingCoin theme="pink" size={32} delay={0.6} />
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
                    <Text style={styles.pendingMembersText}>
                      {stats.pendingCount} dues pending
                    </Text>
                  </View>
                </LinearGradient>
              </View>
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
              <Plus size={16} color="#FFFFFF" strokeWidth={2.4} />
              <Text style={styles.recordActionText}>Record Payment</Text>
            </ScalePressable>

            {/* Add Member Button */}
            <ScalePressable
              style={styles.addActionBtn}
              onPress={() => {
                setIsAddOpen(true);
              }}
              haptic="light"
            >
              <Plus size={16} color="#0066FF" strokeWidth={2.4} />
              <Text style={styles.addActionText}>Add Member</Text>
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
                    {/* Circle Avatar with Initials */}
                    <View style={styles.avatarCircle}>
                      <Text style={styles.avatarText}>{member.initials}</Text>
                    </View>

                    <View style={styles.dueItemDetails}>
                      <Text style={styles.dueItemName} numberOfLines={1}>
                        {member.fullName}
                      </Text>
                      <View style={styles.dueMetaRow}>
                        <Clock size={11} color="#E11D48" strokeWidth={1.8} />
                        <Text style={styles.dueMetaText}>
                          {member.dueStatusText || 'Overdue'}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.dueItemRight}>
                    <Text style={styles.dueAmount}>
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
                          <Text style={styles.whatsappIconGlyph}>💬</Text>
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
                        <Check size={14} color="#FFFFFF" strokeWidth={2.6} />
                      </ScalePressable>
                    </View>
                  </View>
                </ScalePressable>
              ))}
            </View>
          )}
        </View>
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
          const receipt = recordCustomPayment(id, amt, m, note);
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

      {/* Apple Pay Style Success Celebration Burst */}
      <SuccessCelebrationModal
        visible={celebration.visible}
        amount={celebration.amount}
        memberName={celebration.memberName}
        receiptNumber={celebration.receiptNumber}
        onClose={() => setCelebration((prev) => ({ ...prev, visible: false }))}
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
    marginBottom: 14,
    paddingTop: 4,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '600',
    letterSpacing: -0.4,
    color: '#0F172A',
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EEF2F6',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 16,
  },
  locationText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#475569',
    maxWidth: 120,
  },
  liveDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#10B981',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EEF2F6',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  badgeNotification: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EF4444',
  },
  profileCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E5F0FF',
    justifyContent: 'center',
    alignItems: 'center',
  },

  /* =====================================
     MAIN OVERVIEW CARD CONTAINER
     ===================================== */
  overviewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 18,
    marginBottom: 16,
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
    marginBottom: 14,
    zIndex: 2,
  },
  monthLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
    color: '#64748B',
    textTransform: 'uppercase',
  },
  monthSublabel: {
    fontSize: 11.5,
    fontWeight: '400',
    color: '#94A3B8',
    marginTop: 1,
  },
  settlementGaugePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    paddingLeft: 10,
    paddingRight: 4,
    paddingVertical: 3,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
  },
  settlementGaugeLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: '#475569',
  },

  /* Dual Fintech Cards Row */
  dualCardsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
    zIndex: 2,
  },
  greenCardWrapper: {
    flex: 1,
    borderRadius: 20,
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
    padding: 12,
    minHeight: 124,
    justifyContent: 'space-between',
    position: 'relative',
  },
  pinkCardWrapper: {
    flex: 1,
    borderRadius: 20,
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
    padding: 12,
    minHeight: 124,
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
    fontSize: 10.5,
    fontWeight: '600',
    color: '#065F46',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  pendingTagText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#9F1239',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  cardNumberBox: {
    marginVertical: 4,
    zIndex: 2,
  },
  collectedAmountText: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: '#0F172A',
    lineHeight: 28,
  },
  pendingAmountText: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: '#E11D48',
    lineHeight: 28,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    zIndex: 2,
  },
  trendIconBox: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  trendText: {
    fontSize: 10.5,
    fontWeight: '500',
    color: '#15803D',
  },
  pendingMembersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    zIndex: 2,
  },
  pendingDotSmall: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#E11D48',
  },
  pendingMembersText: {
    fontSize: 10.5,
    fontWeight: '500',
    color: '#BE123C',
  },

  /* Settlement Progress Section */
  progressSection: {
    marginBottom: 14,
    zIndex: 2,
  },
  progressLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressTitle: {
    fontSize: 11.5,
    fontWeight: '400',
    color: '#64748B',
  },
  progressPercentText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#0F172A',
  },
  progressBarTrack: {
    width: '100%',
    height: 7,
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
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(241, 245, 249, 0.9)',
    zIndex: 2,
  },
  breakdownGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  breakdownDot: {
    fontSize: 11,
    color: '#CBD5E1',
  },
  breakdownItem: {
    fontSize: 12,
    fontWeight: '400',
    color: '#64748B',
  },
  breakdownBoldPrimary: {
    color: '#0066FF',
    fontWeight: '600',
  },
  breakdownBold: {
    color: '#1E293B',
    fontWeight: '600',
  },
  dotGreenSolid: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#10B981',
  },
  dotRoseSolid: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#F43F5E',
  },

  /* Quick Actions */
  quickActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  recordActionBtn: {
    flex: 1,
    backgroundColor: '#0066FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 16,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  recordActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  addActionBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#0066FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 16,
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  addActionText: {
    color: '#0066FF',
    fontSize: 14,
    fontWeight: '500',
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
    borderRadius: 18,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(241, 245, 249, 0.9)',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 1,
  },
  dueItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E5F0FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0066FF',
  },
  dueItemDetails: {
    flex: 1,
  },
  dueItemName: {
    fontSize: 14.5,
    fontWeight: '500',
    color: '#0F172A',
    marginBottom: 2,
    letterSpacing: -0.2,
  },
  dueMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dueMetaText: {
    fontSize: 11.5,
    fontWeight: '400',
    color: '#E11D48',
  },
  dueItemRight: {
    alignItems: 'flex-end',
    gap: 5,
  },
  dueAmount: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#0F172A',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  whatsappRoundBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#25D366',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#25D366',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  whatsappIconGlyph: {
    fontSize: 12,
  },
  markPaidRoundBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
});
