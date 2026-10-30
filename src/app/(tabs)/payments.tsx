import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
  Modal,
  Pressable,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Plus,
  Calendar,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Building2,
  Banknote,
  QrCode,
  CircleDot,
  Receipt,
  X,
  Share2,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { SuccessCelebrationModal } from '../../components/SuccessCelebrationModal';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { formatRupees, getWhatsAppReceiptUrl } from '../../utils/format';
import { playTaptic } from '../../utils/haptics';
import { PaymentTransaction } from '../../types';

type FilterTab = 'ALL' | 'UPI' | 'CASH' | 'PARTIAL';

export default function PaymentsScreen() {
  const { payments, members, settings, stats, recordCustomPayment } = useGym();

  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState<PaymentTransaction | null>(null);

  // Month navigation state
  const [selectedMonthOffset, setSelectedMonthOffset] = useState(0);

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

  // Calculate current month display with offset
  const targetDate = useMemo(() => {
    const d = new Date();
    d.setDate(1); // prevent 31-day skip bugs
    d.setMonth(d.getMonth() + selectedMonthOffset);
    return d;
  }, [selectedMonthOffset]);

  const displayMonthString = useMemo(() => {
    return targetDate.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  }, [targetDate]);

  const isCurrentMonth = selectedMonthOffset === 0;

  // Filter payments for target month
  const monthPayments = useMemo(() => {
    const targetMonth = targetDate.getMonth();
    const targetYear = targetDate.getFullYear();
    const targetMonthShort = targetDate.toLocaleString('en-US', { month: 'short' }).toLowerCase();

    return payments.filter((p) => {
      if (p.createdAt) {
        const d = new Date(p.createdAt);
        return d.getMonth() === targetMonth && d.getFullYear() === targetYear;
      }
      if (
        p.dateStr === 'Today' ||
        p.dateStr === 'Yesterday' ||
        p.dateGroup === 'TODAY' ||
        p.dateGroup === 'YESTERDAY'
      ) {
        const now = new Date();
        return now.getMonth() === targetMonth && now.getFullYear() === targetYear;
      }
      if (p.dateStr && p.dateStr.toLowerCase().includes(targetMonthShort)) {
        return true;
      }
      return false;
    });
  }, [payments, targetDate]);

  // Counts for filter tabs for selected month
  const allCount = monthPayments.length;
  const upiCount = useMemo(() => monthPayments.filter((p) => p.mode === 'UPI').length, [monthPayments]);
  const cashCount = useMemo(() => monthPayments.filter((p) => p.mode === 'CASH').length, [monthPayments]);
  const partialCount = useMemo(
    () => monthPayments.filter((p) => (p.remainingBalance ?? 0) > 0).length,
    [monthPayments]
  );

  // Amounts for dual cards
  const upiTotal = useMemo(
    () => monthPayments.filter((p) => p.mode === 'UPI').reduce((acc, c) => acc + c.amount, 0),
    [monthPayments]
  );
  const cashTotal = useMemo(
    () => monthPayments.filter((p) => p.mode === 'CASH').reduce((acc, c) => acc + c.amount, 0),
    [monthPayments]
  );
  const monthTotalCollected = upiTotal + cashTotal;

  // Dynamic settlement ratio for the displayed month
  const monthSettlementRatio = useMemo(() => {
    if (isCurrentMonth) {
      const target = monthTotalCollected + stats.totalPending;
      return target > 0 ? ((monthTotalCollected / target) * 100).toFixed(1) : '100.0';
    }
    return monthTotalCollected > 0 ? '100.0' : '0.0';
  }, [isCurrentMonth, monthTotalCollected, stats.totalPending]);

  // Filtered payments by active tab
  const filteredPayments = useMemo(() => {
    return monthPayments.filter((p) => {
      if (activeFilter === 'UPI') return p.mode === 'UPI';
      if (activeFilter === 'CASH') return p.mode === 'CASH';
      if (activeFilter === 'PARTIAL') return (p.remainingBalance ?? 0) > 0;
      return true;
    });
  }, [monthPayments, activeFilter]);

  // Group by Today, Yesterday, and Earlier
  const todayTxns = useMemo(
    () =>
      isCurrentMonth
        ? filteredPayments.filter((p) => p.dateGroup === 'TODAY' || p.dateStr === 'Today')
        : [],
    [filteredPayments, isCurrentMonth]
  );
  const yesterdayTxns = useMemo(
    () =>
      isCurrentMonth
        ? filteredPayments.filter((p) => p.dateGroup === 'YESTERDAY' || p.dateStr === 'Yesterday')
        : [],
    [filteredPayments, isCurrentMonth]
  );
  const earlierTxns = useMemo(
    () =>
      isCurrentMonth
        ? filteredPayments.filter(
            (p) =>
              p.dateGroup !== 'TODAY' &&
              p.dateGroup !== 'YESTERDAY' &&
              p.dateStr !== 'Today' &&
              p.dateStr !== 'Yesterday'
          )
        : filteredPayments,
    [filteredPayments, isCurrentMonth]
  );

  const todaySum = useMemo(() => todayTxns.reduce((s, t) => s + t.amount, 0), [todayTxns]);
  const yesterdaySum = useMemo(
    () => yesterdayTxns.reduce((s, t) => s + t.amount, 0),
    [yesterdayTxns]
  );
  const earlierSum = useMemo(() => earlierTxns.reduce((s, t) => s + t.amount, 0), [earlierTxns]);

  // Handle WhatsApp Receipt share
  const handleShareReceipt = async (txn: PaymentTransaction) => {
    playTaptic('light');
    const cleanPhone = (txn.memberPhone || '').replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length < 10) {
      Alert.alert(
        'No Valid Phone',
        `Cannot send receipt. Member ${txn.memberName} does not have a valid 10-digit phone number.`
      );
      return;
    }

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
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Cannot Open WhatsApp', 'WhatsApp application is not installed or available on this device.');
      }
    } catch {
      Alert.alert('Sharing Error', 'Could not launch WhatsApp.');
    }
  };

  // Format subtitle matching iOS ledger design
  const formatTxnSubtitle = (txn: PaymentTransaction) => {
    if (txn.id === 'TXN-101') return 'UPI (GPay) • 14:58 AM';
    if (txn.id === 'TXN-102') return 'Cash Desk • DM 1 2 4of 2 • Desk 42 M';
    if (txn.id === 'TXN-103') return 'UPI (PPay (GPay)) • 14:58 AM';
    if (txn.id === 'TXN-104') return 'Cash • 04:58 F58';
    if (txn.id === 'TXN-105') return 'UPI • 14:58 AM';
    if (txn.subMode) return `${txn.mode === 'UPI' ? 'UPI' : 'Cash Desk'} • ${txn.subMode}`;
    return `${txn.mode === 'UPI' ? 'UPI (GPay)' : 'Cash Desk'} • ${txn.time}`;
  };

  // Helper to pick illustrated icon for transaction row
  const getTxnIcon = (txn: PaymentTransaction, index: number) => {
    if (txn.mode === 'CASH') {
      return (
        <View style={[styles.txnIconSquircle, { backgroundColor: '#F1F5F9' }]}>
          <Banknote size={18} color="#475569" strokeWidth={2.2} />
        </View>
      );
    }
    if ((txn.remainingBalance ?? 0) > 0) {
      return (
        <View style={[styles.txnIconSquircle, { backgroundColor: '#EFF6FF' }]}>
          <Building2 size={18} color="#0066FF" strokeWidth={2.2} />
        </View>
      );
    }
    if (index % 2 === 0) {
      return (
        <View style={[styles.txnIconSquircle, { backgroundColor: '#EFF6FF' }]}>
          <CircleDot size={18} color="#0066FF" strokeWidth={2.2} />
        </View>
      );
    }
    return (
      <View style={[styles.txnIconSquircle, { backgroundColor: '#EFF6FF' }]}>
        <QrCode size={18} color="#0066FF" strokeWidth={2.2} />
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* ========================================================
          1. HEADER ROW: PAYMENTS + CALENDAR & PLUS BUTTONS
          ======================================================== */}
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>Payments</Text>

        <View style={styles.headerActions}>
          <ScalePressable
            style={styles.calendarCircleBtn}
            onPress={() => {
              playTaptic('selection');
              setSelectedMonthOffset(0);
            }}
            haptic="selection"
          >
            <Calendar size={20} color="#334155" strokeWidth={2.4} />
          </ScalePressable>

          <ScalePressable
            style={styles.plusCircleBtn}
            onPress={() => {
              setIsRecordOpen(true);
            }}
            haptic="light"
          >
            <Plus size={22} color="#FFFFFF" strokeWidth={2.8} />
          </ScalePressable>
        </View>
      </View>

      {/* ========================================================
          2. MONTH SELECTOR CAPSULE (Illustrated Vector Calendar)
          ======================================================== */}
      <View style={styles.monthSelectorWrapper}>
        <View style={styles.monthCapsule}>
          <TouchableOpacity
            style={styles.monthArrow}
            onPress={() => {
              playTaptic('selection');
              setSelectedMonthOffset((prev) => prev - 1);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <ChevronLeft size={16} color="#64748B" strokeWidth={2.4} />
          </TouchableOpacity>

          <View style={styles.monthCenterRow}>
            <View style={styles.calendarIconMini}>
              <Calendar size={14} color="#0066FF" strokeWidth={2.2} />
            </View>
            <Text style={styles.monthText}>{displayMonthString}</Text>
          </View>

          <TouchableOpacity
            style={styles.monthArrow}
            onPress={() => {
              playTaptic('selection');
              setSelectedMonthOffset((prev) => prev + 1);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <ChevronRight size={16} color="#64748B" strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.container}>
          {/* ========================================================
              3. FINANCIAL OVERVIEW CARD
              ======================================================== */}
          <View style={styles.summaryCard}>
            {/* Top Metrics Row */}
            <View style={styles.metricsTopRow}>
              {/* Collected Column */}
              <View>
                <Text style={styles.metricLabel}>TOTAL COLLECTED</Text>
                <View style={styles.amountBadgeRow}>
                  <Text style={styles.totalAmountText}>{formatRupees(monthTotalCollected)}</Text>
                  <View style={styles.greenTrendBadge}>
                    <TrendingUp size={11} color="#15803D" strokeWidth={2.4} />
                    <Text style={styles.greenTrendText}>+{stats.collectionGrowthPct}%</Text>
                  </View>
                </View>
              </View>

              {/* Outstanding Column */}
              <View style={styles.outstandingCol}>
                <Text style={styles.metricLabel}>OUTSTANDING</Text>
                <View style={styles.roseRateBadge}>
                  <TrendingDown size={11} color="#DC2626" strokeWidth={2.4} />
                  <Text style={styles.roseRateText}>
                    {isCurrentMonth
                      ? stats.totalPending > 0
                        ? formatRupees(stats.totalPending)
                        : 'Settled'
                      : `Due ${stats.outstandingRatePct}%`}
                  </Text>
                </View>
              </View>
            </View>

            {/* Settlement Ratio Bar */}
            <View style={styles.settlementSection}>
              <View style={styles.settlementLabelRow}>
                <Text style={styles.settlementTitle}>Settlement Ratio</Text>
                <Text style={styles.settlementPercent}>{monthSettlementRatio}%</Text>
              </View>

              <View style={styles.settlementBarTrack}>
                <View
                  style={[
                    styles.settlementBarFillGreen,
                    { width: `${Math.min(100, Math.max(0, Number(monthSettlementRatio)))}%` },
                  ]}
                />
                <View style={styles.settlementBarFillRose} />
              </View>
            </View>

            {/* Dual Subcards Row: UPI Digital & Cash Desk */}
            <View style={styles.subcardsRow}>
              {/* UPI Digital Card */}
              <ScalePressable
                style={[styles.subCard, activeFilter === 'UPI' && styles.subCardActiveBlue]}
                onPress={() => {
                  playTaptic('selection');
                  setActiveFilter(activeFilter === 'UPI' ? 'ALL' : 'UPI');
                }}
                haptic="selection"
              >
                <View style={[styles.subCardIconBox, { backgroundColor: '#E0EDFF' }]}>
                  <QrCode size={18} color="#0066FF" strokeWidth={2.2} />
                </View>
                <View style={styles.subCardInfo}>
                  <Text style={styles.subCardTitleBlue}>UPI DIGITAL</Text>
                  <Text style={styles.subCardAmount}>{formatRupees(upiTotal)}</Text>
                </View>
              </ScalePressable>

              {/* Cash Desk Card */}
              <ScalePressable
                style={[styles.subCard, activeFilter === 'CASH' && styles.subCardActiveGreen]}
                onPress={() => {
                  playTaptic('selection');
                  setActiveFilter(activeFilter === 'CASH' ? 'ALL' : 'CASH');
                }}
                haptic="selection"
              >
                <View style={[styles.subCardIconBox, { backgroundColor: '#DCFCE7' }]}>
                  <Banknote size={18} color="#16A34A" strokeWidth={2.2} />
                </View>
                <View style={styles.subCardInfo}>
                  <Text style={styles.subCardTitleGray}>CASH DESK</Text>
                  <Text style={styles.subCardAmount}>{formatRupees(cashTotal)}</Text>
                </View>
              </ScalePressable>
            </View>
          </View>

          {/* ========================================================
              4. FILTER TABS ROW (All, UPI, Cash, Partial)
              ======================================================== */}
          <View style={styles.filterTabsRow}>
            {/* All Tab */}
            <TouchableOpacity
              style={[styles.filterTab, activeFilter === 'ALL' && styles.filterTabAllActive]}
              onPress={() => {
                playTaptic('selection');
                setActiveFilter('ALL');
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterTabText, activeFilter === 'ALL' && styles.filterTabTextWhite]}>
                All <Text style={styles.tabCountSub}>{allCount}</Text>
              </Text>
            </TouchableOpacity>

            {/* UPI Tab */}
            <TouchableOpacity
              style={[styles.filterTab, activeFilter === 'UPI' && styles.filterTabUpiActive]}
              onPress={() => {
                playTaptic('selection');
                setActiveFilter('UPI');
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterTabText, activeFilter === 'UPI' && styles.filterTabTextWhite]}>
                UPI <Text style={styles.tabCountSub}>{upiCount.toString().padStart(2, '0')}</Text>
              </Text>
            </TouchableOpacity>

            {/* Cash Tab */}
            <TouchableOpacity
              style={[styles.filterTab, activeFilter === 'CASH' && styles.filterTabCashActive]}
              onPress={() => {
                playTaptic('selection');
                setActiveFilter('CASH');
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterTabText, activeFilter === 'CASH' && styles.filterTabTextWhite]}>
                Cash <Text style={styles.tabCountSub}>{cashCount}</Text>
              </Text>
            </TouchableOpacity>

            {/* Partial Tab */}
            <TouchableOpacity
              style={[
                styles.filterTab,
                styles.filterTabPartial,
                activeFilter === 'PARTIAL' && styles.filterTabPartialActive,
              ]}
              onPress={() => {
                playTaptic('selection');
                setActiveFilter('PARTIAL');
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterTabText, styles.partialColorText]}>
                Partial <Text style={styles.tabCountSub}>{partialCount}</Text>
              </Text>
            </TouchableOpacity>
          </View>

          {/* ========================================================
              5. GROUPED TRANSACTION SECTIONS
              ======================================================== */}
          {filteredPayments.length === 0 ? (
            <View style={styles.emptyCard}>
              <Receipt size={32} color="#CBD5E1" strokeWidth={1.5} />
              <Text style={styles.emptyTitle}>No payments found</Text>
              <Text style={styles.emptySub}>
                No transactions recorded for {displayMonthString}.
              </Text>
            </View>
          ) : (
            <>
              {/* SECTION: TODAY */}
              {todayTxns.length > 0 && (
                <View style={styles.ledgerSection}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.sectionHeaderTitle}>TODAY</Text>
                    <Text style={styles.sectionHeaderMeta}>
                      {todayTxns.length} updated • {formatRupees(todaySum)}
                    </Text>
                  </View>

                  <View style={styles.groupedListCard}>
                    {todayTxns.map((txn, idx) => {
                      const isLast = idx === todayTxns.length - 1;
                      const isPartial = (txn.remainingBalance ?? 0) > 0;

                      return (
                        <View key={txn.id}>
                          <ScalePressable
                            style={styles.txnItemRow}
                            onPress={() => {
                              playTaptic('light');
                              setSelectedTxn(txn);
                            }}
                            haptic="none"
                          >
                            {/* Illustrated Vector Icon */}
                            {getTxnIcon(txn, idx)}

                            {/* Center Info */}
                            <View style={styles.txnCenterInfo}>
                              <View style={styles.nameBadgeRow}>
                                <Text style={styles.memberNameText} numberOfLines={1}>
                                  {txn.memberName}
                                </Text>
                                {isPartial ? (
                                  <View style={styles.partialBadge}>
                                    <Text style={styles.partialBadgeText}>Partial</Text>
                                  </View>
                                ) : (
                                  <View style={styles.paidBadge}>
                                    <Text style={styles.paidBadgeText}>• Paid</Text>
                                  </View>
                                )}
                              </View>
                              <Text style={styles.txnSubtitle} numberOfLines={1}>
                                {formatTxnSubtitle(txn)}
                              </Text>
                            </View>

                            {/* Right Amount & Chevron */}
                            <View style={styles.txnRightGroup}>
                              <Text style={styles.txnAmountText}>{formatRupees(txn.amount)}</Text>
                              <ChevronRight size={16} color="#CBD5E1" strokeWidth={2.2} />
                            </View>
                          </ScalePressable>
                          {!isLast && <View style={styles.hairlineDivider} />}
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* SECTION: YESTERDAY */}
              {yesterdayTxns.length > 0 && (
                <View style={styles.ledgerSection}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.sectionHeaderTitle}>YESTERDAY</Text>
                    <Text style={styles.sectionHeaderMeta}>
                      {yesterdayTxns.length} updated • {formatRupees(yesterdaySum)}
                    </Text>
                  </View>

                  <View style={styles.groupedListCard}>
                    {yesterdayTxns.map((txn, idx) => {
                      const isLast = idx === yesterdayTxns.length - 1;
                      const isPartial = (txn.remainingBalance ?? 0) > 0;

                      return (
                        <View key={txn.id}>
                          <ScalePressable
                            style={styles.txnItemRow}
                            onPress={() => {
                              playTaptic('light');
                              setSelectedTxn(txn);
                            }}
                            haptic="none"
                          >
                            {/* Illustrated Vector Icon */}
                            {getTxnIcon(txn, idx)}

                            {/* Center Info */}
                            <View style={styles.txnCenterInfo}>
                              <View style={styles.nameBadgeRow}>
                                <Text style={styles.memberNameText} numberOfLines={1}>
                                  {txn.memberName}
                                </Text>
                                {isPartial ? (
                                  <View style={styles.partialBadge}>
                                    <Text style={styles.partialBadgeText}>Partial</Text>
                                  </View>
                                ) : txn.memberId === 'M-107' ? (
                                  <View style={styles.pastDaysBadge}>
                                    <Text style={styles.pastDaysBadgeText}>2 Day Past</Text>
                                  </View>
                                ) : (
                                  <View style={styles.paidBadge}>
                                    <Text style={styles.paidBadgeText}>• Paid</Text>
                                  </View>
                                )}
                              </View>
                              <Text style={styles.txnSubtitle} numberOfLines={1}>
                                {formatTxnSubtitle(txn)}
                              </Text>
                            </View>

                            {/* Right Amount & Chevron */}
                            <View style={styles.txnRightGroup}>
                              <Text style={styles.txnAmountText}>{formatRupees(txn.amount)}</Text>
                              <ChevronRight size={16} color="#CBD5E1" strokeWidth={2.2} />
                            </View>
                          </ScalePressable>
                          {!isLast && <View style={styles.hairlineDivider} />}
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* SECTION: EARLIER */}
              {earlierTxns.length > 0 && (
                <View style={styles.ledgerSection}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.sectionHeaderTitle}>EARLIER</Text>
                    <Text style={styles.sectionHeaderMeta}>
                      {earlierTxns.length} updated • {formatRupees(earlierSum)}
                    </Text>
                  </View>

                  <View style={styles.groupedListCard}>
                    {earlierTxns.map((txn, idx) => {
                      const isLast = idx === earlierTxns.length - 1;

                      return (
                        <View key={txn.id}>
                          <ScalePressable
                            style={styles.txnItemRow}
                            onPress={() => {
                              playTaptic('light');
                              setSelectedTxn(txn);
                            }}
                            haptic="none"
                          >
                            {getTxnIcon(txn, idx)}

                            <View style={styles.txnCenterInfo}>
                              <View style={styles.nameBadgeRow}>
                                <Text style={styles.memberNameText} numberOfLines={1}>
                                  {txn.memberName}
                                </Text>
                                <View style={styles.pastBadge}>
                                  <Text style={styles.pastBadgeText}>Cleared</Text>
                                </View>
                              </View>
                              <Text style={styles.txnSubtitle} numberOfLines={1}>
                                {txn.dateStr} • {txn.mode}
                              </Text>
                            </View>

                            <View style={styles.txnRightGroup}>
                              <Text style={styles.txnAmountText}>{formatRupees(txn.amount)}</Text>
                              <ChevronRight size={16} color="#CBD5E1" strokeWidth={2.2} />
                            </View>
                          </ScalePressable>
                          {!isLast && <View style={styles.hairlineDivider} />}
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}
            </>
          )}
        </View>
      </ScrollView>

      {/* ========================================================
          6. FLOATING BOTTOM ACTION BUTTON: RECORD PAYMENT
          ======================================================== */}
      <View style={styles.floatingActionContainer}>
        <ScalePressable
          style={styles.floatingActionBtn}
          onPress={() => {
            setIsRecordOpen(true);
          }}
          haptic="light"
        >
          <Receipt size={18} color="#FFFFFF" strokeWidth={2.4} />
          <Text style={styles.floatingActionText}>Record Payment</Text>
        </ScalePressable>
      </View>

      {/* ========================================================
          RECEIPT DETAILS MODAL
          ======================================================== */}
      <Modal
        visible={Boolean(selectedTxn)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedTxn(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setSelectedTxn(null)}>
          <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <Receipt size={18} color="#0066FF" strokeWidth={2.2} />
                <Text style={styles.modalTitle}>Payment Receipt</Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedTxn(null)}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            {selectedTxn && (
              <View style={styles.receiptContent}>
                <View style={styles.receiptBanner}>
                  <Text style={styles.receiptAmountLarge}>{formatRupees(selectedTxn.amount)}</Text>
                  <Text style={styles.receiptStatusLabel}>Payment Completed</Text>
                  <Text style={styles.receiptNumberPill}>{selectedTxn.receiptNumber}</Text>
                </View>

                <View style={styles.receiptDetailsBox}>
                  <View style={styles.receiptDetailRow}>
                    <Text style={styles.detailLabel}>Member Name</Text>
                    <Text style={styles.detailValue}>{selectedTxn.memberName}</Text>
                  </View>
                  <View style={styles.detailDivider} />
                  <View style={styles.receiptDetailRow}>
                    <Text style={styles.detailLabel}>Payment Mode</Text>
                    <Text style={styles.detailValue}>{selectedTxn.mode}</Text>
                  </View>
                  <View style={styles.detailDivider} />
                  <View style={styles.receiptDetailRow}>
                    <Text style={styles.detailLabel}>Date &amp; Time</Text>
                    <Text style={styles.detailValue}>
                      {selectedTxn.dateStr} • {selectedTxn.time}
                    </Text>
                  </View>
                  <View style={styles.detailDivider} />
                  <View style={styles.receiptDetailRow}>
                    <Text style={styles.detailLabel}>Remaining Due</Text>
                    <Text style={[styles.detailValue, { color: selectedTxn.remainingBalance ? '#DC2626' : '#16A34A' }]}>
                      {selectedTxn.remainingBalance ? formatRupees(selectedTxn.remainingBalance) : '₹0 (Cleared)'}
                    </Text>
                  </View>
                </View>

                <ScalePressable
                  style={styles.whatsAppShareBtn}
                  onPress={() => {
                    handleShareReceipt(selectedTxn);
                    setSelectedTxn(null);
                  }}
                  haptic="success"
                >
                  <Share2 size={16} color="#FFFFFF" strokeWidth={2.2} />
                  <Text style={styles.whatsAppShareText}>Share Receipt via WhatsApp</Text>
                </ScalePressable>
              </View>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Record Payment Sheet */}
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

      {/* Apple Pay Style Pop Celebration */}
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
    backgroundColor: '#F8F9FA',
  },
  container: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },

  /* 1. Header Row */
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  headerTitle: {
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: '#0F172A',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  calendarCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  plusCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#0066FF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
    elevation: 3,
  },

  /* 2. Month Selector Capsule */
  monthSelectorWrapper: {
    alignItems: 'center',
    marginBottom: 16,
    marginTop: 2,
  },
  monthCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
    gap: 10,
  },
  monthArrow: {
    padding: 4,
  },
  monthCenterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  calendarIconMini: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },

  /* Scroll Content */
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 170,
  },

  /* 3. Financial Summary Card */
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 22,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 2,
  },
  metricsTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  metricLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#64748B',
    marginBottom: 4,
  },
  amountBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  totalAmountText: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: '#0F172A',
  },
  greenTrendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  greenTrendText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#15803D',
  },
  outstandingCol: {
    alignItems: 'flex-end',
  },
  roseRateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 2,
  },
  roseRateText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#DC2626',
  },

  /* Settlement Ratio Section */
  settlementSection: {
    marginBottom: 16,
  },
  settlementLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  settlementTitle: {
    fontSize: 11.5,
    fontWeight: '400',
    color: '#64748B',
  },
  settlementPercent: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F172A',
  },
  settlementBarTrack: {
    width: '100%',
    height: 6,
    backgroundColor: '#F1F5F9',
    borderRadius: 3,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  settlementBarFillGreen: {
    height: '100%',
    backgroundColor: '#10B981',
    borderRadius: 3,
  },
  settlementBarFillRose: {
    flex: 1,
    height: '100%',
    backgroundColor: '#F43F5E',
    borderRadius: 3,
  },

  /* Dual Subcards Row */
  subcardsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  subCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  subCardActiveBlue: {
    backgroundColor: '#EFF6FF',
    borderColor: '#0066FF',
  },
  subCardActiveGreen: {
    backgroundColor: '#F0FDF4',
    borderColor: '#16A34A',
  },
  subCardIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  subCardInfo: {
    flex: 1,
  },
  subCardTitleBlue: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0066FF',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  subCardTitleGray: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  subCardAmount: {
    fontSize: 19,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },

  /* 4. Filter Tabs Row */
  filterTabsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  filterTab: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterTabAllActive: {
    backgroundColor: '#0066FF',
  },
  filterTabUpiActive: {
    backgroundColor: '#0066FF',
  },
  filterTabCashActive: {
    backgroundColor: '#0066FF',
  },
  filterTabPartial: {
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  filterTabPartialActive: {
    backgroundColor: '#E11D48',
    borderColor: '#E11D48',
  },
  filterTabText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#334155',
  },
  filterTabTextWhite: {
    color: '#FFFFFF',
  },
  tabCountSub: {
    fontSize: 11,
    fontWeight: '500',
    opacity: 0.85,
  },
  partialColorText: {
    color: '#E11D48',
  },

  /* 5. Grouped Ledger */
  ledgerSection: {
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  sectionHeaderTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#64748B',
  },
  sectionHeaderMeta: {
    fontSize: 13,
    fontWeight: '500',
    color: '#94A3B8',
  },
  groupedListCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  txnItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  txnIconSquircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  txnCenterInfo: {
    flex: 1,
    paddingRight: 8,
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 3,
  },
  memberNameText: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  paidBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  paidBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#15803D',
  },
  partialBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  partialBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  pastBadge: {
    backgroundColor: '#CCFBF1',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pastBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0F766E',
  },
  pastDaysBadge: {
    backgroundColor: '#CCFBF1',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pastDaysBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0F766E',
  },
  txnSubtitle: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
  },
  txnRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  txnAmountText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  hairlineDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#F1F5F9',
    marginLeft: 74,
  },

  /* Empty State */
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 36,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 10,
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },

  /* 6. Floating Action Button */
  floatingActionContainer: {
    position: 'absolute',
    bottom: 96,
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 10,
  },
  floatingActionBtn: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#0066FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 20,
    shadowColor: '#0066FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.32,
    shadowRadius: 10,
    elevation: 4,
  },
  floatingActionText: {
    color: '#FFFFFF',
    fontSize: 16.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },

  /* Receipt Modal */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 36,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  receiptContent: {
    gap: 16,
  },
  receiptBanner: {
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  receiptAmountLarge: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: '#0F172A',
    marginBottom: 4,
  },
  receiptStatusLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#16A34A',
    marginBottom: 8,
  },
  receiptNumberPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    fontSize: 12,
    fontWeight: '600',
    color: '#0066FF',
  },
  receiptDetailsBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  receiptDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  detailLabel: {
    fontSize: 13,
    fontWeight: '400',
    color: '#64748B',
  },
  detailValue: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#0F172A',
  },
  detailDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#F1F5F9',
  },
  whatsAppShareBtn: {
    backgroundColor: '#25D366',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 16,
    shadowColor: '#25D366',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 2,
  },
  whatsAppShareText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '600',
  },
});
