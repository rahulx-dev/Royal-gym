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
  Linking,
} from 'react-native';
import {
  X,
  Phone,
  MessageCircle,
  MessageSquare,
  Trash2,
  CreditCard,
  ChevronLeft,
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

  const handleCall = () => {
    if (!member.phone) {
      Alert.alert('No Phone', 'No contact number available for this member.');
      return;
    }
    playTaptic('light');
    Linking.openURL(`tel:${member.phone}`);
  };

  const handleSMS = () => {
    if (!member.phone) {
      Alert.alert('No Phone', 'No contact number available for this member.');
      return;
    }
    playTaptic('light');
    Linking.openURL(`sms:${member.phone}`);
  };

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

  const hasDue = member.dueAmount > 0;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          {/* Sheet Header Handle */}
          <View style={styles.handleBar} />

          {/* Top Bar with Back & Close */}
          <View style={styles.topNavRow}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <ChevronLeft size={20} color="#007AFF" strokeWidth={2.5} />
              <Text style={styles.backText}>Members</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={18} color="#8E8E93" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* Centered Large Avatar & Identity */}
            <View style={styles.identitySection}>
              <View style={styles.largeAvatar}>
                <Text style={styles.largeAvatarText}>{member.initials}</Text>
              </View>

              <Text style={styles.memberName}>{member.fullName}</Text>
              <Text style={styles.memberStatusSubtitle}>
                Active Member •{' '}
                {hasDue ? (
                  <Text style={styles.dueHighlightText}>
                    {formatRupees(member.dueAmount)} Due ({member.dueStatusText})
                  </Text>
                ) : (
                  <Text style={styles.paidHighlightText}>Fees Cleared</Text>
                )}
              </Text>
            </View>

            {/* Quick Action Circle Buttons (Call, WhatsApp, SMS, Remove) */}
            <View style={styles.actionCirclesRow}>
              {/* Call */}
              <TouchableOpacity
                style={styles.actionCircleItem}
                onPress={handleCall}
                activeOpacity={0.7}
              >
                <View style={styles.actionCircle}>
                  <Phone size={20} color="#1D1D1F" strokeWidth={2.2} />
                </View>
                <Text style={styles.actionCircleLabel}>Call</Text>
              </TouchableOpacity>

              {/* WhatsApp */}
              <TouchableOpacity
                style={styles.actionCircleItem}
                onPress={() => {
                  playTaptic('light');
                  onClose();
                  onOpenReminder(member);
                }}
                activeOpacity={0.7}
              >
                <View style={styles.actionCircle}>
                  <MessageCircle size={20} color="#34C759" strokeWidth={2.2} />
                </View>
                <Text style={styles.actionCircleLabel}>WhatsApp</Text>
              </TouchableOpacity>

              {/* Message */}
              <TouchableOpacity
                style={styles.actionCircleItem}
                onPress={handleSMS}
                activeOpacity={0.7}
              >
                <View style={styles.actionCircle}>
                  <MessageSquare size={20} color="#1D1D1F" strokeWidth={2.2} />
                </View>
                <Text style={styles.actionCircleLabel}>Message</Text>
              </TouchableOpacity>

              {/* Delete / Remove */}
              <TouchableOpacity
                style={styles.actionCircleItem}
                onPress={handleDelete}
                activeOpacity={0.7}
              >
                <View style={styles.actionCircle}>
                  <Trash2 size={20} color="#DC2626" strokeWidth={2.2} />
                </View>
                <Text style={[styles.actionCircleLabel, { color: '#DC2626' }]}>Remove</Text>
              </TouchableOpacity>
            </View>

            {/* Primary Action Buttons */}
            <View style={styles.ctasGroup}>
              {hasDue && (
                <TouchableOpacity
                  style={styles.primaryRecordBtn}
                  onPress={() => {
                    playTaptic('light');
                    onClose();
                    onOpenRecord(member.id);
                  }}
                  activeOpacity={0.85}
                >
                  <CreditCard size={18} color="#FFFFFF" strokeWidth={2.2} />
                  <Text style={styles.primaryRecordText}>
                    Record Payment ({formatRupees(member.dueAmount)})
                  </Text>
                </TouchableOpacity>
              )}

              {member.phone && hasDue && (
                <TouchableOpacity
                  style={styles.secondaryWaBtn}
                  onPress={() => {
                    playTaptic('light');
                    onClose();
                    onOpenReminder(member);
                  }}
                  activeOpacity={0.85}
                >
                  <MessageCircle size={18} color="#34C759" strokeWidth={2.2} />
                  <Text style={styles.secondaryWaText}>Send WhatsApp Reminder</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Membership Details (Cupertino Inset Grouped) */}
            <Text style={styles.sectionHeading}>MEMBERSHIP DETAILS</Text>
            <View style={styles.insetCard}>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Member Since</Text>
                <Text style={styles.detailValue}>{member.joinedDate || 'Recent'}</Text>
              </View>

              <View style={styles.divider} />

              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Active Plan</Text>
                <Text style={styles.detailValue}>{member.plan}</Text>
              </View>

              <View style={styles.divider} />

              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Admission Fee</Text>
                <View style={styles.valWithBadge}>
                  <Text style={styles.detailValue}>
                    {formatRupees(member.admissionFee || 800)}
                  </Text>
                  <Text style={styles.paidTextBadge}>Paid</Text>
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Contact Phone</Text>
                <Text style={styles.detailValue}>{member.phone || 'Not recorded'}</Text>
              </View>
            </View>

            {/* Payment History Section */}
            {member.history && member.history.length > 0 && (
              <>
                <Text style={styles.sectionHeading}>PAYMENT HISTORY</Text>
                <View style={styles.insetCard}>
                  {member.history.map((h, idx) => (
                    <View key={h.id}>
                      <View style={styles.historyRow}>
                        <View>
                          <Text style={styles.historyDate}>{h.date || h.monthYear}</Text>
                          <Text style={styles.historyReceipt}>
                            {h.receiptNumber || h.details}
                          </Text>
                        </View>
                        <Text style={styles.historyAmount}>+{formatRupees(h.amount)}</Text>
                      </View>
                      {idx !== member.history.length - 1 && <View style={styles.divider} />}
                    </View>
                  ))}
                </View>
              </>
            )}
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
    backgroundColor: '#F3F4F8',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '92%',
    paddingBottom: 34,
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: 4,
  },
  topNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  backText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#007AFF',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#E4E4E9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingBottom: 24,
  },

  /* Identity */
  identitySection: {
    alignItems: 'center',
    paddingTop: 6,
    paddingBottom: 20,
  },
  largeAvatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#D2E9FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
  },
  largeAvatarText: {
    fontSize: 28,
    fontWeight: '700',
    color: '#007AFF',
  },
  memberName: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: '#1D1D1F',
    marginBottom: 4,
  },
  memberStatusSubtitle: {
    fontSize: 13,
    color: '#636366',
  },
  dueHighlightText: {
    color: '#DC2626',
    fontWeight: '600',
  },
  paidHighlightText: {
    color: '#16A34A',
    fontWeight: '600',
  },

  /* Action Circles Row */
  actionCirclesRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 20,
    paddingHorizontal: 12,
  },
  actionCircleItem: {
    alignItems: 'center',
    gap: 6,
  },
  actionCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  actionCircleLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#6E6E73',
  },

  /* CTAs */
  ctasGroup: {
    gap: 10,
    marginBottom: 22,
  },
  primaryRecordBtn: {
    backgroundColor: '#007AFF',
    height: 50,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  primaryRecordText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryWaBtn: {
    backgroundColor: '#FFFFFF',
    height: 50,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 1,
  },
  secondaryWaText: {
    color: '#1D1D1F',
    fontSize: 15,
    fontWeight: '600',
  },

  /* Inset Card */
  sectionHeading: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#8E8E93',
    marginBottom: 6,
    marginLeft: 6,
    textTransform: 'uppercase',
  },
  insetCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    overflow: 'hidden',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(241, 245, 249, 0.9)',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 1,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  detailLabel: {
    fontSize: 14,
    color: '#636366',
  },
  detailValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1D1D1F',
  },
  valWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  paidTextBadge: {
    fontSize: 12,
    fontWeight: '600',
    color: '#34C759',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#F1F5F9',
    marginLeft: 16,
  },

  /* History */
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  historyDate: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1D1D1F',
  },
  historyReceipt: {
    fontSize: 11,
    color: '#8E8E93',
    marginTop: 1,
  },
  historyAmount: {
    fontSize: 14,
    fontWeight: '700',
    color: '#16A34A',
  },
});
