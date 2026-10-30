import React, { useState, useEffect } from 'react';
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

  useEffect(() => {
    if (preSelectedMemberId) {
      setSelectedMemberId(preSelectedMemberId);
      const m = members.find((x) => x.id === preSelectedMemberId);
      if (m && m.dueAmount > 0) {
        setAmountStr(m.dueAmount.toString());
      }
    } else if (members.length > 0 && !selectedMemberId) {
      const firstDue = members.find((x) => x.dueAmount > 0) || members[0];
      setSelectedMemberId(firstDue.id);
      if (firstDue.dueAmount > 0) {
        setAmountStr(firstDue.dueAmount.toString());
      }
    }
  }, [preSelectedMemberId, visible, members]);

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
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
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
                  <TouchableOpacity
                    key={m.id}
                    onPress={() => {
                      playTaptic('light');
                      setSelectedMemberId(m.id);
                      if (m.dueAmount > 0) setAmountStr(m.dueAmount.toString());
                    }}
                    style={[styles.memberChip, isSelected && styles.memberChipActive]}
                  >
                    <Text style={[styles.memberChipText, isSelected && styles.memberChipTextActive]}>
                      {m.fullName}
                    </Text>
                    {m.dueAmount > 0 && (
                      <Text style={[styles.memberDueText, isSelected && styles.memberDueTextActive]}>
                        (Due {formatRupees(m.dueAmount)})
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Amount Input */}
            <Text style={[styles.label, { marginTop: 16 }]}>AMOUNT (₹)</Text>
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

            {/* Quick Amount Chips */}
            {selectedMember && selectedMember.dueAmount > 0 && (
              <View style={styles.quickChips}>
                <TouchableOpacity
                  style={styles.quickChip}
                  onPress={() => {
                    playTaptic('light');
                    setAmountStr(selectedMember.dueAmount.toString());
                  }}
                >
                  <Text style={styles.quickChipText}>Full ({formatRupees(selectedMember.dueAmount)})</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickChip}
                  onPress={() => {
                    playTaptic('light');
                    setAmountStr('500');
                  }}
                >
                  <Text style={styles.quickChipText}>₹500</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickChip}
                  onPress={() => {
                    playTaptic('light');
                    setAmountStr('200');
                  }}
                >
                  <Text style={styles.quickChipText}>₹200</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Payment Mode */}
            <Text style={[styles.label, { marginTop: 16 }]}>PAYMENT MODE</Text>
            <View style={styles.modeRow}>
              <TouchableOpacity
                style={[styles.modeBtn, mode === 'UPI' && styles.modeBtnActive]}
                onPress={() => {
                  playTaptic('light');
                  setMode('UPI');
                }}
              >
                <CreditCard size={18} color={mode === 'UPI' ? '#007AFF' : '#64748B'} />
                <Text style={[styles.modeBtnText, mode === 'UPI' && styles.modeBtnTextActive]}>
                  UPI
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeBtn, mode === 'CASH' && styles.modeBtnActive]}
                onPress={() => {
                  playTaptic('light');
                  setMode('CASH');
                }}
              >
                <Banknote size={18} color={mode === 'CASH' ? '#007AFF' : '#64748B'} />
                <Text style={[styles.modeBtnText, mode === 'CASH' && styles.modeBtnTextActive]}>
                  Cash Desk
                </Text>
              </TouchableOpacity>
            </View>

            {/* Note Input */}
            <Text style={[styles.label, { marginTop: 16 }]}>NOTE (OPTIONAL)</Text>
            <TextInput
              style={styles.noteInput}
              placeholder="e.g. Received via UPI barcode"
              placeholderTextColor="#94A3B8"
              value={note}
              onChangeText={setNote}
            />

            {/* Submit Button */}
            <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit} activeOpacity={0.85}>
              <Check size={18} color="#FFFFFF" strokeWidth={2.5} />
              <Text style={styles.submitBtnText}>Confirm Payment</Text>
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
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0, 122, 255, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  closeBtn: {
    padding: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 1,
    marginBottom: 8,
  },
  memberChips: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  memberChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  memberChipActive: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  memberChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  memberChipTextActive: {
    color: '#FFFFFF',
  },
  memberDueText: {
    fontSize: 11,
    color: '#EF4444',
    marginLeft: 4,
    fontWeight: '600',
  },
  memberDueTextActive: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rupeePrefix: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0F172A',
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
  },
  quickChips: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  quickChip: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#007AFF',
  },
  modeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  modeBtnActive: {
    borderColor: '#007AFF',
    backgroundColor: '#EFF6FF',
  },
  modeBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  modeBtnTextActive: {
    color: '#007AFF',
  },
  noteInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: '#0F172A',
  },
  submitBtn: {
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 16,
    marginTop: 24,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
