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
import {
  Plus,
  Check,
  Sparkles,
  MapPin,
  ChevronRight,
  RotateCcw,
  Bell,
  Clock,
  TrendingUp,
  User,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { WhatsAppReminderModal } from '../../components/WhatsAppReminderModal';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { AddMemberModal } from '../../components/AddMemberModal';
import { MemberDetailModal } from '../../components/MemberDetailModal';
import { SuccessCelebrationModal } from '../../components/SuccessCelebrationModal';
import { ScalePressable } from '../../components/animated/ScalePressable';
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
      >
        <View style={styles.responsiveContainer}>
          {/* Top Bar Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <Text style={styles.headerTitle}>Overview</Text>
              {/* Location Pill */}
              <View style={styles.locationPill}>
                <MapPin size={12} color="#0066FF" strokeWidth={2.5} />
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
                <Bell size={18} color="#475569" strokeWidth={2} />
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
                <User size={18} color="#0066FF" strokeWidth={2.2} />
              </ScalePressable>
            </View>
          </View>

          {/* Unified Overview Metrics Card */}
          <View style={styles.overviewCard}>
            {/* Card Header: Month & Settlement % Pill */}
            <View style={styles.cardHeaderRow}>
              <Text style={styles.monthLabel}>{currentMonthName} OVERVIEW</Text>
              <View style={styles.ratioPill}>
                <Sparkles size={12} color="#0070F3" strokeWidth={2.5} />
                <Text style={styles.ratioPillText}>{stats.settlementRatio}%</Text>
              </View>
            </View>

            {/* Metric Columns */}
            <View style={styles.metricsRow}>
              {/* Collected Column */}
              <View style={styles.metricColumn}>
                <Text style={styles.metricLabel}>Collected</Text>
                <Text style={styles.metricValuePrimary}>
                  {formatRupees(stats.totalCollected)}
                </Text>
                <View style={styles.trendBadge}>
                  <View style={styles.trendIconBox}>
                    <TrendingUp size={11} color="#16A34A" strokeWidth={2.5} />
                  </View>
                  <Text style={styles.trendText}>+12% vs last month</Text>
                </View>
              </View>

              {/* Pending Column */}
              <View style={[styles.metricColumn, styles.metricColumnRight]}>
                <Text style={styles.metricLabel}>Pending</Text>
                <Text style={styles.metricValueSecondary}>
                  {formatRupees(stats.totalPending)}
                </Text>
                <View style={styles.pendingBadge}>
                  <View style={styles.pendingDot} />
                  <Text style={styles.pendingBadgeText}>
                    {stats.pendingCount} dues pending
                  </Text>
                </View>
              </View>
            </View>

            {/* Progress Bar */}
            <View style={styles.progressBarTrack}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${Math.min(100, Math.max(0, stats.settlementRatio))}%` },
                ]}
              />
            </View>

            {/* Stats Breakdown Row */}
            <View style={styles.statsBreakdownRow}>
              <Text style={styles.breakdownItem}>
                <Text style={styles.breakdownBoldPrimary}>{stats.activeCount}</Text> Active
              </Text>
              <Text style={styles.breakdownDot}>•</Text>
              <View style={styles.breakdownGroup}>
                <View style={styles.dotGreen} />
                <Text style={styles.breakdownItem}>
                  <Text style={styles.breakdownBold}>{stats.paidCount}</Text> paid
                </Text>
              </View>
              <Text style={styles.breakdownDot}>•</Text>
              <View style={styles.breakdownGroup}>
                <View style={styles.dotRose} />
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
              <Plus size={18} color="#FFFFFF" strokeWidth={2.8} />
              <Text style={styles.recordActionText}>Record</Text>
            </ScalePressable>

            {/* Add Member Button */}
            <ScalePressable
              style={styles.addActionBtn}
              onPress={() => {
                setIsAddOpen(true);
              }}
              haptic="light"
            >
              <Plus size={18} color="#0066FF" strokeWidth={2.8} />
              <Text style={styles.addActionText}>Add</Text>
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
                <RotateCcw size={14} color="#007AFF" />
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
              <ChevronRight size={15} color="#0066FF" strokeWidth={2.5} />
            </TouchableOpacity>
          </View>

          {/* Pending Dues List */}
          {pendingMembers.length === 0 ? (
            <View style={styles.allClearedCard}>
              <View style={styles.clearedIconCircle}>
                <Sparkles size={22} color="#16A34A" strokeWidth={2.5} />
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
                        <Text style={styles.dueMetaText}>
                          {member.dueStatusText || 'Overdue'}
                        </Text>
                        <Clock size={11} color="#DC2626" strokeWidth={2} />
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
                        <Check size={14} color="#FFFFFF" strokeWidth={3} />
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
    backgroundColor: '#F6F8FC',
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
    marginBottom: 16,
    paddingTop: 4,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: '#0F172A',
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EEF2F6',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  locationText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
    maxWidth: 120,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EEF2F6',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  badgeNotification: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#EF4444',
  },
  profileCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E5F0FF',
    justifyContent: 'center',
    alignItems: 'center',
  },

  /* Overview Card */
  overviewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(241, 245, 249, 0.9)',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  monthLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#64748B',
    textTransform: 'uppercase',
  },
  ratioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E8F4FD',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 14,
  },
  ratioPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0070F3',
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  metricColumn: {
    flex: 1,
  },
  metricColumnRight: {
    alignItems: 'flex-end',
  },
  metricLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
    marginBottom: 3,
  },
  metricValuePrimary: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#0F172A',
    lineHeight: 32,
  },
  metricValueSecondary: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#0F172A',
    lineHeight: 32,
  },
  trendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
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
    fontSize: 12,
    fontWeight: '600',
    color: '#16A34A',
  },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  pendingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#DC2626',
  },
  pendingBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#DC2626',
  },
  progressBarTrack: {
    width: '100%',
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#0066FF',
    borderRadius: 4,
  },
  statsBreakdownRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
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
    color: '#475569',
  },
  breakdownBoldPrimary: {
    color: '#0066FF',
    fontWeight: '700',
  },
  breakdownBold: {
    color: '#0F172A',
    fontWeight: '700',
  },
  dotGreen: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  dotRose: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#F43F5E',
  },

  /* Quick Actions */
  quickActionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  recordActionBtn: {
    flex: 1,
    backgroundColor: '#0066FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 16,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 3,
  },
  recordActionText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  addActionBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#0066FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 16,
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 1,
  },
  addActionText: {
    color: '#0066FF',
    fontSize: 15,
    fontWeight: '600',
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

  /* Pending Dues Section */
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionHeading: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#0F172A',
  },
  duesCountBadge: {
    backgroundColor: '#DC2626',
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  duesCountText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: '600',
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
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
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
  },
  duesList: {
    gap: 10,
  },
  dueItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 13,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(241, 245, 249, 0.9)',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 1,
  },
  dueItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#DCEBFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0066FF',
  },
  dueItemDetails: {
    flex: 1,
  },
  dueItemName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 2,
  },
  dueMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dueMetaText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#DC2626',
  },
  dueItemRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  dueAmount: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  whatsappRoundBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#25D366',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#25D366',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  whatsappIconGlyph: {
    fontSize: 13,
  },
  markPaidRoundBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
});
