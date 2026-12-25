import React, { useState, useMemo, useCallback, useRef, useEffect, useDeferredValue, memo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Platform,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { FlashList, FlashListRef } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useFocusEffect, useNavigation, router } from 'expo-router';
import { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import {
  Search,
  Plus,
  ChevronRight,
  CircleDot,
  Clock,
  X,
  ArrowUpDown,
  ArrowUp,
  IndianRupee,
  Calendar,
  Users,
  Sparkles,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { SwipeableMemberRow } from '../../components/animated/SwipeableMemberRow';
import { SlidingSegmentedControl, TabItem } from '../../components/animated/SlidingSegmentedControl';
import { RoyalActionSheet } from '../../components/RoyalActionSheet';
import { AddMemberModal } from '../../components/AddMemberModal';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { WhatsAppReminderModal } from '../../components/WhatsAppReminderModal';
import { ReceiptSlipModal } from '../../components/ReceiptSlipModal';
import { SuccessCelebrationModal } from '../../components/SuccessCelebrationModal';
import { MemberAvatar } from '../../components/MemberAvatar';
import { GlassScreenBackdrop } from '../../components/GlassScreenBackdrop';
import { RoyalCrestLogo } from '../../components/GlassIconBadge';
import { GlassPrimaryButton, GlassPillButton } from '../../constants/glass';
import { Fonts } from '../../constants/typography';
import { cleanPhoneNumber, formatRupees, getStandardIndian10Digit } from '../../utils/format';
import { getDaysUntilNextDue, isMemberDueSoon } from '../../utils/billing';
import { resolveEffectiveMemberFilter } from '../../utils/stats';
import { parseFlexibleDate } from '../../utils/migrations';
import { openPhoneDialer } from '../../utils/whatsapp';
import { safeRouterPush } from '../../utils/navigationGuard';
import { playTaptic } from '../../utils/haptics';
import { Member, PaymentReceipt, CelebrationEventState } from '../../types';

type MemberSortMode = 'DEFAULT' | 'HIGHEST_DUE' | 'NAME_AZ' | 'NEWEST';

const NAME_COLLATOR = new Intl.Collator(undefined, { sensitivity: 'base' });

function getMemberJoinTimestamp(m: Member): number {
  const raw = m.billingStartDate || m.joinedDate || '';
  if (!raw) return 0;
  const parsed = parseFlexibleDate(raw);
  return isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

interface MemberListRowProps {
  member: Member;
  isFirst: boolean;
  isLast: boolean;
  isDueSoon: boolean;
  daysUntil: number | null;
  onOpenDetail: (member: Member) => void;
  onPay: (member: Member) => void;
  onWhatsApp: (member: Member) => void;
  onCall: (phone: string) => void;
  onRowOpen: (methods: SwipeableMethods | null) => void;
  onRowClose: (methods: SwipeableMethods | null) => void;
}

const MemberListRow = memo<MemberListRowProps>(({
  member,
  isFirst,
  isLast,
  isDueSoon,
  daysUntil,
  onOpenDetail,
  onPay,
  onWhatsApp,
  onCall,
  onRowOpen,
  onRowClose,
}) => {
  const hasDue = member.dueAmount > 0;
  const isPaused = Boolean(
    member.isAbsent && member.dueStatusText === 'Absent (Fee Paused by Policy)'
  );
  const handlePress = useCallback(() => onOpenDetail(member), [onOpenDetail, member]);
  const handlePay = useCallback(() => onPay(member), [onPay, member]);
  const handleWa = useCallback(() => onWhatsApp(member), [onWhatsApp, member]);
  const handleCallPress = useCallback(() => onCall(member.phone), [onCall, member.phone]);

  return (
    <View
      style={[
        styles.memberRowWrapper,
        isFirst && styles.memberRowFirst,
        isLast && styles.memberRowLast,
      ]}
    >
      <SwipeableMemberRow
        hasDue={hasDue}
        isArchived={Boolean(member.isArchived)}
        phone={member.phone}
        onPay={handlePay}
        onWhatsApp={handleWa}
        onCall={handleCallPress}
        onRowOpen={onRowOpen}
        onRowClose={onRowClose}
      >
        <ScalePressable
          style={styles.memberRow}
          onPress={handlePress}
          scaleTo={0.98}
          haptic="none"
        >
          {/* Avatar with Photo or Initials */}
          <View style={styles.avatar}>
            <MemberAvatar
              photoUri={member.photoUri}
              initials={member.initials}
              imageStyle={styles.avatarImage}
              textStyle={styles.avatarText}
            />
          </View>

          {/* Full Name & Plan subtitle */}
          <View style={styles.memberInfo}>
            <Text style={styles.memberName} numberOfLines={1} ellipsizeMode="tail">
              {member.fullName}
            </Text>
            <Text
              style={styles.memberPlanSubtext}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {(() => {
                const compactPlan = member.plan
                  .replace(/\s*Months?\s*/i, 'M ')
                  .replace(/\s*Years?\s*/i, 'Y ')
                  .replace(/\s+/g, ' ')
                  .trim();
                return member.phone ? `${member.phone} • ${compactPlan}` : compactPlan;
              })()}
            </Text>
          </View>

          {/* Status Column + Chevron */}
          <View style={styles.memberRight}>
            {member.isArchived ? (
              <View style={[styles.paidBadge, { backgroundColor: '#F3F4F6', borderColor: '#E5E7EB' }]}>
                <Text style={[styles.paidBadgeText, { color: '#6B7280' }]} numberOfLines={1} allowFontScaling={false}>
                  Archived
                </Text>
              </View>
            ) : hasDue ? (
              <View style={styles.memberDueColumn}>
                <Text
                  style={styles.dueAmountText}
                  numberOfLines={1}
                  adjustsFontSizeToFit={true}
                  minimumFontScale={0.8}
                  allowFontScaling={false}
                >
                  {formatRupees(member.dueAmount)}
                </Text>
                <Text style={styles.dueStatusBadgeText} numberOfLines={1} allowFontScaling={false}>
                  Pending
                </Text>
              </View>
            ) : isPaused ? (
              <View style={styles.dueSoonBadge}>
                <Clock size={11.5} color="#B45309" strokeWidth={2.4} />
                <Text style={styles.dueSoonBadgeText} numberOfLines={1} allowFontScaling={false}>
                  Paused
                </Text>
              </View>
            ) : isDueSoon ? (
              <View style={styles.dueSoonBadge}>
                <Clock size={11.5} color="#B45309" strokeWidth={2.4} />
                <Text style={styles.dueSoonBadgeText} numberOfLines={1} allowFontScaling={false}>
                  {daysUntil === 0 ? 'Due today' : `Due in ${daysUntil}d`}
                </Text>
              </View>
            ) : (
              <View
                style={
                  member.advanceCredit && member.advanceCredit > 0
                    ? styles.advanceBadge
                    : styles.paidBadge
                }
              >
                <CircleDot
                  size={12}
                  color={
                    member.advanceCredit && member.advanceCredit > 0 ? '#007AFF' : '#16A34A'
                  }
                  strokeWidth={2.4}
                />
                <Text
                  style={
                    member.advanceCredit && member.advanceCredit > 0
                      ? styles.advanceBadgeText
                      : styles.paidBadgeText
                  }
                  numberOfLines={1}
                  allowFontScaling={false}
                >
                  {member.advanceCredit && member.advanceCredit > 0
                    ? `Advance ₹${member.advanceCredit}`
                    : 'Paid'}
                </Text>
              </View>
            )}
            <View style={styles.chevronGlassPill}>
              <ChevronRight size={14} color="#64748B" strokeWidth={2.4} />
            </View>
          </View>
        </ScalePressable>
      </SwipeableMemberRow>
      {!isLast && <View style={styles.rowDivider} />}
    </View>
  );
});
MemberListRow.displayName = 'MemberListRow';

export default function MembersScreen() {
  const {
    members,
    settings,
    recordCustomPayment,
    addMember,
  } = useGym();

  const { filter } = useLocalSearchParams<{ filter?: string }>();
  const navigation = useNavigation();
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [sortBy, setSortBy] = useState<MemberSortMode>('DEFAULT');
  const [isSortSheetOpen, setIsSortSheetOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const showScrollTopRef = useRef(false);
  const flatListRef = useRef<FlashListRef<Member>>(null);
  const openSwipeableRef = useRef<SwipeableMethods | null>(null);
  const [userSelectedFilter, setUserSelectedFilter] = useState<
    'ALL' | 'PENDING' | 'PAID' | 'DUE_SOON' | 'ARCHIVED' | null
  >(null);

  useEffect(() => {
    const unsubscribe = (navigation as any).addListener?.('tabPress', () => {
      if (navigation.isFocused()) {
        flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
        playTaptic('selection');
      }
    });
    return unsubscribe;
  }, [navigation]);

  const filterType =
    userSelectedFilter ??
    (filter === 'pending'
      ? 'PENDING'
      : filter === 'paid'
      ? 'PAID'
      : filter === 'due_soon'
      ? 'DUE_SOON'
      : 'ALL');

  const setFilterType = (type: 'ALL' | 'PENDING' | 'PAID' | 'DUE_SOON' | 'ARCHIVED') => {
    setUserSelectedFilter(type);
  };

  useFocusEffect(
    useCallback(() => {
      if (
        filter === 'pending' ||
        filter === 'paid' ||
        filter === 'all' ||
        filter === 'due_soon'
      ) {
        setUserSelectedFilter(
          filter === 'pending'
            ? 'PENDING'
            : filter === 'paid'
            ? 'PAID'
            : filter === 'due_soon'
            ? 'DUE_SOON'
            : 'ALL'
        );
        router.setParams({ filter: undefined } as any);
      }
      return () => {
        openSwipeableRef.current?.close();
        openSwipeableRef.current = null;
      };
    }, [filter])
  );

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [recordMemberId, setRecordMemberId] = useState<string | undefined>();
  const [reminderMember, setReminderMember] = useState<Member | null>(null);
  const [isReminderOpen, setIsReminderOpen] = useState(false);

  const [activeReceiptSlip, setActiveReceiptSlip] = useState<PaymentReceipt | null>(null);
  const [queuedReceiptSlip, setQueuedReceiptSlip] = useState<PaymentReceipt | null>(null);
  const modalQueueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (modalQueueTimerRef.current) clearTimeout(modalQueueTimerRef.current);
    };
  }, []);
  const [celebration, setCelebration] = useState<CelebrationEventState>({
    visible: false,
    memberName: '',
  });

  const {
    activeMembers,
    archivedMembers,
    pendingCount,
    paidCount,
    dueSoonDaysMap,
  } = useMemo(() => {
    const active: Member[] = [];
    const archived: Member[] = [];
    const dueSoonMap = new Map<string, number>();
    let pending = 0;
    let paid = 0;
    const now = new Date();

    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      if (m.isArchived) {
        archived.push(m);
        continue;
      }
      active.push(m);
      if (m.status === 'PENDING' || m.status === 'PARTIAL') {
        pending++;
      } else if (m.status === 'PAID') {
        paid++;
        if (isMemberDueSoon(m, settings, 3, now)) {
          const days = getDaysUntilNextDue(m, now);
          if (days !== null) {
            dueSoonMap.set(m.id, days);
          }
        }
      }
    }

    return {
      activeMembers: active,
      archivedMembers: archived,
      pendingCount: pending,
      paidCount: paid,
      dueSoonDaysMap: dueSoonMap,
    };
  }, [members, settings]);

  const allCount = activeMembers.length;
  const archivedCount = archivedMembers.length;
  const dueSoonCount = dueSoonDaysMap.size;
  const effectiveFilterType = resolveEffectiveMemberFilter(filterType, archivedCount);

  useEffect(() => {
    if (filterType === 'ARCHIVED' && archivedCount === 0) {
      const id = setTimeout(() => setUserSelectedFilter('ALL'), 0);
      return () => clearTimeout(id);
    }
  }, [filterType, archivedCount]);

  const memberTabs: TabItem[] = useMemo(() => {
    const tabs: TabItem[] = [
      { key: 'ALL', label: 'All', count: allCount },
      { key: 'PENDING', label: 'Pending', count: pendingCount, dotColor: '#E11D48' },
      { key: 'PAID', label: 'Paid', count: paidCount, dotColor: '#10B981' },
    ];
    if (archivedCount > 0) {
      tabs.push({ key: 'ARCHIVED', label: 'Archived', count: archivedCount, dotColor: '#6B7280' });
    }
    return tabs;
  }, [allCount, pendingCount, paidCount, archivedCount]);

  const filteredMembers = useMemo(() => {
    const sourceList = effectiveFilterType === 'ARCHIVED' ? archivedMembers : activeMembers;
    const q = deferredSearchQuery.toLowerCase().trim();
    const filtered = sourceList.filter((m) => {
      if (effectiveFilterType === 'PENDING' && m.status !== 'PENDING' && m.status !== 'PARTIAL') {
        return false;
      }
      if (effectiveFilterType === 'PAID' && m.status !== 'PAID') {
        return false;
      }
      if (effectiveFilterType === 'DUE_SOON' && !dueSoonDaysMap.has(m.id)) {
        return false;
      }
      if (!q) return true;
      const rawDigits = cleanPhoneNumber(q);
      const stdQueryPhone = rawDigits.length >= 6 ? getStandardIndian10Digit(rawDigits) : '';
      const memberStdPhone = m.phone ? getStandardIndian10Digit(m.phone) : '';
      return Boolean(
        (m.fullName && m.fullName.toLowerCase().includes(q)) ||
          (m.phone &&
            (m.phone.includes(q) ||
              (rawDigits && cleanPhoneNumber(m.phone).includes(rawDigits)) ||
              (stdQueryPhone && memberStdPhone.includes(stdQueryPhone)))) ||
          (m.id && m.id.toLowerCase().includes(q))
      );
    });

    if (sortBy === 'HIGHEST_DUE') {
      return [...filtered].sort((a, b) => {
        const diff = (b.dueAmount || 0) - (a.dueAmount || 0);
        if (diff !== 0) return diff;
        return NAME_COLLATOR.compare(a.fullName || '', b.fullName || '');
      });
    }

    if (sortBy === 'NAME_AZ') {
      return [...filtered].sort((a, b) =>
        NAME_COLLATOR.compare(a.fullName || '', b.fullName || '')
      );
    }

    if (sortBy === 'NEWEST') {
      const decorated = filtered.map((m) => ({
        member: m,
        ts: getMemberJoinTimestamp(m),
      }));
      decorated.sort((a, b) => b.ts - a.ts);
      return decorated.map((entry) => entry.member);
    }

    if (effectiveFilterType === 'DUE_SOON') {
      return [...filtered].sort((a, b) => {
        const da = dueSoonDaysMap.get(a.id) ?? 99;
        const db = dueSoonDaysMap.get(b.id) ?? 99;
        return da - db;
      });
    }

    return filtered;
  }, [activeMembers, archivedMembers, deferredSearchQuery, effectiveFilterType, dueSoonDaysMap, sortBy]);

  useEffect(() => {
    openSwipeableRef.current?.close();
    openSwipeableRef.current = null;
  }, [filterType, sortBy, deferredSearchQuery]);

  const handleListScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const shouldShow = e.nativeEvent.contentOffset.y > 320;
    if (shouldShow !== showScrollTopRef.current) {
      showScrollTopRef.current = shouldShow;
      setShowScrollTop(shouldShow);
    }
  }, []);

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

  const handleOpenDetail = useCallback((member: Member) => {
    if (!safeRouterPush(router, { pathname: '/member/[id]', params: { id: member.id } })) return;
    playTaptic('light');
  }, []);

  const handlePayMember = useCallback((member: Member) => {
    setRecordMemberId(member.id);
    setIsRecordOpen(true);
  }, []);

  const handleRemindMember = useCallback((member: Member) => {
    setReminderMember(member);
    setIsReminderOpen(true);
  }, []);

  const handleCallMember = useCallback((phone: string) => {
    openPhoneDialer(phone);
  }, []);

  const renderMemberItem = useCallback(
    ({ item: member, index }: { item: Member; index: number }) => {
      const daysUntil = dueSoonDaysMap.get(member.id) ?? null;
      const isDueSoon = daysUntil !== null;

      return (
        <MemberListRow
          member={member}
          isFirst={index === 0}
          isLast={index === filteredMembers.length - 1}
          isDueSoon={isDueSoon}
          daysUntil={daysUntil}
          onOpenDetail={handleOpenDetail}
          onPay={handlePayMember}
          onWhatsApp={handleRemindMember}
          onCall={handleCallMember}
          onRowOpen={handleRowOpen}
          onRowClose={handleRowClose}
        />
      );
    },
    [
      filteredMembers.length,
      dueSoonDaysMap,
      handleOpenDetail,
      handlePayMember,
      handleRemindMember,
      handleCallMember,
      handleRowOpen,
      handleRowClose,
    ]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <GlassScreenBackdrop />
      <View style={styles.screenWrapper}>
        {/* 1. TOP NAVIGATION ROW: Crest + "Gym" + ROUND BLUE PLUS BUTTON */}
        <View style={styles.topNav}>
          <View style={styles.topBrandLeft}>
            <RoyalCrestLogo mode="dumbbell" size={32} showCrownSeal={false} />
            <Text
              style={styles.brandText}
              numberOfLines={1}
              adjustsFontSizeToFit={true}
              minimumFontScale={0.78}
            >
              {settings.gymName || 'Gym'}
            </Text>
          </View>
          <ScalePressable
            style={styles.addRoundBtn}
            onPress={() => {
              playTaptic('light');
              setIsAddOpen(true);
            }}
            haptic="light"
          >
            <Plus size={24} color="#FFFFFF" strokeWidth={2.8} />
          </ScalePressable>
        </View>

        {/* 2. TITLE ROW: "Members" + Due Soon Smart Pill + "{allCount} Total" */}
        <View style={styles.titleSection}>
          <Text style={styles.largeTitle}>Members</Text>
          <View style={styles.titleRightGroup}>
            <ScalePressable
              style={[
                styles.dueSoonHeaderPill,
                filterType === 'DUE_SOON' && styles.dueSoonHeaderPillActive,
              ]}
              onPress={() => {
                playTaptic('selection');
                setFilterType(filterType === 'DUE_SOON' ? 'ALL' : 'DUE_SOON');
              }}
              scaleTo={0.96}
              haptic="none"
            >
              <Clock
                size={12}
                color={filterType === 'DUE_SOON' ? '#FFFFFF' : '#D97706'}
                strokeWidth={2.4}
              />
              <Text
                style={[
                  styles.dueSoonHeaderPillText,
                  filterType === 'DUE_SOON' && styles.dueSoonHeaderPillTextActive,
                ]}
                numberOfLines={1}
                allowFontScaling={false}
              >
                Due 3d • {dueSoonCount}
              </Text>
            </ScalePressable>
            <Text style={styles.totalBadge}>{allCount} Total</Text>
          </View>
        </View>

        {/* 3. SEARCH BAR + SORT BUTTON ROW */}
        <View style={styles.searchRow}>
          <View style={styles.searchBar}>
            <Search size={18} color="#8E8E93" strokeWidth={2.2} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search by name, phone, or ID"
              placeholderTextColor="#8E8E93"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCorrect={false}
            />
            {searchQuery ? (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={16} color="#8E8E93" />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScalePressable
            style={[styles.sortBtn, sortBy !== 'DEFAULT' && styles.sortBtnActive]}
            onPress={() => {
              playTaptic('selection');
              setIsSortSheetOpen(true);
            }}
            scaleTo={0.95}
            haptic="none"
            accessibilityLabel="Sort members"
          >
            <ArrowUpDown
              size={18}
              color={sortBy !== 'DEFAULT' ? '#0066FF' : '#475569'}
              strokeWidth={2.2}
            />
            {sortBy !== 'DEFAULT' && <View style={styles.sortActiveDot} />}
          </ScalePressable>
        </View>

        {/* 4. ANIMATED FILTER TABS */}
        <SlidingSegmentedControl
          tabs={memberTabs}
          activeKey={effectiveFilterType}
          onChange={(key) => setFilterType(key as 'ALL' | 'PENDING' | 'PAID' | 'DUE_SOON' | 'ARCHIVED')}
          style={{ marginBottom: 14 }}
        />

        {/* 5. VIRTUALIZED FLASHLIST MEMBERS */}
        <View style={{ flex: 1 }}>
          <FlashList
            ref={flatListRef}
            data={filteredMembers}
            keyExtractor={(item) => item.id}
            renderItem={renderMemberItem}
            drawDistance={450}
            onScroll={handleListScroll}
            scrollEventThrottle={32}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.listScrollContent}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyTitle}>No members found</Text>
                <Text style={styles.emptySubtitle}>
                  Try a different search or filter.
                </Text>
                {allCount === 0 && (
                  <ScalePressable style={styles.emptyAddButton} onPress={() => setIsAddOpen(true)} haptic="light">
                    <Plus size={17} color="#FFFFFF" />
                    <Text style={styles.emptyAddButtonText}>Add First Member</Text>
                  </ScalePressable>
                )}
              </View>
            }
          />
          {showScrollTop && (
            <ScalePressable
              style={styles.scrollTopPill}
              onPress={() => {
                playTaptic('selection');
                flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
              }}
              scaleTo={0.94}
              haptic="none"
              accessibilityLabel="Scroll to top"
            >
              <ArrowUp size={15} color="#0066FF" strokeWidth={2.5} />
              <Text style={styles.scrollTopText} allowFontScaling={false}>
                Top
              </Text>
            </ScalePressable>
          )}
        </View>
      </View>

      {/* Modals: Lazy-mounted only when open */}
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
            if (modalQueueTimerRef.current) clearTimeout(modalQueueTimerRef.current);
            modalQueueTimerRef.current = setTimeout(() => {
              setActiveReceiptSlip(receipt);
            }, 280);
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
            if (receipt && initPaid > 0) {
              setQueuedReceiptSlip(receipt);
            }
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
          monthlyFee={settings.monthlyFee}
        />
      )}

      {Boolean(activeReceiptSlip) && (
        <ReceiptSlipModal
          receipt={activeReceiptSlip}
          visible={Boolean(activeReceiptSlip)}
          onClose={() => setActiveReceiptSlip(null)}
        />
      )}

      {/* Celebratory Confetti & Badge */}
      {celebration.visible && (
        <SuccessCelebrationModal
          visible={celebration.visible}
          amount={celebration.amount}
          memberName={celebration.memberName}
          receiptNumber={celebration.receiptNumber}
          title={celebration.title}
          subtitle={celebration.subtitle}
          onClose={() => {
            setCelebration((prev) => ({ ...prev, visible: false }));
            if (queuedReceiptSlip) {
              const nextReceipt = queuedReceiptSlip;
              setQueuedReceiptSlip(null);
              if (modalQueueTimerRef.current) clearTimeout(modalQueueTimerRef.current);
              modalQueueTimerRef.current = setTimeout(() => {
                setActiveReceiptSlip(nextReceipt);
              }, 280);
            }
          }}
        />
      )}
      {/* Sort Members Action Sheet */}
      {isSortSheetOpen && (
        <RoyalActionSheet
          visible={isSortSheetOpen}
          title="Sort Members"
          subtitle="Choose how your member list is ordered"
          onCancel={() => setIsSortSheetOpen(false)}
          options={[
            {
              id: 'sort_default',
              title: 'Default Order',
              subtitle: sortBy === 'DEFAULT' ? 'Currently active' : 'Original gym roster order',
              icon: <Users size={18} color="#475569" strokeWidth={2.2} />,
              iconBgColor: '#F1F5F9',
              onPress: () => {
                setSortBy('DEFAULT');
                setIsSortSheetOpen(false);
              },
            },
            {
              id: 'sort_due',
              title: 'Highest Due First',
              subtitle: sortBy === 'HIGHEST_DUE' ? 'Currently active' : 'Prioritize largest pending balances',
              icon: <IndianRupee size={18} color="#DC2626" strokeWidth={2.2} />,
              iconBgColor: '#FEE2E2',
              onPress: () => {
                setSortBy('HIGHEST_DUE');
                setIsSortSheetOpen(false);
              },
            },
            {
              id: 'sort_az',
              title: 'Name (A – Z)',
              subtitle: sortBy === 'NAME_AZ' ? 'Currently active' : 'Alphabetical by member name',
              icon: <Sparkles size={18} color="#0066FF" strokeWidth={2.2} />,
              iconBgColor: '#EFF6FF',
              onPress: () => {
                setSortBy('NAME_AZ');
                setIsSortSheetOpen(false);
              },
            },
            {
              id: 'sort_newest',
              title: 'Newest Joined',
              subtitle: sortBy === 'NEWEST' ? 'Currently active' : 'Most recent joining dates first',
              icon: <Calendar size={18} color="#059669" strokeWidth={2.2} />,
              iconBgColor: '#ECFDF5',
              onPress: () => {
                setSortBy('NEWEST');
                setIsSortSheetOpen(false);
              },
            },
          ]}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#EEF3FB',
  },
  screenWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
  },

  /* Top Navigation Bar */
  topNav: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 6,
  },
  topBrandLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 12,
  },
  brandText: {
    flex: 1,
    minWidth: 0,
    fontSize: 22,
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.4,
    color: '#0F172A',
  },
  addRoundBtn: {
    ...GlassPrimaryButton,
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },

  /* Header Title & Count */
  titleSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 8,
    marginBottom: 14,
  },
  largeTitle: {
    fontSize: 36,
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.8,
    color: '#0F172A',
    flexShrink: 1,
  },
  titleRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  dueSoonHeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  dueSoonHeaderPillActive: {
    backgroundColor: '#D97706',
    borderColor: '#D97706',
  },
  dueSoonHeaderPillText: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: '#B45309',
    includeFontPadding: false,
  },
  dueSoonHeaderPillTextActive: {
    color: '#FFFFFF',
  },
  totalBadge: {
    fontSize: 15,
    fontFamily: Fonts.semiBold,
    color: '#64748B',
  },

  /* Search Bar + Sort Row */
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  searchBar: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.72)',
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 48,
    gap: 10,
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.85)' : 'rgba(255, 255, 255, 0.96)',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
      },
      android: {
        elevation: 0,
      },
      web: {
        backdropFilter: 'blur(16px) saturate(160%)',
      },
    }),
  },
  sortBtn: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.78)',
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.85)' : 'rgba(255, 255, 255, 0.96)',
    position: 'relative',
    flexShrink: 0,
  },
  sortBtnActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  sortActiveDot: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#0066FF',
  },
  scrollTopPill: {
    position: 'absolute',
    bottom: 108,
    right: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 22,
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(203, 213, 225, 0.9)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 3,
  },
  scrollTopText: {
    fontSize: 12.5,
    fontFamily: Fonts.semiBold,
    color: '#0066FF',
    includeFontPadding: false,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    fontFamily: Fonts.medium,
    color: '#0F172A',
    paddingVertical: 0,
  },

  /* Filter Tabs */
  filterTabsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  filterTab: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  filterTabInactive: {
    backgroundColor: '#E5E5EA',
  },
  filterTabAllActive: {
    backgroundColor: '#007AFF',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 5,
    elevation: 2,
  },
  filterTabPending: {
    backgroundColor: '#FDE8E8',
  },
  filterTabPendingActive: {
    borderWidth: 1.5,
    borderColor: '#DC2626',
  },
  filterTabPaid: {
    backgroundColor: '#DEF7EC',
  },
  filterTabPaidActive: {
    borderWidth: 1.5,
    borderColor: '#16A34A',
  },
  filterTabText: {
    fontSize: 14,
    fontFamily: Fonts.medium,
  },
  filterTabTextActiveWhite: {
    color: '#FFFFFF',
    fontFamily: Fonts.semiBold,
  },
  filterTabTextMuted: {
    color: '#636366',
  },
  filterTabTextBold: {
    fontFamily: Fonts.bold,
  },
  filterCountNumber: {
    fontSize: 13.5,
    fontFamily: Fonts.medium,
  },
  pendingColorText: {
    color: '#DC2626',
  },
  paidColorText: {
    color: '#16A34A',
  },
  pendingDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#DC2626',
  },
  paidDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#16A34A',
  },

  /* Members Grouped List Card */
  listScrollContent: {
    paddingBottom: 124,
  },
  memberRowWrapper: {
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.78)',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.85)' : 'rgba(255, 255, 255, 0.95)',
  },
  memberRowFirst: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  memberRowLast: {
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    borderBottomWidth: 1,
    overflow: 'hidden',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E5EA',
    marginLeft: 82,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#E5F0FF',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.96)',
    ...Platform.select({
      ios: {
        shadowColor: '#0066FF',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.12,
        shadowRadius: 6,
      },
      android: {
        elevation: 0,
      },
    }),
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
    overflow: 'hidden',
  },
  avatarImage: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  avatarText: {
    fontSize: 16,
    fontFamily: Fonts.bold,
    color: '#0066FF',
  },
  memberInfo: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
    justifyContent: 'center',
  },
  memberName: {
    fontSize: 16.5,
    fontFamily: Fonts.bold,
    letterSpacing: -0.3,
    color: '#0F172A',
    includeFontPadding: false,
  },
  memberPlanSubtext: {
    fontSize: 12.5,
    fontFamily: Fonts.medium,
    color: '#64748B',
    marginTop: 2,
    includeFontPadding: false,
  },
  memberRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
    maxWidth: '48%',
  },
  chevronGlassPill: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberDueColumn: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  dueAmountText: {
    fontSize: 15.5,
    fontFamily: Fonts.bold,
    fontVariant: ['tabular-nums'],
    color: '#DC2626',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  dueStatusBadgeText: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
    color: '#DC2626',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 1,
    includeFontPadding: false,
  },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FDE8E8',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  pendingBadgeText: {
    fontSize: 13,
    fontFamily: Fonts.semiBold,
    color: '#DC2626',
    includeFontPadding: false,
  },
  paidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DEF7EC',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 12,
  },
  paidBadgeText: {
    fontSize: 12.5,
    fontFamily: Fonts.semiBold,
    color: '#16A34A',
    includeFontPadding: false,
  },
  dueSoonBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  dueSoonBadgeText: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: '#B45309',
    includeFontPadding: false,
  },
  advanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  advanceBadgeText: {
    fontSize: 12.5,
    fontFamily: Fonts.semiBold,
    color: '#007AFF',
    includeFontPadding: false,
  },

  /* Empty state */
  emptyContainer: {
    ...GlassPillButton,
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
  },
  emptyAddButton: {
    ...GlassPrimaryButton,
    marginTop: 16,
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  emptyAddButtonText: { color: '#FFFFFF', fontSize: 15, fontFamily: Fonts.bold },
  emptyTitle: {
    fontSize: 16,
    fontFamily: Fonts.semiBold,
    color: '#1C1C1E',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    fontFamily: Fonts.regular,
    color: '#8E8E93',
    textAlign: 'center',
  },
});