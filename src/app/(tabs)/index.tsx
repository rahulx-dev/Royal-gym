import React, { ComponentRef, useState, useMemo, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useNavigation } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Check,
  ChevronRight,
  RotateCcw,
  Clock,
  TrendingUp,
  SlidersHorizontal,
  CreditCard,
  UserPlus,
  Sparkles,
  MessageCircle,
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
import { SwipeableMemberRow } from '../../components/animated/SwipeableMemberRow';
import { AnimatedCircularProgress } from '../../components/animated/AnimatedCircularProgress';
import { NumberTicker } from '../../components/animated/NumberTicker';
import { GlassScreenBackdrop } from '../../components/GlassScreenBackdrop';
import { GlassIconBadge, RoyalCrestLogo, TONE_ICON_COLOR } from '../../components/GlassIconBadge';
import { GlassPrimaryButton, GlassPillButton, GlassEmeraldButton } from '../../constants/glass';
import { Fonts } from '../../constants/typography';
import { formatRupees, formatMonthYearPeriod, formatFullDate } from '../../utils/format';
import { isMemberDueSoon } from '../../utils/billing';
import { openPhoneDialer } from '../../utils/whatsapp';
import { useLedgerRefresh } from '../../hooks/useLedgerRefresh';
import { playTaptic } from '../../utils/haptics';
import { safeRouterPush } from '../../utils/navigationGuard';
import { Member, CelebrationEventState } from '../../types';

export default function OverviewScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const isCompact = windowWidth < 360;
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
    refreshLedger,
  } = useGym();

  const navigation = useNavigation();
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const { isRefreshing, handleRefresh } = useLedgerRefresh(refreshLedger);
  const openSwipeableRef = useRef<SwipeableMethods | null>(null);

  useEffect(() => {
    const unsubscribe = (navigation as any).addListener?.('tabPress', () => {
      if (navigation.isFocused()) {
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        playTaptic('selection');
      }
    });
    return unsubscribe;
  }, [navigation]);

  const handleRowOpen = useCallback((methods: SwipeableMethods | null) => {
    if (openSwipeableRef.current && openSwipeableRef.current !== methods) {
      openSwipeableRef.current.close();
    }
    openSwipeableRef.current = methods;
  }, []);

  const handleRowClose = useCallback((methods: SwipeableMethods | null) => {
    if (openSwipeableRef.current === methods) {
      openSwipeableRef.current = null;
    }
  }, []);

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

  const { activeMembers, pendingMembers, displayedPendingMembers, dueSoonCount } = useMemo(() => {
    const active: Member[] = [];
    const pending: Member[] = [];
    let soonCount = 0;
    const now = new Date();

    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      if (m.isArchived) continue;
      active.push(m);
      if (m.dueAmount > 0) {
        pending.push(m);
      } else if (isMemberDueSoon(m, settings, 3, now)) {
        soonCount++;
      }
    }

    pending.sort((a, b) => (b.dueAmount || 0) - (a.dueAmount || 0));
    return {
      activeMembers: active,
      pendingMembers: pending,
      displayedPendingMembers: pending.slice(0, 15),
      dueSoonCount: soonCount,
    };
  }, [members, settings]);

  const handleQuickMarkPaid = useCallback((member: Member) => {
    setQuickPayMember(member);
  }, []);

  const completeQuickPay = async (mode: 'CASH' | 'UPI') => {
    if (!quickPayMember) return;
    const receipt = await markMemberPaid(quickPayMember.id, mode);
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

  const handleOpenReminder = useCallback((member: Member) => {
    playTaptic('light');
    setReminderMember(member);
    setIsReminderOpen(true);
  }, []);

  const handleOpenMemberDetail = useCallback((member: Member) => {
    if (!safeRouterPush(router, { pathname: '/member/[id]', params: { id: member.id } })) return;
    playTaptic('light');
  }, []);

  const currentMonthName = formatMonthYearPeriod(new Date()).split(' ')[0].toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <GlassScreenBackdrop />
      <ScrollView
        ref={scrollViewRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor="#0066FF"
            colors={['#0066FF', '#10B981']}
            progressBackgroundColor="#FFFFFF"
          />
        }
      >
        <View style={styles.responsiveContainer}>
          {/* Top Bar Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <View style={styles.gymBrandRow}>
                <RoyalCrestLogo mode="dumbbell" size={38} showCrownSeal />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={styles.headerTitle}
                    numberOfLines={1}
                    adjustsFontSizeToFit={true}
                    minimumFontScale={0.78}
                  >
                    {settings.gymName || 'Royal Gym'}
                  </Text>
                  <Text style={styles.todayDateText} numberOfLines={1} allowFontScaling={false}>
                    TODAY • {formatFullDate().toUpperCase()}
                  </Text>
                </View>
              </View>
            </View>

            {/* Right Action Icons */}
            <View style={styles.headerRight}>
              <ScalePressable
                onPress={() => {
                  if (!safeRouterPush(router, '/(tabs)/settings')) return;
                  playTaptic('selection');
                }}
                haptic="selection"
              >
                <GlassIconBadge tone="slate" size={40} style={{ borderRadius: 20 }}>
                  <SlidersHorizontal size={17} color={TONE_ICON_COLOR.slate} strokeWidth={1.9} />
                </GlassIconBadge>
              </ScalePressable>
            </View>
          </View>

          {/* Clean Unified Status Strip */}
          <View style={styles.glanceStripBar}>
            <ScalePressable
              style={styles.glanceSegment}
              onPress={() => {
                if (!safeRouterPush(router, { pathname: '/(tabs)/members', params: { filter: 'all' } })) return;
                playTaptic('selection');
              }}
              scaleTo={0.97}
              haptic="none"
            >
              <Users size={12} color="#4F46E5" strokeWidth={2.2} />
              <Text
                style={styles.glancePillText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
                allowFontScaling={false}
              >
                <Text style={styles.glancePillValue}>{stats.activeCount}</Text> Active
              </Text>
            </ScalePressable>

            <View style={styles.glanceDivider} />

            <ScalePressable
              style={styles.glanceSegment}
              onPress={() => {
                if (!safeRouterPush(router, { pathname: '/(tabs)/members', params: { filter: 'paid' } })) return;
                playTaptic('selection');
              }}
              scaleTo={0.97}
              haptic="none"
            >
              <Check size={12} color="#059669" strokeWidth={2.4} />
              <Text
                style={styles.glancePillText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
                allowFontScaling={false}
              >
                <Text style={[styles.glancePillValue, { color: '#059669' }]}>{stats.paidCount}</Text> Paid
              </Text>
            </ScalePressable>

            <View style={styles.glanceDivider} />

            <ScalePressable
              style={styles.glanceSegment}
              onPress={() => {
                if (!safeRouterPush(router, { pathname: '/(tabs)/members', params: { filter: 'pending' } })) return;
                playTaptic('selection');
              }}
              scaleTo={0.97}
              haptic="none"
            >
              <Clock size={12} color="#E11D48" strokeWidth={2.2} />
              <Text
                style={styles.glancePillText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
                allowFontScaling={false}
              >
                <Text style={[styles.glancePillValue, { color: '#E11D48' }]}>{stats.pendingCount}</Text> Pending
              </Text>
            </ScalePressable>

            <View style={styles.glanceDivider} />

            <ScalePressable
              style={styles.glanceSegment}
              onPress={() => {
                if (!safeRouterPush(router, { pathname: '/(tabs)/members', params: { filter: 'due_soon' } })) return;
                playTaptic('selection');
              }}
              scaleTo={0.97}
              haptic="none"
            >
              <Clock size={12} color="#D97706" strokeWidth={2.2} />
              <Text
                style={styles.glancePillText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
                allowFontScaling={false}
              >
                <Text style={[styles.glancePillValue, { color: '#D97706' }]}>{dueSoonCount}</Text> Soon
              </Text>
            </ScalePressable>
          </View>

          {/* ========================================================
              MAIN PRIORITY: LUXURY CRYSTAL FINANCIAL OVERVIEW CARD
              ======================================================== */}
          <View style={styles.overviewCard}>
            <LinearGradient
              colors={['rgba(0, 122, 255, 0.45)', 'rgba(16, 185, 129, 0.38)', 'rgba(99, 102, 241, 0.22)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.overviewTopRim}
              pointerEvents="none"
            />

            {/* Header Row: Month Label & Circular Progress Indicator */}
            <View style={styles.cardHeaderRow}>
              <View style={{ flex: 1, minWidth: 0, paddingRight: 6 }}>
                <Text
                  style={[styles.monthLabel, isCompact && { fontSize: 11, letterSpacing: 0.4 }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit={true}
                  minimumFontScale={0.82}
                >
                  {currentMonthName} LEDGER
                </Text>
              </View>

              {/* Circular Settlement Progress Gauge */}
              <View style={[styles.settlementGaugePill, isCompact && { paddingLeft: 8, gap: 4 }]}>
                <Text
                  style={[styles.settlementGaugeLabel, { fontSize: isCompact ? 10.5 : 11 }]}
                  allowFontScaling={false}
                >
                  Settlement
                </Text>
                <AnimatedCircularProgress
                  value={stats.settlementRatio}
                  size={isCompact ? 30 : 32}
                  strokeWidth={3.5}
                />
              </View>
            </View>

            {/* DUAL CRYSTAL FINANCIAL CARDS (Collected & Pending) */}
            <View style={[styles.dualCardsRow, isCompact && { gap: 8 }]}>
              {/* =====================================
                  CARD A: COLLECTED (Emerald Crystal)
                  ===================================== */}
              <ScalePressable
                style={styles.greenCardWrapper}
                onPress={() => {
                  if (!safeRouterPush(router, '/(tabs)/payments')) return;
                  playTaptic('selection');
                }}
                scaleTo={0.97}
                haptic="none"
              >
                <LinearGradient
                  colors={['rgba(242, 253, 248, 0.88)', 'rgba(255, 255, 255, 0.96)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.greenCardGradient, isCompact && { padding: 11, minHeight: 118 }]}
                >
                  <View style={styles.cardTopRow}>
                    <View style={styles.cardTagRow}>
                      <View style={styles.dotGreen} />
                      <Text
                        style={[styles.collectedTagText, isCompact && { fontSize: 8.5, letterSpacing: 0 }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit={true}
                        minimumFontScale={0.75}
                        allowFontScaling={false}
                      >
                        Collected
                      </Text>
                    </View>
                    <GlassIconBadge tone="emerald" size={isCompact ? 26 : 30}>
                      <TrendingUp size={isCompact ? 13 : 14} color={TONE_ICON_COLOR.emerald} strokeWidth={2} />
                    </GlassIconBadge>
                  </View>

                  {/* Card Center: Animated Number Ticker */}
                  <View style={styles.cardNumberBox}>
                    <NumberTicker
                      value={stats.thisMonthCollected}
                      isCurrency={true}
                      style={[styles.collectedAmountText, isCompact && { fontSize: 19, lineHeight: 23 }]}
                    />
                  </View>

                  {/* Card Bottom: Micro Trend Indicator */}
                  <View style={styles.trendRow}>
                    <View style={[styles.trendIconBox, { width: 14, height: 14 }]}>
                      <TrendingUp size={9} color="#16A34A" strokeWidth={2.4} />
                    </View>
                    <Text
                      style={[styles.trendText, { fontSize: isCompact ? 9.5 : 10 }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit={true}
                      minimumFontScale={0.82}
                      ellipsizeMode="tail"
                    >
                      {stats.collectionGrowthPct >= 0 ? `+${stats.collectionGrowthPct}%` : `${stats.collectionGrowthPct}%`} •{' '}
                      {windowWidth < 400 ? 'Wk' : 'Week'} ₹{stats.thisWeekCollected}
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
                  if (!safeRouterPush(router, { pathname: '/(tabs)/members', params: { filter: 'pending' } })) return;
                  playTaptic('selection');
                }}
                scaleTo={0.97}
                haptic="none"
              >
                <LinearGradient
                  colors={['rgba(255, 244, 246, 0.88)', 'rgba(255, 255, 255, 0.96)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.pinkCardGradient, isCompact && { padding: 11, minHeight: 118 }]}
                >
                  <View style={styles.cardTopRow}>
                    <View style={styles.cardTagRow}>
                      <View style={styles.dotRosePulse} />
                      <Text
                        style={[styles.pendingTagText, isCompact && { fontSize: 8.4, letterSpacing: 0 }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit={true}
                        minimumFontScale={0.75}
                        allowFontScaling={false}
                      >
                        Pending Dues
                      </Text>
                    </View>
                    <GlassIconBadge tone="crimson" size={isCompact ? 26 : 30}>
                      <Clock size={isCompact ? 13 : 14} color={TONE_ICON_COLOR.crimson} strokeWidth={2} />
                    </GlassIconBadge>
                  </View>

                  <View style={styles.cardNumberBox}>
                    <NumberTicker
                      value={stats.totalPending}
                      isCurrency={true}
                      style={[styles.pendingAmountText, isCompact && { fontSize: 20, lineHeight: 24 }]}
                    />
                  </View>

                  <View style={styles.pendingMembersRow}>
                    <View style={styles.pendingDotSmall} />
                    <Text
                      style={[styles.pendingMembersText, isCompact && { fontSize: 10.5 }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {stats.pendingCount} {stats.pendingCount === 1 ? 'due pending' : 'dues pending'}
                    </Text>
                  </View>
                </LinearGradient>
              </ScalePressable>
            </View>

            {/* SETTLEMENT PROGRESS BAR */}
            <View style={styles.progressSection}>
              <View style={styles.progressLabelRow}>
                <Text style={styles.progressTitle}>Cycle Settlement</Text>
                <Text style={styles.progressPercentText}>
                  {stats.settlementRatio}%
                </Text>
              </View>

              <View style={styles.progressBarTrack}>
                <LinearGradient
                  colors={['#007AFF', '#10B981']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[
                    styles.progressBarFill,
                    { width: `${Math.min(100, Math.max(4, stats.settlementRatio))}%` },
                  ]}
                />
              </View>
            </View>
          </View>

          {/* Quick Action Buttons (Spring Scale-on-Press) */}
          <View style={[styles.quickActionsRow, isCompact && { gap: 8 }]}>
            {/* Record Payment Button */}
            <ScalePressable
              style={[styles.recordActionBtn, isCompact && { paddingHorizontal: 8, gap: 5 }]}
              onPress={() => {
                setRecordMemberId(undefined);
                setIsRecordOpen(true);
              }}
              haptic="light"
            >
              <CreditCard size={isCompact ? 15 : 17} color="#FFFFFF" strokeWidth={2} />
              <Text
                style={[styles.recordActionText, { fontSize: isCompact ? 13 : 14.5 }]}
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.78}
                allowFontScaling={false}
              >
                Record Payment
              </Text>
            </ScalePressable>

            {/* Add Member Button */}
            <ScalePressable
              style={[styles.addActionBtn, isCompact && { paddingHorizontal: 8, gap: 5 }]}
              onPress={() => {
                setIsAddOpen(true);
              }}
              haptic="light"
            >
              <UserPlus size={isCompact ? 15 : 17} color="#0F172A" strokeWidth={2} />
              <Text
                style={[styles.addActionText, { fontSize: isCompact ? 13 : 14.5 }]}
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.78}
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
                if (!safeRouterPush(router, { pathname: '/(tabs)/members', params: { filter: 'pending' } })) return;
                playTaptic('selection');
              }}
            >
              <Text style={styles.seeAllText}>See all</Text>
              <ChevronRight size={14} color="#0066FF" strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          {/* Pending Dues List */}
          {pendingMembers.length === 0 ? (
            <View style={styles.allClearedCard}>
              <GlassIconBadge tone="emerald" size={44} style={{ marginBottom: 10 }}>
                <Sparkles size={20} color={TONE_ICON_COLOR.emerald} strokeWidth={1.9} />
              </GlassIconBadge>
              <Text style={styles.allClearedTitle}>All Fees Cleared</Text>
              <Text style={styles.allClearedSubtitle}>
                All dues cleared for this cycle.
              </Text>
            </View>
          ) : (
            <View style={styles.duesList}>
              {displayedPendingMembers.map((member) => (
                <View key={member.id} style={styles.dueItemOuter}>
                  <SwipeableMemberRow
                    hasDue={true}
                    isArchived={Boolean(member.isArchived)}
                    phone={member.phone}
                    cardRadius={21}
                    onPay={() => handleQuickMarkPaid(member)}
                    onWhatsApp={() => handleOpenReminder(member)}
                    onCall={() => openPhoneDialer(member.phone)}
                    onRowOpen={handleRowOpen}
                    onRowClose={handleRowClose}
                  >
                    <ScalePressable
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
                        <Text
                          style={styles.dueAmount}
                          numberOfLines={1}
                          adjustsFontSizeToFit={true}
                          minimumFontScale={0.8}
                          allowFontScaling={false}
                        >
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
                  </SwipeableMemberRow>
                </View>
              ))}
              {pendingMembers.length > displayedPendingMembers.length && (
                <ScalePressable
                  style={styles.viewAllPendingFooter}
                  onPress={() => {
                    if (!safeRouterPush(router, { pathname: '/(tabs)/members', params: { filter: 'pending' } })) return;
                    playTaptic('selection');
                  }}
                  scaleTo={0.98}
                  haptic="none"
                >
                  <Text style={styles.viewAllPendingText}>
                    View all {pendingMembers.length} pending dues
                  </Text>
                  <ChevronRight size={15} color="#0066FF" strokeWidth={2.3} />
                </ScalePressable>
              )}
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
          onRecord={async (id, amt, m, note) => {
            const receipt = await recordCustomPayment(id, amt, m, note);
            if (!receipt) return false;
            setRecordMemberId(undefined);
            setCelebration({
              visible: true,
              amount: receipt.amount,
              memberName: receipt.memberName,
              receiptNumber: receipt.receiptNumber,
            });
            return true;
          }}
        />
      )}

      {isAddOpen && (
        <AddMemberModal
          visible={isAddOpen}
          onClose={() => setIsAddOpen(false)}
          onAdd={async (name, phone, plan, planFee, admFee, initPaid, mode, joiningDate, photoUri, discount, paidUpToToday) => {
            const res = await addMember(name, phone, plan, planFee, admFee, initPaid, mode, joiningDate, photoUri, discount, 0, paidUpToToday);
            if (!res) return false;
            const { member, receipt } = res;
            setCelebration({
              visible: true,
              amount: receipt?.amount,
              memberName: member.fullName,
              receiptNumber: receipt?.receiptNumber,
              title: initPaid > 0 ? 'Member Enrolled & Paid' : 'Member Enrolled!',
              subtitle: initPaid > 0 ? undefined : 'Welcome to the Royal Family 🎉',
            });
            return true;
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
    backgroundColor: '#EEF3FB',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 118,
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
    minWidth: 0,
  },
  gymBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: 26,
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.6,
    color: '#0F172A',
  },
  todayDateText: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
    color: '#64748B',
    letterSpacing: 0.8,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },

  /* Unified Status Strip */
  glanceStripBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 16,
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.78)',
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.85)' : 'rgba(255, 255, 255, 0.96)',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: {
        elevation: 1,
      },
      web: {
        backdropFilter: 'blur(14px) saturate(160%)',
      },
    }),
  },
  glanceSegment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 2,
  },
  glanceDivider: {
    width: StyleSheet.hairlineWidth,
    height: 16,
    backgroundColor: 'rgba(148, 163, 184, 0.35)',
  },
  glancePillText: {
    fontSize: 12,
    fontFamily: Fonts.medium,
    color: '#64748B',
  },
  glancePillValue: {
    fontFamily: Fonts.bold,
    color: '#0F172A',
    fontVariant: ['tabular-nums'],
  },

  /* =====================================
     MAIN OVERVIEW CARD CONTAINER
     ===================================== */
  overviewCard: {
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.78)',
    borderRadius: 28,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.85)' : 'rgba(255, 255, 255, 0.98)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.07,
    shadowRadius: 24,
    elevation: 2,
    position: 'relative',
    overflow: 'hidden',
    ...Platform.select({
      web: {
        backdropFilter: 'blur(22px) saturate(175%)',
        boxShadow: '0 10px 28px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
      },
    }),
  },
  overviewTopRim: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 2,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
    zIndex: 2,
  },
  monthLabel: {
    fontSize: 12,
    fontFamily: Fonts.bold,
    letterSpacing: 1.1,
    color: '#475569',
    textTransform: 'uppercase',
  },
  settlementGaugePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  settlementGaugeLabel: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: '#475569',
  },

  /* Dual Crystal Cards Row */
  dualCardsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
    zIndex: 2,
  },
  greenCardWrapper: {
    flex: 1,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.22)',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#059669',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: {
        elevation: 0,
      },
    }),
  },
  greenCardGradient: {
    padding: 14,
    minHeight: 122,
    justifyContent: 'space-between',
    position: 'relative',
  },
  pinkCardWrapper: {
    flex: 1,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.20)',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#E11D48',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: {
        elevation: 0,
      },
    }),
  },
  pinkCardGradient: {
    padding: 14,
    minHeight: 122,
    justifyContent: 'space-between',
    position: 'relative',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 4,
    zIndex: 2,
  },
  cardTagRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dotGreen: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
    flexShrink: 0,
  },
  dotRosePulse: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#F43F5E',
    flexShrink: 0,
  },
  collectedTagText: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
    color: '#065F46',
    letterSpacing: 0.25,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  pendingTagText: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
    color: '#9F1239',
    letterSpacing: 0.25,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  cardNumberBox: {
    marginVertical: 4,
    zIndex: 2,
  },
  collectedAmountText: {
    fontSize: 23,
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.6,
    color: '#0F172A',
    lineHeight: 28,
    includeFontPadding: false,
  },
  pendingAmountText: {
    fontSize: 23,
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.6,
    color: '#E11D48',
    lineHeight: 28,
    includeFontPadding: false,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
    zIndex: 2,
  },
  trendIconBox: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  trendText: {
    flex: 1,
    minWidth: 0,
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    color: '#15803D',
  },
  pendingMembersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
    zIndex: 2,
  },
  pendingDotSmall: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#E11D48',
    flexShrink: 0,
  },
  pendingMembersText: {
    flex: 1,
    minWidth: 0,
    fontSize: 11.5,
    fontFamily: Fonts.semiBold,
    color: '#BE123C',
  },

  /* Settlement Progress Section */
  progressSection: {
    zIndex: 2,
  },
  progressLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressTitle: {
    fontSize: 12,
    fontFamily: Fonts.medium,
    color: '#64748B',
  },
  progressPercentText: {
    fontSize: 12,
    fontFamily: Fonts.bold,
    fontVariant: ['tabular-nums'],
    color: '#0F172A',
  },
  progressBarTrack: {
    width: '100%',
    height: 5,
    backgroundColor: 'rgba(226, 232, 240, 0.85)',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },

  /* Quick Actions */
  quickActionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 22,
  },
  recordActionBtn: {
    ...GlassPrimaryButton,
    flex: 1,
    minWidth: 0,
    height: 52,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 18,
  },
  recordActionText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: Fonts.bold,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  addActionBtn: {
    ...GlassPillButton,
    flex: 1,
    minWidth: 0,
    height: 52,
    paddingHorizontal: 10,
    borderColor: 'rgba(15, 23, 42, 0.10)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 18,
  },
  addActionText: {
    color: '#0F172A',
    fontSize: 15,
    fontFamily: Fonts.bold,
    letterSpacing: -0.2,
    flexShrink: 1,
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
    fontFamily: Fonts.regular,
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
    fontFamily: Fonts.semiBold,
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
    fontFamily: Fonts.bold,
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
    fontFamily: Fonts.bold,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    fontSize: 12.5,
    fontFamily: Fonts.semiBold,
    color: '#0066FF',
  },
  allClearedCard: {
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.78)',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.85)' : 'rgba(255, 255, 255, 0.96)',
  },
  allClearedTitle: {
    fontSize: 15,
    fontFamily: Fonts.semiBold,
    color: '#0F172A',
    marginBottom: 3,
  },
  allClearedSubtitle: {
    fontSize: 12.5,
    fontFamily: Fonts.regular,
    color: '#64748B',
    textAlign: 'center',
  },
  duesList: {
    gap: 9,
  },
  dueItemOuter: {
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.78)',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.85)' : 'rgba(255, 255, 255, 0.96)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 14,
    elevation: 1,
    overflow: 'hidden',
    ...Platform.select({
      web: {
        backdropFilter: 'blur(16px) saturate(160%)',
      },
    }),
  },
  dueItemCard: {
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dueItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E5F0FF',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.96)',
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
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
    fontFamily: Fonts.bold,
    color: '#0066FF',
    includeFontPadding: false,
  },
  dueItemDetails: {
    flex: 1,
    minWidth: 0,
  },
  dueItemName: {
    fontSize: 16.5,
    fontFamily: Fonts.bold,
    color: '#0F172A',
    marginBottom: 3,
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  dueMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
  },
  dueMetaText: {
    flexShrink: 1,
    fontSize: 13,
    fontFamily: Fonts.medium,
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
    fontFamily: Fonts.bold,
    fontVariant: ['tabular-nums'],
    color: '#0F172A',
    includeFontPadding: false,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  whatsappRoundBtn: {
    ...GlassEmeraldButton,
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  markPaidRoundBtn: {
    ...GlassPrimaryButton,
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewAllPendingFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 13,
    borderRadius: 18,
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.78)',
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.85)' : 'rgba(255, 255, 255, 0.96)',
  },
  viewAllPendingText: {
    fontSize: 13.5,
    fontFamily: Fonts.semiBold,
    color: '#0066FF',
  },
});