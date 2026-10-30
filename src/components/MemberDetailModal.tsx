import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  ScrollView,
  Alert,
} from 'react-native';
import {
  X,
  CreditCard,
  MessageSquare,
  Trash2,
  Calendar,
  Phone,
  ShieldCheck,
  CheckCircle2,
  Clock,
} from 'lucide-react-native';
import { Member } from '../types';
import { formatRupees } from '../utils/format';
import { playTaptic } from '../utils/haptics';

interface MemberDetailModalProps {
  member: Member | null;
  visible: boolean;
  onClose: () => void;
  onOpenRecord: (memberId: string) => void;
  onOpenReminder: (member: Member) => void;
  onDeleteMember: (memberId: string) => void;
}

export const MemberDetailModal: React.FC<MemberDetailModalProps> = ({
  member,
  visible,
  onClose,
  onOpenRecord,
  onOpenReminder,
  onDeleteMember,
}) => {
  if (!member) return null;

  const handleDelete = () => {
    Alert.alert(
      'Remove Member',
      `Are you sure you want to remove ${member.fullName}? You can undo this immediately from the toast.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            playTaptic('warning');
            onDeleteMember(member.id);
            onClose();
          },
        },
      ]
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.profileHeader}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{member.initials}</Text>
              </View>
              <View>
                <Text style={styles.fullName}>{member.fullName}</Text>
                <View style={styles.statusPill}>
                  {member.dueAmount === 0 ? (
                    <>
                      <CheckCircle2 size={12} color="#10B981" />
                      <Text style={styles.statusPillTextGreen}>Fees Cleared</Text>
                    </>
                  ) : (
                    <>
                      <Clock size={12} color="#EF4444" />
                      <Text style={styles.statusPillTextRed}>Due: {formatRupees(member.dueAmount)}</Text>
                    </>
                  )}
                </View>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={20} color="#64748B" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Quick Action Buttons */}
            <View style={styles.actionsRow}>
              {member.dueAmount > 0 && (
                <TouchableOpacity
                  style={styles.actionBtnPrimary}
                  onPress={() => {
                    playTaptic('light');
                    onClose();
                    onOpenRecord(member.id);
                  }}
                >
                  <CreditCard size={16} color="#FFFFFF" />
                  <Text style={styles.actionBtnPrimaryText}>Pay Due</Text>
                </TouchableOpacity>
              )}
              {member.dueAmount > 0 && member.phone && (
                <TouchableOpacity
                  style={styles.actionBtnSecondary}
                  onPress={() => {
                    playTaptic('light');
                    onClose();
                    onOpenReminder(member);
                  }}
                >
                  <MessageSquare size={16} color="#10B981" />
                  <Text style={styles.actionBtnSecondaryText}>WhatsApp</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Info Cards Grid */}
            <View style={styles.infoGrid}>
              <View style={styles.infoCard}>
                <Phone size={14} color="#64748B" />
                <Text style={styles.infoLabel}>MOBILE</Text>
                <Text style={styles.infoValue}>{member.phone || 'None'}</Text>
              </View>
              <View style={styles.infoCard}>
                <Calendar size={14} color="#64748B" />
                <Text style={styles.infoLabel}>JOINED</Text>
                <Text style={styles.infoValue}>{member.joinedDate}</Text>
              </View>
              <View style={styles.infoCard}>
                <ShieldCheck size={14} color="#64748B" />
                <Text style={styles.infoLabel}>PLAN</Text>
                <Text style={styles.infoValue}>{member.plan}</Text>
              </View>
              <View style={styles.infoCard}>
                <CreditCard size={14} color="#64748B" />
                <Text style={styles.infoLabel}>TOTAL PAID</Text>
                <Text style={styles.infoValue}>{formatRupees(member.totalPaid)}</Text>
              </View>
            </View>

            {/* Payment History Section */}
            <Text style={styles.sectionTitle}>PAYMENT HISTORY</Text>
            {member.history.length === 0 ? (
              <View style={styles.emptyHistory}>
                <Text style={styles.emptyHistoryText}>No past payment records</Text>
              </View>
            ) : (
              <View style={styles.historyList}>
                {member.history.map((item) => (
                  <View key={item.id} style={styles.historyItem}>
                    <View>
                      <Text style={styles.historyMonth}>{item.monthYear}</Text>
                      <Text style={styles.historyDetails}>{item.details}</Text>
                      {item.receiptNumber && (
                        <Text style={styles.receiptTag}>{item.receiptNumber}</Text>
                      )}
                    </View>
                    <View style={styles.historyAmountBox}>
                      <Text style={styles.historyAmount}>{formatRupees(item.amount)}</Text>
                      <Text
                        style={[
                          styles.historyStatus,
                          item.status === 'Cleared'
                            ? styles.statusCleared
                            : styles.statusPartial,
                        ]}
                      >
                        {item.status}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Delete Member Button */}
            <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete} activeOpacity={0.7}>
              <Trash2 size={16} color="#EF4444" />
              <Text style={styles.deleteBtnText}>Remove Member from Gym</Text>
            </TouchableOpacity>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: 40,
    maxHeight: '92%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#007AFF',
  },
  fullName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  statusPillTextGreen: {
    fontSize: 12,
    fontWeight: '600',
    color: '#10B981',
  },
  statusPillTextRed: {
    fontSize: 12,
    fontWeight: '600',
    color: '#EF4444',
  },
  closeBtn: {
    padding: 6,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  actionBtnPrimary: {
    flex: 1,
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
  },
  actionBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  actionBtnSecondary: {
    flex: 1,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
  },
  actionBtnSecondaryText: {
    color: '#10B981',
    fontSize: 14,
    fontWeight: '700',
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  infoCard: {
    width: '48%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  infoLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    marginTop: 4,
    letterSpacing: 0.5,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 1,
    marginBottom: 10,
  },
  emptyHistory: {
    padding: 20,
    alignItems: 'center',
  },
  emptyHistoryText: {
    fontSize: 13,
    color: '#94A3B8',
  },
  historyList: {
    gap: 8,
    marginBottom: 20,
  },
  historyItem: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyMonth: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  historyDetails: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  receiptTag: {
    fontSize: 10,
    fontWeight: '600',
    color: '#007AFF',
    marginTop: 2,
  },
  historyAmountBox: {
    alignItems: 'flex-end',
  },
  historyAmount: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  historyStatus: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  statusCleared: {
    color: '#10B981',
  },
  statusPartial: {
    color: '#F59E0B',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    marginTop: 10,
  },
  deleteBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#EF4444',
  },
});
