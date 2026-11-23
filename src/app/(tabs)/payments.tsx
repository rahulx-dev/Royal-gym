import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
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
  FileDown,
} from 'lucide-react-native';
import { useGym, parsePaymentDate } from '../../context/GymContext';
import { useRoyalAlert } from '../../context/AlertContext';
import { generateAndShareMonthlyStatementPdf } from '../../services/pdfService';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { ReceiptSlipModal } from '../../components/ReceiptSlipModal';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { formatRupees, formatFullDate, formatMonthYearPeriod, toLocalISODate } from '../../utils/format';
import { parseFlexibleDate } from '../../utils/migrations';
import { playTaptic } from '../../utils/haptics';
import { PaymentTransaction, PaymentReceipt } from '../../types';
import { styles } from './payments.styles';

type FilterTab = 'ALL' | 'UPI' | 'CASH' | 'PARTIAL';

/**
 * Safely resolves a member's joining month as ISO 'YYYY-MM'
 * instead of slicing human-readable 'DD MMM YYYY' strings.
 */
function getMemberJoinMonthIso(m: { billingStartDate?: string; joinedDate?: string }): string {
  if (m.billingStartDate && /^\d{4}-\d{2}/.test(m.billingStartDate)) {
    return m.billingStartDate.slice(0, 7);
  }
  if (m.joinedDate) {
    const parsed = parseFlexibleDate(m.joinedDate);
    if (!isNaN(parsed.getTime())) {
      const iso = toLocalISODate(parsed);
      if (iso) return iso.slice(0, 7);
    }
  }
  return '1970-01';
}

/**
 * Dynamically resolves whether a transaction belongs to TODAY, YESTERDAY, or EARLIER
 * based on its parsed timestamp rather than relying on static `dateGroup: 'TODAY'`
 * persisted at creation time.
 */
function resolveDynamicDateBucket(
  txn: PaymentTransaction,
  todayIso: string,
  yesterdayIso: string
): 'TODAY' | 'YESTERDAY' | 'EARLIER' {
  const parsed = parsePaymentDate(txn);
  if (parsed.confidence !== 'unknown') {
    const txnIso = toLocalISODate(parsed.date);
    if (txnIso === todayIso) return 'TODAY';
    if (txnIso === yesterdayIso) return 'YESTERDAY';
    return 'EARLIER';
  }

  // Fallback for unparseable legacy records
  if (txn.dateStr === 'Today' || txn.dateGroup === 'TODAY') return 'TODAY';
  if (txn.dateStr === 'Yesterday' || txn.dateGroup === 'YESTERDAY') return 'YESTERDAY';
  return 'EARLIER';
}

export default function PaymentsScreen() {
  const { payments, members, settings, stats, recordCustomPayment } = useGym();
  const { showAlert } = useRoyalAlert();

  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState<PaymentTransaction | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Month navigation state
  const [selectedMonthOffset, setSelectedMonthOffset] = useState(0);

  const [activeReceiptSlip, setActiveReceiptSlip] = useState<PaymentReceipt | null>(null);

  // Calculate current month display with offset
  const targetDate = useMemo(() => {
    const d = new Date();
    d.setDate(1); // prevent 31-day skip bugs
    d.setMonth(d.getMonth() + selectedMonthOffset);
    return d;
  }, [selectedMonthOffset]);

  const displayMonthString = useMemo(() => {
    return formatMonthYearPeriod(targetDate);
  }, [targetDate]);

  const isCurrentMonth = selectedMonthOffset === 0;

  // Filter all transactions for target month (including Refunded for ledger visibility)
  const allMonthTxns = useMemo(() => {
    const targetMonth = targetDate.getMonth();
    const targetYear = targetDate.getFullYear();

    return payments.filter((p) => {
      const parsed = parsePaymentDate(p);
      if (parsed.confidence === 'unknown') return false;
      return parsed.date.getMonth() === targetMonth && parsed.date.getFullYear() === targetYear;
    });
  }, [payments, targetDate]);

  // Completed payments used for revenue calculations and sums
  const monthPayments = useMemo(() => {
    return allMonthTxns.filter(
      (p) => (!p.status || p.status === 'Completed') && p.subMode !== 'Advance Credit'
    );
  }, [allMonthTxns]);

  // Counts for filter tabs for selected month
  const allCount = allMonthTxns.length;
  const upiCount = useMemo(
    () => monthPayments.filter((p) => p.mode === 'UPI').length,
    [monthPayments]
  );
  const cashCount = useMemo(
    () => monthPayments.filter((p) => p.mode === 'CASH').length,
    [monthPayments]
  );
  const partialCount = useMemo(
    () => allMonthTxns.filter((p) => p.status !== 'Refunded' && (p.remainingBalance ?? 0) > 0).length,
    [allMonthTxns]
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
      return stats.settlementRatio.toFixed(1);
    }
    if (monthTotalCollected <= 0) return '0.0';

    const monthRemaining = monthPayments.reduce((acc, p) => acc + (p.remainingBalance ?? 0), 0);
    // Historical member plans and discounts are not reconstructable from current
    // member records; use the recorded ledger balance instead of today's prices.
    const target = monthTotalCollected + monthRemaining;
    if (target <= 0) return '100.0';

    const ratio = Math.min(100, Math.max(0, (monthTotalCollected / target) * 100));
    return ratio.toFixed(1);
  }, [isCurrentMonth, monthTotalCollected, stats.settlementRatio, monthPayments]);

  // Filtered payments by active tab
  const filteredPayments = useMemo(() => {
    return allMonthTxns.filter((p) => {
      if (activeFilter === 'UPI') return p.mode === 'UPI' && p.subMode !== 'Advance Credit';
      if (activeFilter === 'CASH') return p.mode === 'CASH' && p.subMode !== 'Advance Credit';
      if (activeFilter === 'PARTIAL') return p.status !== 'Refunded' && (p.remainingBalance ?? 0) > 0;
      return true;
    });
  }, [allMonthTxns, activeFilter]);

  // Dynamic Today / Yesterday / Earlier grouping
  const { todayTxns, yesterdayTxns, earlierTxns } = useMemo(() => {
    if (!isCurrentMonth) {
      return {
        todayTxns: [] as PaymentTransaction[],
        yesterdayTxns: [] as PaymentTransaction[],
        earlierTxns: filteredPayments,
      };
    }
    const now = new Date();
    const todayIso = toLocalISODate(now);
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yesterdayIso = toLocalISODate(yest);

    const todayList: PaymentTransaction[] = [];
    const yesterdayList: PaymentTransaction[] = [];
    const earlierList: PaymentTransaction[] = [];

    for (const p of filteredPayments) {
      const bucket = resolveDynamicDateBucket(p, todayIso, yesterdayIso);
      if (bucket === 'TODAY') todayList.push(p);
      else if (bucket === 'YESTERDAY') yesterdayList.push(p);
      else earlierList.push(p);
    }

    return {
      todayTxns: todayList,
      yesterdayTxns: yesterdayList,
      earlierTxns: earlierList,
    };
  }, [filteredPayments, isCurrentMonth]);

  const todaySum = useMemo(
    () => todayTxns.filter((t) => t.status !== 'Refunded').reduce((s, t) => s + t.amount, 0),
    [todayTxns]
  );
  const yesterdaySum = useMemo(
    () => yesterdayTxns.filter((t) => t.status !== 'Refunded').reduce((s, t) => s + t.amount, 0),
    [yesterdayTxns]
  );
  const earlierSum = useMemo(
    () => earlierTxns.filter((t) => t.status !== 'Refunded').reduce((s, t) => s + t.amount, 0),
    [earlierTxns]
  );

  // Format subtitle cleanly from transaction fields
  const formatTxnSubtitle = (txn: PaymentTransaction) => {
    const modeLabel =
      txn.mode === 'UPI'
        ? `UPI${txn.subMode && txn.subMode !== 'UPI' ? ` (${txn.subMode})` : ''}`
        : `${txn.subMode || 'Cash Desk'}`;
    return `${modeLabel} • ${txn.time}`;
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

  // Members who have pending / unpaid dues for this statement period
  const dueMembersList = useMemo(() => {
    const targetMonth = targetDate.getMonth();
    const targetYear = targetDate.getFullYear();
    const targetMonthIso = `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}`;

    return members
      .filter((m) => {
        if (m.isArchived || m.isAbsent) return false;
        // Current month: check computed dueAmount
        if (isCurrentMonth) {
          return m.dueAmount > 0;
        }
        // Compare canonical ISO join month instead of slicing human-readable joinedDate
        if (getMemberJoinMonthIso(m) > targetMonthIso) {
          return false;
        }

        const histItem = m.history?.find((h) => h.monthYear === displayMonthString);
        if (histItem) {
          return (histItem.remainingBalance ?? 0) > 0 && histItem.status !== 'Cleared';
        }

        const paidThisMonth = monthPayments
          .filter((p) => p.memberId === m.id)
          .reduce((sum, p) => sum + p.amount, 0);

        // If the member's nextDueDate is strictly after this target month,
        // they are NOT due in this month (already covered or paid in advance)
        if (m.nextDueDate && m.nextDueDate.slice(0, 7) > targetMonthIso) {
          return false;
        }

        // For multi-month plans without an accrual record in this specific month,
        // only consider due if their nextDueDate fell in or before this target month
        const durationMonths = m.planDurationMonths || 1;
        const wasDueThisMonth = Boolean(m.nextDueDate && m.nextDueDate.slice(0, 7) <= targetMonthIso);
        if (durationMonths > 1 && !wasDueThisMonth) {
          return false;
        }

        const histPlanFee = m.history?.find((h) => h.totalFee && h.totalFee > 0)?.totalFee;
        const expectedFee = histPlanFee || m.planFee || 500;
        if (m.advanceCredit && m.advanceCredit >= expectedFee) {
          return false;
        }
        return paidThisMonth < expectedFee;
      })
      .map((m) => {
        const paidThisMonth = monthPayments
          .filter((p) => p.memberId === m.id)
          .reduce((sum, p) => sum + p.amount, 0);

        let dueAmount = m.dueAmount;
        if (!isCurrentMonth) {
          const histItem = m.history?.find((h) => h.monthYear === displayMonthString);
          if (histItem) {
            dueAmount = Math.max(0, histItem.remainingBalance ?? 0);
          } else {
            const histPlanFee = m.history?.find((h) => h.totalFee && h.totalFee > 0)?.totalFee;
            const expectedFee = histPlanFee || m.planFee || 500;
            dueAmount = Math.max(0, expectedFee - paidThisMonth);
          }
        }

        return {
          id: m.id,
          name: m.fullName,
          phone: m.phone,
          planName: m.plan || 'Standard Plan',
          dueAmount,
          dueDateStr: m.nextDueDate || '—',
          dueStatusText: m.dueStatusText || (m.status === 'PENDING' ? 'Pending' : 'Due'),
          paidThisMonth,
        };
      })
      .sort((a, b) => b.dueAmount - a.dueAmount);
  }, [members, monthPayments, isCurrentMonth, targetDate, displayMonthString]);

  const totalOutstandingDues = useMemo(() => {
    return dueMembersList.reduce((acc, m) => acc + m.dueAmount, 0);
  }, [dueMembersList]);

  const handleDownloadStatement = async () => {
    playTaptic('medium');
    setIsGeneratingPdf(true);
    try {
      await generateAndShareMonthlyStatementPdf({
        settings,
        monthString: displayMonthString,
        transactions: monthPayments,
        dueMembers: dueMembersList,
        totalCollected: monthTotalCollected,
        totalPendingDues: totalOutstandingDues,
        upiTotal,
        upiCount,
        cashTotal,
        cashCount,
        settlementRatio: monthSettlementRatio,
      });
      playTaptic('success');
    } catch {
      playTaptic('warning');
      showAlert({
        title: 'Statement Download Error',
        message: 'Could not generate the monthly payment statement PDF. Please try again.',
        type: 'warning',
      });
    } finally {
      setIsGeneratingPdf(false);
    }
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
            <Text style={styles.monthText} numberOfLines={1} allowFontScaling={false}>{displayMonthString}</Text>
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

        <ScalePressable
          style={styles.downloadStatementBtn}
          onPress={handleDownloadStatement}
          disabled={isGeneratingPdf}
          haptic="medium"
        >
          {isGeneratingPdf ? (
            <ActivityIndicator size="small" color="#B38A38" />
          ) : (
            <>
              <FileDown size={15} color="#B38A38" strokeWidth={2.4} />
              <Text style={styles.downloadStatementText} numberOfLines={1} allowFontScaling={false}>
                Download Statement
              </Text>
            </>
          )}
        </ScalePressable>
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
                  <Text style={styles.subCardTitleBlue} numberOfLines={1} allowFontScaling={false}>UPI DIGITAL</Text>
                  <Text style={styles.subCardAmount} numberOfLines={1} adjustsFontSizeToFit={true} minimumFontScale={0.75} allowFontScaling={false}>
                    {formatRupees(upiTotal)}
                  </Text>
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
                  <Text style={styles.subCardTitleGray} numberOfLines={1} allowFontScaling={false}>CASH DESK</Text>
                  <Text style={styles.subCardAmount} numberOfLines={1} adjustsFontSizeToFit={true} minimumFontScale={0.75} allowFontScaling={false}>
                    {formatRupees(cashTotal)}
                  </Text>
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
              <Text
                style={[styles.filterTabText, activeFilter === 'ALL' && styles.filterTabTextWhite]}
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.85}
                allowFontScaling={false}
              >
                All <Text style={styles.tabCountSub} allowFontScaling={false}>{allCount}</Text>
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
              <Text
                style={[styles.filterTabText, activeFilter === 'UPI' && styles.filterTabTextWhite]}
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.85}
                allowFontScaling={false}
              >
                UPI <Text style={styles.tabCountSub} allowFontScaling={false}>{upiCount.toString().padStart(2, '0')}</Text>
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
              <Text
                style={[styles.filterTabText, activeFilter === 'CASH' && styles.filterTabTextWhite]}
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.85}
                allowFontScaling={false}
              >
                Cash <Text style={styles.tabCountSub} allowFontScaling={false}>{cashCount}</Text>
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
              <Text
                style={[
                  styles.filterTabText,
                  styles.partialColorText,
                  activeFilter === 'PARTIAL' && styles.filterTabTextWhite,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.85}
                allowFontScaling={false}
              >
                Partial <Text style={styles.tabCountSub} allowFontScaling={false}>{partialCount}</Text>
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
                            {getTxnIcon(txn, idx)}

                            <View style={styles.txnCenterInfo}>
                              <View style={styles.nameBadgeRow}>
                                <Text style={styles.memberNameText} numberOfLines={1}>
                                  {txn.memberName}
                                </Text>
                                {txn.status === 'Refunded' ? (
                                  <View style={[styles.partialBadge, { backgroundColor: '#FEE2E2', borderColor: '#FECDD3' }]}>
                                    <Text style={[styles.partialBadgeText, { color: '#DC2626' }]}>Refunded</Text>
                                  </View>
                                ) : isPartial ? (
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

                            <View style={styles.txnRightGroup}>
                              <Text
                                style={[
                                  styles.txnAmountText,
                                  txn.status === 'Refunded' && { color: '#94A3B8', textDecorationLine: 'line-through' },
                                ]}
                                numberOfLines={1}
                                allowFontScaling={false}
                              >
                                {formatRupees(txn.amount)}
                              </Text>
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
                            {getTxnIcon(txn, idx)}

                            <View style={styles.txnCenterInfo}>
                              <View style={styles.nameBadgeRow}>
                                <Text style={styles.memberNameText} numberOfLines={1}>
                                  {txn.memberName}
                                </Text>
                                {txn.status === 'Refunded' ? (
                                  <View style={[styles.partialBadge, { backgroundColor: '#FEE2E2', borderColor: '#FECDD3' }]}>
                                    <Text style={[styles.partialBadgeText, { color: '#DC2626' }]}>Refunded</Text>
                                  </View>
                                ) : isPartial ? (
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

                            <View style={styles.txnRightGroup}>
                              <Text
                                style={[
                                  styles.txnAmountText,
                                  txn.status === 'Refunded' && { color: '#94A3B8', textDecorationLine: 'line-through' },
                                ]}
                                numberOfLines={1}
                                allowFontScaling={false}
                              >
                                {formatRupees(txn.amount)}
                              </Text>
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
                            {getTxnIcon(txn, idx)}

                            <View style={styles.txnCenterInfo}>
                              <View style={styles.nameBadgeRow}>
                                <Text style={styles.memberNameText} numberOfLines={1}>
                                  {txn.memberName}
                                </Text>
                                {txn.status === 'Refunded' ? (
                                  <View style={[styles.partialBadge, { backgroundColor: '#FEE2E2', borderColor: '#FECDD3' }]}>
                                    <Text style={[styles.partialBadgeText, { color: '#DC2626' }]}>Refunded</Text>
                                  </View>
                                ) : isPartial ? (
                                  <View style={styles.partialBadge}>
                                    <Text style={styles.partialBadgeText}>Partial</Text>
                                  </View>
                                ) : (
                                  <View style={styles.pastBadge}>
                                    <Text style={styles.pastBadgeText}>Cleared</Text>
                                  </View>
                                )}
                              </View>
                              <Text style={styles.txnSubtitle} numberOfLines={1}>
                                {txn.dateStr} • {txn.mode}
                              </Text>
                            </View>

                            <View style={styles.txnRightGroup}>
                              <Text
                                style={[
                                  styles.txnAmountText,
                                  txn.status === 'Refunded' && { color: '#94A3B8', textDecorationLine: 'line-through' },
                                ]}
                                numberOfLines={1}
                                allowFontScaling={false}
                              >
                                {formatRupees(txn.amount)}
                              </Text>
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

      {/* Record Payment Sheet: Lazy-mounted only when open */}
      {isRecordOpen && (
        <RecordPaymentModal
          visible={isRecordOpen}
          onClose={() => setIsRecordOpen(false)}
          members={members.filter((m) => !m.isArchived)}
          onRecord={(id, amt, m, note) => {
            const receipt = recordCustomPayment(id, amt, m, note);
            if (receipt) {
              setActiveReceiptSlip(receipt);
            }
          }}
        />
      )}

      {/* Thermal POS Fee Receipt Slip Modal: Lazy-mounted only when open */}
      {Boolean(activeReceiptSlip || selectedTxn) && (
        <ReceiptSlipModal
          receipt={
            activeReceiptSlip ||
            (selectedTxn
              ? (() => {
                  const m = members.find((x) => x.id === selectedTxn.memberId);
                  const startCandidate = m?.billingStartDate || m?.joinedDate;
                  const startParsed = startCandidate ? parseFlexibleDate(startCandidate) : undefined;
                  const endParsed = m?.nextDueDate ? parseFlexibleDate(m.nextDueDate) : undefined;
                  const validityPeriod =
                    startParsed && !isNaN(startParsed.getTime()) && endParsed && !isNaN(endParsed.getTime())
                      ? `${formatFullDate(startParsed)} to ${formatFullDate(endParsed)}`
                      : undefined;

                  return {
                    receiptNumber: selectedTxn.receiptNumber,
                    date: selectedTxn.dateStr,
                    time: selectedTxn.time,
                    memberName: selectedTxn.memberName,
                    phone: selectedTxn.memberPhone,
                    memberId: selectedTxn.memberId,
                    amount: selectedTxn.amount,
                    totalFee:
                      selectedTxn.totalFee ||
                      selectedTxn.amount + (selectedTxn.remainingBalance || 0),
                    mode: selectedTxn.mode,
                    plan:
                      selectedTxn.planName ||
                      m?.plan ||
                      'Monthly Plan',
                    periodLabel: selectedTxn.periodLabel,
                    validityPeriod,
                    gymName: settings.gymName,
                    location: settings.gymAddress || settings.location || 'Your Gym Address',
                    remainingDue: selectedTxn.remainingBalance || 0,
                    status: selectedTxn.status,
                    refundedAt: selectedTxn.refundedAt,
                    refundReason: selectedTxn.refundReason,
                  };
                })()
              : null)
          }
          visible={Boolean(activeReceiptSlip || selectedTxn)}
          onClose={() => {
            setActiveReceiptSlip(null);
            setSelectedTxn(null);
          }}
        />
      )}
    </SafeAreaView>
  );
}