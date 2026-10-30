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
import { UserPlus, X, Check } from 'lucide-react-native';
import { isValidIndianPhone, formatRupees } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from './animated/ScalePressable';

interface AddMemberModalProps {
  visible: boolean;
  onClose: () => void;
  onAdd: (
    name: string,
    phone: string,
    plan: string,
    planFee: number,
    admissionFee: number,
    initialPaid: number
  ) => void;
  defaultMonthlyFee?: number;
  defaultQuarterlyFee?: number;
  defaultAdmissionFee?: number;
}

export const AddMemberModal: React.FC<AddMemberModalProps> = ({
  visible,
  onClose,
  onAdd,
  defaultMonthlyFee = 500,
  defaultQuarterlyFee = 1400,
  defaultAdmissionFee = 800,
}) => {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [planType, setPlanType] = useState<'Monthly' | 'Quarterly'>('Monthly');
  const [admissionFeeStr, setAdmissionFeeStr] = useState(defaultAdmissionFee.toString());
  const [initialPaidStr, setInitialPaidStr] = useState('0');

  const currentPlanFee = planType === 'Monthly' ? defaultMonthlyFee : defaultQuarterlyFee;
  const planName = planType === 'Monthly' ? 'Monthly Plan' : 'Quarterly Plan';

  const handleSave = () => {
    if (!fullName.trim()) {
      Alert.alert('Missing Name', 'Please enter the member full name.');
      return;
    }

    // Phone validation: Optional, but if provided, must be 10 digits starting with 6,7,8,9
    if (phone.trim() && !isValidIndianPhone(phone.trim())) {
      Alert.alert(
        'Invalid Mobile Number',
        'Mobile number must be a 10-digit number starting with 6, 7, 8, or 9 (e.g. 9826012345).'
      );
      return;
    }

    const admissionFee = Number(admissionFeeStr) || 0;
    const initialPaid = Number(initialPaidStr) || 0;

    playTaptic('success');
    onAdd(
      fullName.trim(),
      phone.trim(),
      planName,
      currentPlanFee,
      admissionFee,
      initialPaid
    );

    // Reset fields
    setFullName('');
    setPhone('');
    setInitialPaidStr('0');
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={styles.iconCircle}>
                <UserPlus size={18} color="#007AFF" />
              </View>
              <Text style={styles.sheetTitle}>Add New Member</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={20} color="#64748B" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Full Name */}
            <Text style={styles.label}>FULL NAME *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Rahul Sharma"
              placeholderTextColor="#94A3B8"
              value={fullName}
              onChangeText={setFullName}
            />

            {/* Phone (Optional, but strictly validated if entered) */}
            <Text style={styles.label}>
              PHONE NUMBER <Text style={styles.optionalText}>(Optional)</Text>
            </Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 9826012345"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
              maxLength={10}
              value={phone}
              onChangeText={setPhone}
            />

            {/* Membership Plan Selection */}
            <Text style={styles.label}>SELECT MEMBERSHIP PLAN</Text>
            <View style={styles.planRow}>
              <ScalePressable
                style={[
                  styles.planCard,
                  planType === 'Monthly' && styles.planCardActive,
                ]}
                onPress={() => {
                  setPlanType('Monthly');
                }}
                haptic="selection"
              >
                <Text
                  style={[
                    styles.planCardTitle,
                    planType === 'Monthly' && styles.planCardTitleActive,
                  ]}
                >
                  Monthly
                </Text>
                <Text
                  style={[
                    styles.planCardFee,
                    planType === 'Monthly' && styles.planCardFeeActive,
                  ]}
                >
                  {formatRupees(defaultMonthlyFee)} / mo
                </Text>
              </ScalePressable>

              <ScalePressable
                style={[
                  styles.planCard,
                  planType === 'Quarterly' && styles.planCardActive,
                ]}
                onPress={() => {
                  setPlanType('Quarterly');
                }}
                haptic="selection"
              >
                <Text
                  style={[
                    styles.planCardTitle,
                    planType === 'Quarterly' && styles.planCardTitleActive,
                  ]}
                >
                  Quarterly
                </Text>
                <Text
                  style={[
                    styles.planCardFee,
                    planType === 'Quarterly' && styles.planCardFeeActive,
                  ]}
                >
                  {formatRupees(defaultQuarterlyFee)} / 3mo
                </Text>
              </ScalePressable>
            </View>

            {/* Admission Fee & Initial Payment */}
            <View style={styles.twoColRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>ADMISSION FEE (₹)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={admissionFeeStr}
                  onChangeText={setAdmissionFeeStr}
                  placeholder="800"
                  placeholderTextColor="#94A3B8"
                />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.label}>PAID TODAY (₹)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={initialPaidStr}
                  onChangeText={setInitialPaidStr}
                  placeholder="0"
                  placeholderTextColor="#94A3B8"
                />
              </View>
            </View>

            {/* Total Summary */}
            <View style={styles.summaryBox}>
              <Text style={styles.summaryText}>
                Total Due on Admission:{' '}
                <Text style={styles.summaryBold}>
                  {formatRupees(
                    Math.max(
                      0,
                      currentPlanFee + (Number(admissionFeeStr) || 0) - (Number(initialPaidStr) || 0)
                    )
                  )}
                </Text>
              </Text>
            </View>

            {/* Submit Button */}
            <ScalePressable style={styles.submitBtn} onPress={handleSave} haptic="success">
              <Check size={18} color="#FFFFFF" strokeWidth={2.5} />
              <Text style={styles.submitBtnText}>Create Member Pass</Text>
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
  optionalText: {
    fontWeight: '400',
    color: '#94A3B8',
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0F172A',
  },
  planRow: {
    flexDirection: 'row',
    gap: 12,
  },
  planCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 14,
  },
  planCardActive: {
    borderColor: '#007AFF',
    backgroundColor: '#EFF6FF',
  },
  planCardTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 4,
  },
  planCardTitleActive: {
    color: '#007AFF',
  },
  planCardFee: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  planCardFeeActive: {
    color: '#007AFF',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  },
  summaryBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 14,
    marginTop: 16,
    alignItems: 'center',
  },
  summaryText: {
    fontSize: 13,
    color: '#475569',
  },
  summaryBold: {
    fontWeight: '700',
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
    marginTop: 20,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
