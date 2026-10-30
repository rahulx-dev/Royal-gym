import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import {
  Search,
  Plus,
  ChevronRight,
  X,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { MemberDetailModal } from '../../components/MemberDetailModal';
import { AddMemberModal } from '../../components/AddMemberModal';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { WhatsAppReminderModal } from '../../components/WhatsAppReminderModal';
import { formatRupees } from '../../utils/format';
import { playTaptic } from '../../utils/haptics';
import { Member } from '../../types';

export default function MembersScreen() {
  const {
    members,
    settings,
    recordCustomPayment,
    addMember,
    deleteMember,
  } = useGym();

  const { filter } = useLocalSearchParams<{ filter?: string }>();
  const [searchQuery, setSearchQuery] = useState('');
  const [userSelectedFilter, setUserSelectedFilter] = useState<'ALL' | 'PENDING' | 'PAID' | null>(null);

  const filterType =
    userSelectedFilter ??
    (filter === 'pending' ? 'PENDING' : filter === 'paid' ? 'PAID' : 'ALL');

  const setFilterType = (type: 'ALL' | 'PENDING' | 'PAID') => {
    setUserSelectedFilter(type);
  };
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [recordMemberId, setRecordMemberId] = useState<string | undefined>();
  const [reminderMember, setReminderMember] = useState<Member | null>(null);
  const [isReminderOpen, setIsReminderOpen] = useState(false);

  const pendingCount = useMemo(() => members.filter((m) => m.dueAmount > 0).length, [members]);
  const paidCount = useMemo(() => members.filter((m) => m.dueAmount <= 0).length, [members]);

  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      // 1. Search Query
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        m.fullName.toLowerCase().includes(q) ||
        m.phone.includes(q) ||
        m.id.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      // 2. Filter Type
      if (filterType === 'PENDING') return m.dueAmount > 0;
      if (filterType === 'PAID') return m.dueAmount <= 0;

      return true;
    });
  }, [members, searchQuery, filterType]);

  const handleOpenDetail = (member: Member) => {
    playTaptic('light');
    setSelectedMember(member);
    setIsDetailOpen(true);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.screenWrapper}>
        {/* Top Navigation Bar */}
        <View style={styles.topNav}>
          <Text style={styles.brandText}>Gym</Text>
          <ScalePressable
            style={styles.addRoundBtn}
            onPress={() => {
              setIsAddOpen(true);
            }}
            haptic="light"
          >
            <Plus size={20} color="#FFFFFF" strokeWidth={2.6} />
          </ScalePressable>
        </View>

        {/* Title & Total Section */}
        <View style={styles.titleSection}>
          <Text style={styles.largeTitle}>Members</Text>
          <Text style={styles.totalBadge}>{members.length} Total</Text>
        </View>

        {/* Search Bar */}
        <View style={styles.searchBar}>
          <Search size={17} color="#8E8E93" strokeWidth={2.2} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search"
            placeholderTextColor="#8E8E93"
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCorrect={false}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <X size={15} color="#8E8E93" />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Cupertino Calm Filter Tabs */}
        <View style={styles.filterTabsRow}>
          {/* All Tab */}
          <TouchableOpacity
            style={[styles.filterTab, filterType === 'ALL' && styles.filterTabAllActive]}
            onPress={() => {
              playTaptic('selection');
              setFilterType('ALL');
            }}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.filterTabText,
                filterType === 'ALL' ? styles.filterTabTextActive : styles.filterTabTextMuted,
              ]}
            >
              All <Text style={styles.tabCount}>{members.length}</Text>
            </Text>
          </TouchableOpacity>

          {/* Pending Tab */}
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
            >
              Pending <Text style={styles.tabCount}>{pendingCount}</Text>
            </Text>
          </TouchableOpacity>

          {/* Paid Tab */}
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
            >
              Paid <Text style={styles.tabCount}>{paidCount}</Text>
            </Text>
          </TouchableOpacity>
        </View>

        {/* Members List */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listScrollContent}
        >
          {filteredMembers.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>No members found</Text>
              <Text style={styles.emptySubtitle}>
                Try adjusting your search or filter criteria.
              </Text>
            </View>
          ) : (
            <View style={styles.membersGroupedCard}>
              {filteredMembers.map((member, index) => {
                const isLast = index === filteredMembers.length - 1;
                const hasDue = member.dueAmount > 0;

                return (
                  <View key={member.id}>
                    <Pressable
                      style={styles.memberRow}
                      onPress={() => handleOpenDetail(member)}
                      android_ripple={{ color: 'rgba(0,0,0,0.04)' }}
                    >
                      {/* Avatar */}
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{member.initials}</Text>
                      </View>

                      {/* Info */}
                      <View style={styles.memberInfo}>
                        <Text style={styles.memberName} numberOfLines={1}>
                          {member.fullName}
                        </Text>
                        <Text style={styles.memberSub}>
                          {member.plan} • {member.phone || 'No phone'}
                        </Text>
                      </View>

                      {/* Status Badge & Chevron */}
                      <View style={styles.memberRight}>
                        {hasDue ? (
                          <View style={styles.dueBadge}>
                            <Text style={styles.dueBadgeText}>
                              {formatRupees(member.dueAmount)} Due
                            </Text>
                          </View>
                        ) : (
                          <View style={styles.paidBadge}>
                            <Text style={styles.paidBadgeText}>Paid</Text>
                          </View>
                        )}
                        <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.4} />
                      </View>
                    </Pressable>
                    {!isLast && <View style={styles.rowDivider} />}
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      </View>

      {/* Modals */}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F3F4F8',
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
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#007AFF',
  },
  addRoundBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 2,
  },

  /* Header Title & Count */
  titleSection: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 12,
  },
  largeTitle: {
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.6,
    color: '#1C1C1E',
  },
  totalBadge: {
    fontSize: 15,
    fontWeight: '500',
    color: '#636366',
  },

  /* Search Bar */
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E4E4E9',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    gap: 8,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#1C1C1E',
    paddingVertical: 0,
  },

  /* Filter Tabs */
  filterTabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  filterTab: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#EAEAEE',
  },
  filterTabAllActive: {
    backgroundColor: '#007AFF',
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  filterTabPending: {
    backgroundColor: '#FDECEB',
  },
  filterTabPendingActive: {
    borderWidth: 1.5,
    borderColor: '#D93025',
  },
  filterTabPaid: {
    backgroundColor: '#EAF7ED',
  },
  filterTabPaidActive: {
    borderWidth: 1.5,
    borderColor: '#188038',
  },
  filterTabText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  filterTabTextActive: {
    color: '#FFFFFF',
  },
  filterTabTextMuted: {
    color: '#636366',
  },
  filterTabTextBold: {
    fontWeight: '600',
  },
  tabCount: {
    fontSize: 11.5,
    fontWeight: '400',
    opacity: 0.9,
  },
  pendingColorText: {
    color: '#D93025',
  },
  paidColorText: {
    color: '#188038',
  },
  pendingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#D93025',
  },
  paidDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#188038',
  },

  /* Members Grouped List */
  listScrollContent: {
    paddingBottom: 96,
  },
  membersGroupedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
    borderWidth: 1,
    borderColor: 'rgba(241, 245, 249, 0.9)',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#F1F5F9',
    marginLeft: 68,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#D2E9FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#007AFF',
  },
  memberInfo: {
    flex: 1,
    paddingRight: 8,
  },
  memberName: {
    fontSize: 14.5,
    fontWeight: '500',
    letterSpacing: -0.2,
    color: '#0F172A',
    marginBottom: 2,
  },
  memberSub: {
    fontSize: 12,
    fontWeight: '400',
    color: '#64748B',
  },
  memberRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dueBadge: {
    backgroundColor: '#FDECEB',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
  },
  dueBadgeText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#D93025',
  },
  paidBadge: {
    backgroundColor: '#EAF7ED',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
  },
  paidBadgeText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#188038',
  },

  /* Empty state */
  emptyContainer: {
    padding: 32,
    alignItems: 'center',
  },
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
