import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  Pressable,
  Image,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useFocusEffect, router } from 'expo-router';
import {
  Search,
  Plus,
  ChevronRight,
  CircleDot,
  X,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { MemberDetailModal } from '../../components/MemberDetailModal';
import { AddMemberModal } from '../../components/AddMemberModal';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { WhatsAppReminderModal } from '../../components/WhatsAppReminderModal';
import { ReceiptSlipModal } from '../../components/ReceiptSlipModal';
import { SuccessCelebrationModal } from '../../components/SuccessCelebrationModal';
import { formatRupees } from '../../utils/format';
import { playTaptic } from '../../utils/haptics';
import { Member, PaymentReceipt, CelebrationEventState } from '../../types';

export default function MembersScreen() {
  const {
    members,
    settings,
    recordCustomPayment,
    addMember,
    deleteMember,
    waiveMemberFee,
    toggleMemberAbsent,
  } = useGym();

  const { filter } = useLocalSearchParams<{ filter?: string }>();
  const [searchQuery, setSearchQuery] = useState('');
  const [userSelectedFilter, setUserSelectedFilter] = useState<'ALL' | 'PENDING' | 'PAID' | 'ARCHIVED' | null>(null);

  const filterType =
    userSelectedFilter ??
    (filter === 'pending' ? 'PENDING' : filter === 'paid' ? 'PAID' : 'ALL');

  const setFilterType = (type: 'ALL' | 'PENDING' | 'PAID' | 'ARCHIVED') => {
    setUserSelectedFilter(type);
  };

  useFocusEffect(
    useCallback(() => {
      if (filter === 'pending') setUserSelectedFilter('PENDING');
      if (filter === 'paid') setUserSelectedFilter('PAID');
    }, [filter])
  );

  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [recordMemberId, setRecordMemberId] = useState<string | undefined>();
  const [reminderMember, setReminderMember] = useState<Member | null>(null);
  const [isReminderOpen, setIsReminderOpen] = useState(false);

  const [activeReceiptSlip, setActiveReceiptSlip] = useState<PaymentReceipt | null>(null);
  const [celebration, setCelebration] = useState<CelebrationEventState>({
    visible: false,
    memberName: '',
  });

  const activeMembers = useMemo(() => members.filter((m) => !m.isArchived), [members]);
  const archivedMembers = useMemo(() => members.filter((m) => m.isArchived), [members]);
  const allCount = activeMembers.length;
  const archivedCount = archivedMembers.length;
  const pendingCount = useMemo(
    () => activeMembers.filter((m) => m.status === 'PENDING' || m.status === 'PARTIAL').length,
    [activeMembers]
  );
  const paidCount = useMemo(
    () => activeMembers.filter((m) => m.status === 'PAID').length,
    [activeMembers]
  );

  const filteredMembers = useMemo(() => {
    const sourceList = filterType === 'ARCHIVED' ? archivedMembers : activeMembers;
    return sourceList.filter((m) => {
      // 1. Search Query
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        (m.fullName && m.fullName.toLowerCase().includes(q)) ||
        (m.phone && m.phone.includes(q)) ||
        (m.id && m.id.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      // 2. Filter Type (uses computed status to honor absentMonthPolicy, advanceCredit, and due policies)
      if (filterType === 'PENDING') return m.status === 'PENDING' || m.status === 'PARTIAL';
      if (filterType === 'PAID') return m.status === 'PAID';
      if (filterType === 'ARCHIVED') return true;

      return true;
    });
  }, [activeMembers, archivedMembers, searchQuery, filterType]);

  const handleOpenDetail = useCallback((member: Member) => {
    playTaptic('light');
    router.push({ pathname: '/member/[id]', params: { id: member.id } } as any);
  }, []);

  const renderMemberItem = useCallback(
    ({ item: member, index }: { item: Member; index: number }) => {
      const isFirst = index === 0;
      const isLast = index === filteredMembers.length - 1;
      const hasDue = member.dueAmount > 0;

      return (
        <View
          style={[
            styles.memberRowWrapper,
            isFirst && styles.memberRowFirst,
            isLast && styles.memberRowLast,
          ]}
        >
          <Pressable
            style={styles.memberRow}
            onPress={() => handleOpenDetail(member)}
            android_ripple={{ color: 'rgba(0,0,0,0.04)' }}
          >
            {/* Avatar with Photo or Initials */}
            <View style={styles.avatar}>
              {member.photoUri ? (
                <Image source={{ uri: member.photoUri }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarText} allowFontScaling={false}>{member.initials}</Text>
              )}
            </View>

            {/* Full Name & Plan subtitle */}
            <View style={styles.memberInfo}>
              <Text style={styles.memberName} numberOfLines={1} ellipsizeMode="tail">
                {member.fullName}
              </Text>
              <Text style={styles.memberPlanSubtext} numberOfLines={1} ellipsizeMode="tail">
                {member.phone ? `${member.phone} • ${member.plan}` : member.plan}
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
                  <Text style={styles.dueAmountText} numberOfLines={1} allowFontScaling={false}>
                    {formatRupees(member.dueAmount)}
                  </Text>
                  <Text style={styles.dueStatusBadgeText} numberOfLines={1} allowFontScaling={false}>
                    Pending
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
              <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.4} />
            </View>
          </Pressable>
          {!isLast && <View style={styles.rowDivider} />}
        </View>
      );
    },
    [filteredMembers.length, handleOpenDetail]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.screenWrapper}>
        {/* 1. TOP NAVIGATION ROW: "Gym" + ROUND BLUE PLUS BUTTON */}
        <View style={styles.topNav}>
          <Text style={styles.brandText} numberOfLines={1}>{settings.gymName || 'Gym'}</Text>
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

        {/* 2. TITLE ROW: "Members" + "{allCount} Total" */}
        <View style={styles.titleSection}>
          <Text style={styles.largeTitle}>Members</Text>
          <Text style={styles.totalBadge}>{allCount} Total</Text>
        </View>

        {/* 3. SEARCH BAR PILL */}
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

        {/* 4. FILTER TABS */}
        <View style={styles.filterTabsRow}>
          <TouchableOpacity
            style={[
              styles.filterTab,
              filterType === 'ALL' ? styles.filterTabAllActive : styles.filterTabInactive,
            ]}
            onPress={() => {
              playTaptic('selection');
              setFilterType('ALL');
            }}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.filterTabText,
                filterType === 'ALL' ? styles.filterTabTextActiveWhite : styles.filterTabTextMuted,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit={true}
              minimumFontScale={0.85}
              allowFontScaling={false}
            >
              All <Text style={styles.filterCountNumber} allowFontScaling={false}>{allCount}</Text>
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.filterTab,
              styles.filterTabPending,
              filterType === 'PENDING' && styles.filterTabPendingActive,
            ]}
            onPress={() => {
              playTaptic('selection');
              setFilterType('PENDING');
            }}
            activeOpacity={0.8}
          >
            <View style={styles.pendingDot} />
            <Text
              style={[
                styles.filterTabText,
                styles.pendingColorText,
                filterType === 'PENDING' && styles.filterTabTextBold,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit={true}
              minimumFontScale={0.85}
              allowFontScaling={false}
            >
              Pending <Text style={styles.filterCountNumber} allowFontScaling={false}>{pendingCount}</Text>
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.filterTab,
              styles.filterTabPaid,
              filterType === 'PAID' && styles.filterTabPaidActive,
            ]}
            onPress={() => {
              playTaptic('selection');
              setFilterType('PAID');
            }}
            activeOpacity={0.8}
          >
            <View style={styles.paidDot} />
            <Text
              style={[
                styles.filterTabText,
                styles.paidColorText,
                filterType === 'PAID' && styles.filterTabTextBold,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit={true}
              minimumFontScale={0.85}
              allowFontScaling={false}
            >
              Paid <Text style={styles.filterCountNumber} allowFontScaling={false}>{paidCount}</Text>
            </Text>
          </TouchableOpacity>

          {archivedCount > 0 && (
            <TouchableOpacity
              style={[
                styles.filterTab,
                {
                  backgroundColor: filterType === 'ARCHIVED' ? '#F3F4F6' : '#FAFAFA',
                  borderColor: filterType === 'ARCHIVED' ? '#6B7280' : '#E5E7EB',
                },
              ]}
              onPress={() => {
                playTaptic('selection');
                setFilterType('ARCHIVED');
              }}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.filterTabText,
                  { color: filterType === 'ARCHIVED' ? '#111827' : '#6B7280' },
                  filterType === 'ARCHIVED' && styles.filterTabTextBold,
                ]}
                numberOfLines={1}
                allowFontScaling={false}
              >
                Archived <Text style={styles.filterCountNumber} allowFontScaling={false}>{archivedCount}</Text>
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 5. VIRTUALIZED MEMBERS LIST */}
        <FlatList
          data={filteredMembers}
          keyExtractor={(item) => item.id}
          renderItem={renderMemberItem}
          removeClippedSubviews={Platform.OS === 'android'}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={15}
          maxToRenderPerBatch={15}
          windowSize={5}
          contentContainerStyle={styles.listScrollContent}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>No members found</Text>
              <Text style={styles.emptySubtitle}>
                Try adjusting your search query or filter selection.
              </Text>
              {allCount === 0 && (
                <TouchableOpacity style={styles.emptyAddButton} onPress={() => setIsAddOpen(true)}>
                  <Plus size={17} color="#FFFFFF" />
                  <Text style={styles.emptyAddButtonText}>Add First Member</Text>
                </TouchableOpacity>
              )}
            </View>
          }
        />
      </View>

      {/* Modals: Lazy-mounted only when open */}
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
              setActiveReceiptSlip(receipt);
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
            if (receipt && initPaid > 0) {
              setActiveReceiptSlip(receipt);
            }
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
          onClose={() => setCelebration((prev) => ({ ...prev, visible: false }))}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F2F2F7',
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
  brandText: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: '#007AFF',
  },
  addRoundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
    elevation: 3,
  },

  /* Header Title & Count */
  titleSection: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 14,
  },
  largeTitle: {
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -0.7,
    color: '#1C1C1E',
  },
  totalBadge: {
    fontSize: 17,
    fontWeight: '600',
    color: '#636366',
  },

  /* Search Bar */
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E5E5EA',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
    gap: 10,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 17,
    color: '#1C1C1E',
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
    fontWeight: '500',
  },
  filterTabTextActiveWhite: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  filterTabTextMuted: {
    color: '#636366',
  },
  filterTabTextBold: {
    fontWeight: '700',
  },
  filterCountNumber: {
    fontSize: 13.5,
    fontWeight: '500',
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
    paddingBottom: 110,
  },
  memberRowWrapper: {
    backgroundColor: '#FFFFFF',
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.05)',
  },
  memberRowFirst: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  memberRowLast: {
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
    backgroundColor: '#D6E9FF',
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
    fontWeight: '700',
    color: '#0066FF',
  },
  memberInfo: {
    flex: 1,
    paddingRight: 8,
    justifyContent: 'center',
  },
  memberName: {
    fontSize: 16.5,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#1C1C1E',
    includeFontPadding: false,
  },
  memberPlanSubtext: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#8E8E93',
    marginTop: 2,
    includeFontPadding: false,
  },
  memberRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  memberDueColumn: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  dueAmountText: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#DC2626',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  dueStatusBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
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
    fontWeight: '600',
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
    fontWeight: '600',
    color: '#16A34A',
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
    fontWeight: '600',
    color: '#007AFF',
    includeFontPadding: false,
  },

  /* Empty state */
  emptyContainer: {
    padding: 32,
    alignItems: 'center',
  },
  emptyAddButton: {
    marginTop: 16,
    backgroundColor: '#007AFF',
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  emptyAddButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1C1C1E',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#8E8E93',
    textAlign: 'center',
  },
});