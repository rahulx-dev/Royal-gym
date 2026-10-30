import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  CreditCard,
  Banknote,
  Share2,
  Calendar,
  CheckCircle2,
  Plus,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { formatRupees, getWhatsAppReceiptUrl } from '../../utils/format';
import { playTaptic } from '../../utils/haptics';
import { PaymentTransaction, PaymentMode } from '../../types';

export default function PaymentsScreen() {
  const { payments, members, settings, recordCustomPayment } = useGym();
  const [modeFilter, setModeFilter] = useState<'ALL' | PaymentMode>('ALL');
  const [isRecordOpen, setIsRecordOpen] = useState(false);

  const filteredPayments = useMemo(() => {
    if (modeFilter === 'ALL') return payments;
    return payments.filter((p) => p.mode === modeFilter);
  }, [payments, modeFilter]);

  const totalCollected = useMemo(() => {
    return filteredPayments.reduce((acc, curr) => acc + curr.amount, 0);
  }, [filteredPayments]);

  const handleShareReceipt = async (txn: PaymentTransaction) => {
    playTaptic('light');
    const member = members.find((m) => m.id === txn.memberId);
    const receiptData = {
      receiptNumber: txn.receiptNumber,
      date: txn.dateStr,
      time: txn.time,
      memberName: txn.memberName,
      phone: txn.memberPhone,
      memberId: txn.memberId,
      amount: txn.amount,
      mode: txn.mode,
      plan: member?.plan || 'Monthly Plan',
      gymName: settings.gymName,
      location: settings.location,
      remainingDue: txn.remainingBalance || 0,
    };

    const url = getWhatsAppReceiptUrl(receiptData);
    try {
      await Linking.openURL(url);
    } catch {
      // Fallback
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Payments</Text>
          <Text style={styles.headerSubtitle}>
            {filteredPayments.length} transactions recorded
          </Text>
        </View>
        <TouchableOpacity
          style={styles.recordBtn}
          onPress={() => {
            playTaptic('light');
            setIsRecordOpen(true);
          }}
        >
          <Plus size={16} color="#FFFFFF" strokeWidth={2.5} />
          <Text style={styles.recordBtnText}>Record</Text>
        </TouchableOpacity>
      </View>

      {/* Summary Card */}
      <View style={styles.summaryCard}>
        <View>
          <Text style={styles.summaryLabel}>TOTAL COLLECTED</Text>
          <Text style={styles.summaryAmount}>{formatRupees(totalCollected)}</Text>
        </View>
        <View style={styles.modeSplit}>
          <View style={styles.modePill}>
            <CreditCard size={12} color="#007AFF" />
            <Text style={styles.modePillText}>
              UPI:{' '}
              {formatRupees(
                payments.filter((p) => p.mode === 'UPI').reduce((acc, c) => acc + c.amount, 0)
              )}
            </Text>
          </View>
          <View style={styles.modePill}>
            <Banknote size={12} color="#10B981" />
            <Text style={styles.modePillText}>
              Cash:{' '}
              {formatRupees(
                payments.filter((p) => p.mode === 'CASH').reduce((acc, c) => acc + c.amount, 0)
              )}
            </Text>
          </View>
        </View>
      </View>

      {/* Filter Chips */}
      <View style={styles.filtersRow}>
        <TouchableOpacity
          style={[styles.filterChip, modeFilter === 'ALL' && styles.filterChipActive]}
          onPress={() => {
            playTaptic('selection');
            setModeFilter('ALL');
          }}
        >
          <Text style={[styles.filterChipText, modeFilter === 'ALL' && styles.filterChipTextActive]}>
            All
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterChip, modeFilter === 'UPI' && styles.filterChipActive]}
          onPress={() => {
            playTaptic('selection');
            setModeFilter('UPI');
          }}
        >
          <Text style={[styles.filterChipText, modeFilter === 'UPI' && styles.filterChipTextActive]}>
            UPI Payments
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterChip, modeFilter === 'CASH' && styles.filterChipActive]}
          onPress={() => {
            playTaptic('selection');
            setModeFilter('CASH');
          }}
        >
          <Text style={[styles.filterChipText, modeFilter === 'CASH' && styles.filterChipTextActive]}>
            Cash Desk
          </Text>
        </TouchableOpacity>
      </View>

      {/* Transactions List */}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
        {filteredPayments.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No payments found</Text>
            <Text style={styles.emptySubtitle}>Payments recorded will appear here chronologically.</Text>
          </View>
        ) : (
          filteredPayments.map((txn) => (
            <View key={txn.id} style={styles.txnCard}>
              <View style={styles.txnAvatar}>
                <Text style={styles.avatarText}>{txn.memberInitials}</Text>
              </View>

              <View style={styles.txnInfo}>
                <Text style={styles.txnName}>{txn.memberName}</Text>
                <Text style={styles.txnReceipt}>
                  {txn.receiptNumber} • {txn.dateStr} {txn.time}
                </Text>
                <View style={styles.modeTag}>
                  <Text style={styles.modeTagText}>{txn.mode}</Text>
                </View>
              </View>

              <View style={styles.txnRight}>
                <Text style={styles.txnAmount}>+{formatRupees(txn.amount)}</Text>
                {txn.memberPhone ? (
                  <TouchableOpacity
                    style={styles.shareBtn}
                    onPress={() => handleShareReceipt(txn)}
                  >
                    <Share2 size={13} color="#007AFF" />
                    <Text style={styles.shareBtnText}>Receipt</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Record Payment Sheet */}
      <RecordPaymentModal
        visible={isRecordOpen}
        onClose={() => setIsRecordOpen(false)}
        members={members}
        onRecord={(id, amt, m, note) => {
          recordCustomPayment(id, amt, m, note);
        }}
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
  recordBtn: {
    backgroundColor: '#007AFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
  },
  recordBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    marginHorizontal: 20,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 1,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 1,
    marginBottom: 4,
  },
  summaryAmount: {
    fontSize: 26,
    fontWeight: '800',
    color: '#10B981',
  },
  modeSplit: {
    gap: 6,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  filtersRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    marginBottom: 14,
    gap: 8,
  },
  filterChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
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
  txnCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  txnAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#10B981',
  },
  txnInfo: {
    flex: 1,
  },
  txnName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  txnReceipt: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 4,
  },
  modeTag: {
    backgroundColor: '#F1F5F9',
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  modeTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  txnRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  txnAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: '#10B981',
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  shareBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#007AFF',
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
