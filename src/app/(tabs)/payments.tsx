import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Plus,
  Share2,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Receipt,
  CheckCircle2,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { SuccessCelebrationModal } from '../../components/SuccessCelebrationModal';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { formatRupees, getWhatsAppReceiptUrl } from '../../utils/format';
import { playTaptic } from '../../utils/haptics';
import { PaymentTransaction, PaymentMode } from '../../types';

export default function PaymentsScreen() {
  const { payments, members, settings, stats, recordCustomPayment } = useGym();
  const [modeFilter, setModeFilter] = useState<'ALL' | PaymentMode>('ALL');
  const [isRecordOpen, setIsRecordOpen] = useState(false);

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

  const filteredPayments = useMemo(() => {
    if (modeFilter === 'ALL') return payments;
    return payments.filter((p) => p.mode === modeFilter);
  }, [payments, modeFilter]);

  const totalCollected = useMemo(() => {
    return payments.reduce((acc, curr) => acc + curr.amount, 0);
  }, [payments]);

  const upiTotal = useMemo(() => {
    return payments.filter((p) => p.mode === 'UPI').reduce((acc, c) => acc + c.amount, 0);
  }, [payments]);

  const upiCount = useMemo(() => {
    return payments.filter((p) => p.mode === 'UPI').length;
  }, [payments]);

  const cashTotal = useMemo(() => {
    return payments.filter((p) => p.mode === 'CASH').reduce((acc, c) => acc + c.amount, 0);
  }, [payments]);

  const cashCount = useMemo(() => {
    return payments.filter((p) => p.mode === 'CASH').length;
  }, [payments]);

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

  const currentMonthDisplay = new Date().toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.screenWrapper}>
        {/* Month Selector Bar & Record Action */}
        <View style={styles.topBarRow}>
          <View style={styles.monthSelector}>
            <TouchableOpacity
              style={styles.arrowBtn}
              onPress={() => playTaptic('selection')}
            >
              <ChevronLeft size={16} color="#475569" strokeWidth={2.5} />
            </TouchableOpacity>
            <Text style={styles.monthDisplay}>{currentMonthDisplay}</Text>
            <TouchableOpacity
              style={styles.arrowBtn}
              onPress={() => playTaptic('selection')}
            >
              <ChevronRight size={16} color="#475569" strokeWidth={2.5} />
            </TouchableOpacity>
          </View>

          <ScalePressable
            style={styles.recordRoundBtn}
            onPress={() => {
              setIsRecordOpen(true);
            }}
            haptic="light"
          >
            <Plus size={18} color="#FFFFFF" strokeWidth={2.6} />
          </ScalePressable>
        </View>

        {/* Scrollable Container */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Financial Summary Card */}
          <View style={styles.financialCard}>
            <View style={styles.finTopRow}>
              {/* Total Collected */}
              <View>
                <Text style={styles.finLabel}>TOTAL COLLECTED</Text>
                <View style={styles.amountTrendRow}>
                  <Text style={styles.finAmount}>{formatRupees(totalCollected)}</Text>
                  <View style={styles.greenPill}>
                    <TrendingUp size={11} color="#16A34A" strokeWidth={2.5} />
                    <Text style={styles.greenPillText}>+10%</Text>
                  </View>
                </View>
              </View>

              {/* Outstanding */}
              <View style={styles.outstandingCol}>
                <Text style={styles.finLabel}>OUTSTANDING</Text>
                <View style={styles.rosePill}>
                  <Text style={styles.rosePillText}>
                    {formatRupees(stats.totalPending)} Due
                  </Text>
                </View>
              </View>
            </View>

            {/* Split Subcards (UPI vs Cash) */}
            <View style={styles.subcardsRow}>
              {/* UPI Subcard */}
              <ScalePressable
                style={[
                  styles.subCard,
                  modeFilter === 'UPI' && styles.subCardActiveUpi,
                ]}
                onPress={() => {
                  setModeFilter(modeFilter === 'UPI' ? 'ALL' : 'UPI');
                }}
                haptic="selection"
              >
                <Text style={styles.subCardLabel}>UPI</Text>
                <Text style={styles.subCardAmount}>{formatRupees(upiTotal)}</Text>
                <Text style={styles.subCardTxnCount}>{upiCount} txns</Text>
              </ScalePressable>

              {/* Cash Subcard */}
              <ScalePressable
                style={[
                  styles.subCard,
                  modeFilter === 'CASH' && styles.subCardActiveCash,
                ]}
                onPress={() => {
                  setModeFilter(modeFilter === 'CASH' ? 'ALL' : 'CASH');
                }}
                haptic="selection"
              >
                <Text style={styles.subCardLabel}>Cash</Text>
                <Text style={styles.subCardAmount}>{formatRupees(cashTotal)}</Text>
                <Text style={styles.subCardTxnCount}>{cashCount} txns</Text>
              </ScalePressable>
            </View>
          </View>

          {/* Transactions Header & Filter Pills */}
          <View style={styles.txnsHeaderRow}>
            <View>
              <Text style={styles.txnsTitle}>Transactions</Text>
              <Text style={styles.txnsSubtitle}>
                {filteredPayments.length} records found
              </Text>
            </View>

            <View style={styles.filterPillsGroup}>
              <TouchableOpacity
                style={[styles.filterPill, modeFilter === 'ALL' && styles.filterPillActive]}
                onPress={() => {
                  playTaptic('selection');
                  setModeFilter('ALL');
                }}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    modeFilter === 'ALL' && styles.filterPillTextActive,
                  ]}
                >
                  All
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.filterPill, modeFilter === 'UPI' && styles.filterPillActive]}
                onPress={() => {
                  playTaptic('selection');
                  setModeFilter('UPI');
                }}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    modeFilter === 'UPI' && styles.filterPillTextActive,
                  ]}
                >
                  UPI
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.filterPill, modeFilter === 'CASH' && styles.filterPillActive]}
                onPress={() => {
                  playTaptic('selection');
                  setModeFilter('CASH');
                }}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    modeFilter === 'CASH' && styles.filterPillTextActive,
                  ]}
                >
                  Cash
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Transactions Grouped Card */}
          {filteredPayments.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Receipt size={32} color="#CBD5E1" strokeWidth={1.5} />
              <Text style={styles.emptyTitle}>No transactions recorded</Text>
              <Text style={styles.emptySubtitle}>
                Payments will automatically appear here once recorded.
              </Text>
            </View>
          ) : (
            <View style={styles.txnsGroupedCard}>
              {filteredPayments.map((txn, index) => {
                const isLast = index === filteredPayments.length - 1;

                return (
                  <View key={txn.id}>
                    <View style={styles.txnRow}>
                      {/* Left: Mode Badge */}
                      <View
                        style={[
                          styles.modeIconCircle,
                          txn.mode === 'UPI' ? styles.upiCircle : styles.cashCircle,
                        ]}
                      >
                        <CheckCircle2
                          size={16}
                          color={txn.mode === 'UPI' ? '#0066FF' : '#16A34A'}
                          strokeWidth={2.5}
                        />
                      </View>

                      {/* Middle: Details */}
                      <View style={styles.txnDetails}>
                        <Text style={styles.txnMemberName} numberOfLines={1}>
                          {txn.memberName}
                        </Text>
                        <View style={styles.txnMetaRow}>
                          <Text style={styles.txnDateText}>
                            {txn.dateStr} • {txn.time}
                          </Text>
                          <View style={styles.receiptPill}>
                            <Text style={styles.receiptPillText}>{txn.receiptNumber}</Text>
                          </View>
                        </View>
                      </View>

                      {/* Right: Amount & Share Receipt */}
                      <View style={styles.txnRight}>
                        <Text style={styles.txnAmount}>+{formatRupees(txn.amount)}</Text>
                        <ScalePressable
                          style={styles.shareReceiptBtn}
                          onPress={() => handleShareReceipt(txn)}
                          haptic="light"
                        >
                          <Share2 size={13} color="#0066FF" strokeWidth={2.2} />
                          <Text style={styles.shareText}>Receipt</Text>
                        </ScalePressable>
                      </View>
                    </View>
                    {!isLast && <View style={styles.rowDivider} />}
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      </View>

      <RecordPaymentModal
        visible={isRecordOpen}
        onClose={() => setIsRecordOpen(false)}
        members={members}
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

  /* Top Bar Month Selector */
  topBarRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
  },
  monthSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  arrowBtn: {
    padding: 4,
  },
  monthDisplay: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#0F172A',
    paddingHorizontal: 8,
  },
  recordRoundBtn: {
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

  /* Scroll Content */
  scrollContent: {
    paddingBottom: 96,
  },

  /* Financial Summary Card */
  financialCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(241, 245, 249, 0.9)',
    shadowColor: '#94A3B8',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  finTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  finLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.6,
    color: '#64748B',
    marginBottom: 4,
  },
  amountTrendRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  finAmount: {
    fontSize: 26,
    fontWeight: '600',
    letterSpacing: -0.4,
    color: '#0F172A',
  },
  greenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
  },
  greenPillText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#16A34A',
  },
  outstandingCol: {
    alignItems: 'flex-end',
  },
  rosePill: {
    backgroundColor: '#FDECEB',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    marginTop: 2,
  },
  rosePillText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#D93025',
  },

  /* Split Subcards */
  subcardsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  subCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  subCardActiveUpi: {
    borderColor: '#0066FF',
    backgroundColor: '#EFF6FF',
  },
  subCardActiveCash: {
    borderColor: '#16A34A',
    backgroundColor: '#F0FDF4',
  },
  subCardLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 2,
  },
  subCardAmount: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  subCardTxnCount: {
    fontSize: 11,
    fontWeight: '500',
    color: '#94A3B8',
  },

  /* Transactions Section */
  txnsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  txnsTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#0F172A',
  },
  txnsSubtitle: {
    fontSize: 12,
    color: '#8E8E93',
  },
  filterPillsGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#EAEAEE',
  },
  filterPillActive: {
    backgroundColor: '#007AFF',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#636366',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },

  /* Grouped Transactions Card */
  txnsGroupedCard: {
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
  txnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#F1F5F9',
    marginLeft: 62,
  },
  modeIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  upiCircle: {
    backgroundColor: '#EFF6FF',
  },
  cashCircle: {
    backgroundColor: '#ECFDF5',
  },
  txnDetails: {
    flex: 1,
    paddingRight: 8,
  },
  txnMemberName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 2,
  },
  txnMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  txnDateText: {
    fontSize: 11,
    color: '#8E8E93',
  },
  receiptPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  receiptPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
  },
  txnRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  txnAmount: {
    fontSize: 15,
    fontWeight: '700',
    color: '#16A34A',
  },
  shareReceiptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  shareText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0066FF',
  },

  /* Empty state */
  emptyContainer: {
    padding: 36,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1C1C1E',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#8E8E93',
    textAlign: 'center',
  },
});
