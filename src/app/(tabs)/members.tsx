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
import {
  Search,
  UserPlus,
  Check,
  MessageSquare,
  CheckCircle2,
  Clock,
  Filter,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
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
    markMemberPaid,
    recordCustomPayment,
    addMember,
    deleteMember,
  } = useGym();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'PENDING' | 'MONTHLY' | 'QUARTERLY'>('ALL');
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [recordMemberId, setRecordMemberId] = useState<string | undefined>();
  const [reminderMember, setReminderMember] = useState<Member | null>(null);
  const [isReminderOpen, setIsReminderOpen] = useState(false);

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
      if (filterType === 'MONTHLY') return m.plan.includes('Monthly');
      if (filterType === 'QUARTERLY') return m.plan.includes('Quarterly');

      return true;
    });
  }, [members, searchQuery, filterType]);

  const handleOpenDetail = (member: Member) => {
    playTaptic('light');
    setSelectedMember(member);
    setIsDetailOpen(true);
  };

  const handleQuickMarkPaid = (member: Member) => {
    playTaptic('success');
    markMemberPaid(member.id, 'UPI');
  };

  const handleOpenReminder = (member: Member) => {
    playTaptic('light');
    setReminderMember(member);
    setIsReminderOpen(true);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Top Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Members</Text>
          <Text style={styles.headerSubtitle}>{members.length} registered athletes</Text>
        </View>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => {
            playTaptic('light');
            setIsAddOpen(true);
          }}
        >
          <UserPlus size={18} color="#FFFFFF" />
          <Text style={styles.addBtnText}>New</Text>
        </TouchableOpacity>
      </View>

      {/* Search Bar */}
      <View style={styles.searchBar}>
        <Search size={16} color="#94A3B8" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search by name, phone or ID..."
          placeholderTextColor="#94A3B8"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery ? (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Text style={styles.clearSearchText}>Clear</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Filter Chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersScroll}>
        <TouchableOpacity
          style={[styles.filterChip, filterType === 'ALL' && styles.filterChipActive]}
          onPress={() => {
            playTaptic('selection');
            setFilterType('ALL');
          }}
        >
          <Text style={[styles.filterChipText, filterType === 'ALL' && styles.filterChipTextActive]}>
            All ({members.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterChip, filterType === 'PENDING' && styles.filterChipActive]}
          onPress={() => {
            playTaptic('selection');
            setFilterType('PENDING');
          }}
        >
          <Text style={[styles.filterChipText, filterType === 'PENDING' && styles.filterChipTextActive]}>
            Due ({members.filter((m) => m.dueAmount > 0).length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterChip, filterType === 'MONTHLY' && styles.filterChipActive]}
          onPress={() => {
            playTaptic('selection');
            setFilterType('MONTHLY');
          }}
        >
          <Text style={[styles.filterChipText, filterType === 'MONTHLY' && styles.filterChipTextActive]}>
            Monthly
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterChip, filterType === 'QUARTERLY' && styles.filterChipActive]}
          onPress={() => {
            playTaptic('selection');
            setFilterType('QUARTERLY');
          }}
        >
          <Text style={[styles.filterChipText, filterType === 'QUARTERLY' && styles.filterChipTextActive]}>
            Quarterly
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Members List */}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
        {filteredMembers.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No members found</Text>
            <Text style={styles.emptySubtitle}>Try searching with a different name or clear filter.</Text>
          </View>
        ) : (
          filteredMembers.map((member) => (
            <Pressable
              key={member.id}
              style={styles.memberCard}
              onPress={() => handleOpenDetail(member)}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{member.initials}</Text>
              </View>

              <View style={styles.memberInfo}>
                <Text style={styles.memberName}>{member.fullName}</Text>
                <Text style={styles.memberSub}>
                  {member.plan} • {member.phone || 'No phone'}
                </Text>
              </View>

              <View style={styles.memberRight}>
                {member.dueAmount > 0 ? (
                  <View style={styles.dueBox}>
                    <Text style={styles.dueAmountText}>{formatRupees(member.dueAmount)}</Text>
                    <View style={styles.quickActions}>
                      <TouchableOpacity
                        style={styles.payBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          handleQuickMarkPaid(member);
                        }}
                      >
                        <Check size={13} color="#10B981" strokeWidth={3} />
                      </TouchableOpacity>
                      {member.phone ? (
                        <TouchableOpacity
                          style={styles.waBtn}
                          onPress={(e) => {
                            e.stopPropagation();
                            handleOpenReminder(member);
                          }}
                        >
                          <MessageSquare size={13} color="#007AFF" />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                ) : (
                  <View style={styles.clearedBadge}>
                    <CheckCircle2 size={13} color="#10B981" />
                    <Text style={styles.clearedText}>Paid</Text>
                  </View>
                )}
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>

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

      <RecordPaymentModal
        visible={isRecordOpen}
        onClose={() => setIsRecordOpen(false)}
        members={members}
        preSelectedMemberId={recordMemberId}
        onRecord={(id, amt, m, note) => {
          recordCustomPayment(id, amt, m, note);
        }}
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
    backgroundColor: '#F8F9FA',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  addBtn: {
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    marginHorizontal: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
  },
  clearSearchText: {
    fontSize: 12,
    color: '#007AFF',
    fontWeight: '600',
  },
  filtersScroll: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    marginBottom: 14,
    maxHeight: 38,
  },
  filterChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    marginRight: 8,
  },
  filterChipActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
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
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 15,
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
  memberSub: {
    fontSize: 12,
    color: '#64748B',
  },
  memberRight: {
    alignItems: 'flex-end',
  },
  dueBox: {
    alignItems: 'flex-end',
    gap: 4,
  },
  dueAmountText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#EF4444',
  },
  quickActions: {
    flexDirection: 'row',
    gap: 6,
  },
  payBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  waBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  clearedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  clearedText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#10B981',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
  },
});
