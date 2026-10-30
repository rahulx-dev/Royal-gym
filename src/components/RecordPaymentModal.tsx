import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  TextInput,
  ScrollView,
  Alert,
} from 'react-native';
import { IndianRupee, X, Check, CreditCard, Banknote } from 'lucide-react-native';
import { Member, PaymentMode } from '../types';
import { formatRupees } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from './animated/ScalePressable';

interface RecordPaymentModalProps {
  visible: boolean;
  onClose: () => void;
  members: Member[];
  preSelectedMemberId?: string;
  onRecord: (memberId: string, amount: number, mode: PaymentMode, note?: string) => void;
}

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  visible,
  onClose,
  members,
  preSelectedMemberId,
  onRecord,
}) => {
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [mode, setMode] = useState<PaymentMode>('UPI');
  const [note, setNote] = useState<string>('');

  const handleModalShow = () => {
    const targetId =
      preSelectedMemberId ||
      members.find((x) => x.dueAmount > 0)?.id ||
      members[0]?.id ||
      '';
    setSelectedMemberId(targetId);
    const m = members.find((x) => x.id === targetId);
    if (m && m.dueAmount > 0) {
      setAmountStr(m.dueAmount.toString());
    } else {
      setAmountStr('');
    }
  };

  const selectedMember = members.find((m) => m.id === selectedMemberId);

  const handleSubmit = () => {
    const amount = Number(amountStr);
    if (!selectedMemberId) {
      Alert.alert('Error', 'Please select a member.');
      return;
    }
    if (isNaN(amount) || amount <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid payment amount.');
      return;
    }

    playTaptic('success');
    onRecord(selectedMemberId, amount, mode, note.trim() || undefined);
    onClose();
    setAmountStr('');
    setNote('');
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      onShow={handleModalShow}
    >
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={styles.iconCircle}>
                <IndianRupee size={18} color="#007AFF" />
              </View>
              <Text style={styles.sheetTitle}>Record Fee Payment</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={20} color="#64748B" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Member Selector Chips */}
            <Text style={styles.label}>SELECT MEMBER</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.memberChips}>
              {members.map((m) => {
                const isSelected = m.id === selectedMemberId;
                return (
                  <ScalePressable
                    key={m.id}
                    onPress={() => {
                      setSelectedMemberId(m.id);
                      if (m.dueAmount > 0) {
                        setAmountStr(m.dueAmount.toString());
                      }
                    }}
                    style={[styles.memberChip, isSelected && styles.memberChipSelected]}
                    haptic="light"
                  >
                    <Text style={[styles.memberChipText, isSelected && styles.memberChipTextSelected]}>
                      {m.fullName}
                    </Text>
                    {m.dueAmount > 0 && (
                      <View style={[styles.chipDueBadge, isSelected && styles.chipDueBadgeSelected]}>
                        <Text style={[styles.chipDueText, isSelected && styles.chipDueTextSelected]}>
                          {formatRupees(m.dueAmount)}
                        </Text>
                      </View>
                    )}
                  </ScalePressable>
                );
              })}
            </ScrollView>

            {/* Selected Member Due Banner */}
            {selectedMember && (
              <View style={styles.dueBanner}>
                <View>
                  <Text style={styles.dueBannerLabel}>Current Due Balance</Text>
                  <Text style={styles.dueBannerAmount}>{formatRupees(selectedMember.dueAmount)}</Text>
                </View>
                {selectedMember.dueAmount > 0 && (
                  <ScalePressable
                    style={styles.fillFullBtn}
                    onPress={() => {
                      setAmountStr(selectedMember.dueAmount.toString());
                    }}
                    haptic="light"
                  >
                    <Text style={styles.fillFullBtnText}>Pay Full</Text>
                  </ScalePressable>
                )}
              </View>
            )}

            {/* Amount Input */}
            <Text style={styles.label}>AMOUNT RECEIVED (₹)</Text>
            <View style={styles.amountInputRow}>
              <Text style={styles.rupeePrefix}>₹</Text>
              <TextInput
                style={styles.amountInput}
                keyboardType="numeric"
                placeholder="500"
                placeholderTextColor="#94A3B8"
                value={amountStr}
                onChangeText={setAmountStr}
              />
            </View>

            {/* Payment Method Selector */}
            <Text style={styles.label}>PAYMENT METHOD</Text>
            <View style={styles.modeRow}>
              <ScalePressable
                style={[styles.modeCard, mode === 'UPI' && styles.modeCardSelectedUpi]}
                onPress={() => {
                  setMode('UPI');
                }}
                haptic="selection"
              >
                <CreditCard size={18} color={mode === 'UPI' ? '#007AFF' : '#64748B'} />
                <Text style={[styles.modeCardText, mode === 'UPI' && styles.modeCardTextSelectedUpi]}>
                  UPI
                </Text>
              </ScalePressable>

              <ScalePressable
                style={[styles.modeCard, mode === 'CASH' && styles.modeCardSelectedCash]}
                onPress={() => {
                  setMode('CASH');
                }}
                haptic="selection"
              >
                <Banknote size={18} color={mode === 'CASH' ? '#10B981' : '#64748B'} />
                <Text style={[styles.modeCardText, mode === 'CASH' && styles.modeCardTextSelectedCash]}>
                  Cash Desk
                </Text>
              </ScalePressable>
            </View>

            {/* Optional Note */}
            <Text style={styles.label}>OPTIONAL NOTE</Text>
            <TextInput
              style={styles.noteInput}
              placeholder="e.g. Paid for October + partial November"
              placeholderTextColor="#94A3B8"
              value={note}
              onChangeText={setNote}
            />

            {/* Submit Button */}
            <ScalePressable style={styles.submitBtn} onPress={handleSubmit} haptic="success">
              <Check size={18} color="#FFFFFF" strokeWidth={3} />
              <Text style={styles.submitBtnText}>Confirm & Issue Receipt</Text>
            </ScalePressable>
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
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 36,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 16,
  },
  memberChips: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    marginRight: 8,
    gap: 7,
  },
  memberChipSelected: {
    backgroundColor: '#007AFF',
  },
  memberChipText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#475569',
  },
  memberChipTextSelected: {
    color: '#FFFFFF',
  },
  chipDueBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 10,
  },
  chipDueBadgeSelected: {
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
  },
  chipDueText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#EF4444',
  },
  chipDueTextSelected: {
    color: '#FFFFFF',
  },
  dueBanner: {
    backgroundColor: '#FFF1F2',
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  dueBannerLabel: {
    fontSize: 11.5,
    color: '#9F1239',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  dueBannerAmount: {
    fontSize: 24,
    fontWeight: '800',
    color: '#BE123C',
    marginTop: 2,
  },
  fillFullBtn: {
    backgroundColor: '#E11D48',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  fillFullBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    paddingHorizontal: 18,
  },
  rupeePrefix: {
    fontSize: 26,
    fontWeight: '800',
    color: '#64748B',
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
    paddingVertical: 14,
  },
  modeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  modeCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 8,
  },
  modeCardSelectedUpi: {
    borderColor: '#007AFF',
    backgroundColor: '#EFF6FF',
  },
  modeCardSelectedCash: {
    borderColor: '#10B981',
    backgroundColor: '#ECFDF5',
  },
  modeCardText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#64748B',
  },
  modeCardTextSelectedUpi: {
    color: '#007AFF',
  },
  modeCardTextSelectedCash: {
    color: '#10B981',
  },
  noteInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: '#0F172A',
  },
  submitBtn: {
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 56,
    borderRadius: 18,
    marginTop: 22,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
});
