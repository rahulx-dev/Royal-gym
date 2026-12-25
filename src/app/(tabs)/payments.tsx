import React, { useState, useMemo, useRef, useEffect, useDeferredValue, useCallback, memo } from 'react';
import {
  View,
  Text,
  RefreshControl,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { FlashList, FlashListRef } from '@shopify/flash-list';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from 'expo-router';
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
  FolderDown,
  Share2,
  Search,
  X,
  RotateCcw,
  Check,
} from 'lucide-react-native';
import { useGym, parsePaymentDate } from '../../context/GymContext';
import { useRoyalAlert } from '../../context/AlertContext';
import {
  generateAndShareMonthlyStatementPdf,
  saveMonthlyStatementPdfToDevice,
} from '../../services/pdfService';
import { RecordPaymentModal } from '../../components/RecordPaymentModal';
import { ReceiptSlipModal } from '../../components/ReceiptSlipModal';
import { RoyalActionSheet } from '../../components/RoyalActionSheet';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { SlidingSegmentedControl, TabItem } from '../../components/animated/SlidingSegmentedControl';
import { GlassScreenBackdrop } from '../../components/GlassScreenBackdrop';
import { GlassIconBadge, TONE_ICON_COLOR } from '../../components/GlassIconBadge';
import { formatRupees, formatMonthYearPeriod, toLocalISODate } from '../../utils/format';
import {
  resolveReceiptDurationMonths,
  resolveReceiptValidityPeriod,
} from '../../utils/billing';
import {
  filterMonthTransactionsForTab,
  computeDueMembersForStatementMonth,
  computeSelectedMonthBadges,
  buildPaymentTabSummary,
} from '../../utils/stats';
import { useLedgerRefresh } from '../../hooks/useLedgerRefresh';
import { playTaptic } from '../../utils/haptics';
import { PaymentTransaction, PaymentReceipt } from '../../types';
import { styles } from './payments.styles';

type FilterTab = 'ALL' | 'UPI' | 'CASH' | 'PARTIAL';

type PaymentFeedRow =
  | {
      type: 'section_header';
      key: string;
      title: string;
      count: number;
      sum: number;
      topGap: boolean;
    }
  | {
      type: 'txn';
      key: string;
      txn: PaymentTransaction;
      indexInSection: number;
      isFirstInSection: boolean;
      isLastInSection: boolean;
      isEarlier: boolean;
    };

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

function formatTxnSubtitle(txn: PaymentTransaction): string {
  const modeLabel =
    txn.mode === 'UPI'
      ? `UPI${txn.subMode && txn.subMode !== 'UPI' ? ` (${txn.subMode})` : ''}`
      : `${txn.subMode || 'Cash Desk'}`;
  return `${modeLabel} • ${txn.time}`;
}

function getTxnIcon(txn: PaymentTransaction, index: number) {
  if (txn.status === 'Refunded') {
    return (
      <GlassIconBadge tone="crimson" size={42} style={{ marginRight: 14 }}>
        <Receipt size={18} color={TONE_ICON_COLOR.crimson} strokeWidth={1.9} />
      </GlassIconBadge>
    );
  }
  if (txn.mode === 'CASH') {
    return (
      <GlassIconBadge tone="jade" size={42} style={{ marginRight: 14 }}>
        <Banknote size={18} color={TONE_ICON_COLOR.jade} strokeWidth={1.9} />
      </GlassIconBadge>
    );
  }
  if ((txn.remainingBalance ?? 0) > 0) {
    return (
      <GlassIconBadge tone="amber" size={42} style={{ marginRight: 14 }}>
        <Building2 size={18} color={TONE_ICON_COLOR.amber} strokeWidth={1.9} />
      </GlassIconBadge>
    );
  }
  if (index % 2 === 0) {
    return (
      <GlassIconBadge tone="sapphire" size={42} style={{ marginRight: 14 }}>
        <CircleDot size={18} color={TONE_ICON_COLOR.sapphire} strokeWidth={1.9} />
      </GlassIconBadge>
    );
  }
  return (
    <GlassIconBadge tone="sapphire" size={42} style={{ marginRight: 14 }}>
      <QrCode size={18} color={TONE_ICON_COLOR.sapphire} strokeWidth={1.9} />
    </GlassIconBadge>
  );
}

interface PaymentTxnRowProps {
  txn: PaymentTransaction;
  indexInSection: number;
  isFirstInSection: boolean;
  isLastInSection: boolean;
  isEarlier: boolean;
  onSelect: (txn: PaymentTransaction) => void;
}

const PaymentTxnRow = memo<PaymentTxnRowProps>(({
  txn,
  indexInSection,
  isFirstInSection,
  isLastInSection,
  isEarlier,
  onSelect,
}) => {
  const isPartial = (txn.remainingBalance ?? 0) > 0;
  const handlePress = useCallback(() => onSelect(txn), [onSelect, txn]);

  return (
    <View
      style={[
        styles.txnRowWrapper,
        isFirstInSection && styles.txnRowFirst,
        isLastInSection && styles.txnRowLast,
      ]}
    >
      <ScalePressable style={styles.txnItemRow} onPress={handlePress} haptic="none">
        {getTxnIcon(txn, indexInSection)}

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
            ) : isEarlier ? (
              <View style={styles.pastBadge}>
                <Text style={styles.pastBadgeText}>Cleared</Text>
              </View>
            ) : (
              <View style={styles.paidBadge}>
                <Text style={styles.paidBadgeText}>• Paid</Text>
              </View>
            )}
          </View>
          <Text style={styles.txnSubtitle} numberOfLines={1}>
            {isEarlier ? `${txn.dateStr} • ${txn.mode}` : formatTxnSubtitle(txn)}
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
          <View style={styles.chevronGlassPill}>
            <ChevronRight size={14} color="#64748B" strokeWidth={2.4} />
          </View>
        </View>
      </ScalePressable>
      {!isLastInSection && <View style={styles.hairlineDivider} />}
    </View>
  );
});
PaymentTxnRow.displayName = 'PaymentTxnRow';

export default function PaymentsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { width: windowWidth } = useWindowDimensions();
  const isCompact = windowWidth < 360;
  const { payments, members, settings, stats, recordCustomPayment, refreshLedger } = useGym();
  const { showAlert } = useRoyalAlert();
  const { isRefreshing, handleRefresh } = useLedgerRefresh(refreshLedger);
  const flashListRef = useRef<FlashListRef<PaymentFeedRow>>(null);

  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState<PaymentTransaction | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [statementSheetOpen, setStatementSheetOpen] = useState(false);

  // Month navigation state
  const [selectedMonthOffset, setSelectedMonthOffset] = useState(0);

  useEffect(() => {
    const unsubscribe = (navigation as any).addListener?.('tabPress', () => {
      if (navigation.isFocused()) {
        flashListRef.current?.scrollToOffset({ offset: 0, animated: true });
        playTaptic('selection');
      }
    });
    return unsubscribe;
  }, [navigation]);

  const [activeReceiptSlip, setActiveReceiptSlip] = useState<PaymentReceipt | null>(null);
  const modalQueueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (modalQueueTimerRef.current) clearTimeout(modalQueueTimerRef.current);
    };
  }, []);
  const activeMembers = useMemo(() => members.filter((m) => !m.isArchived), [members]);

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

  // Single-pass aggregation over current month transactions
  const {
    monthPayments,
    allCount,
    upiCount,
    cashCount,
    partialCount,
    adjustedCount,
    upiTotal,
    cashTotal,
    allTabLabel,
  } = useMemo(() => buildPaymentTabSummary(allMonthTxns), [allMonthTxns]);

  const monthTotalCollected = upiTotal + cashTotal;

  const paymentTabs: TabItem[] = useMemo(() => [
    { key: 'ALL', label: allTabLabel, count: allCount },
    { key: 'UPI', label: 'UPI', count: upiCount },
    { key: 'CASH', label: 'Cash', count: cashCount },
    { key: 'PARTIAL', label: 'Partial', count: partialCount, dotColor: '#F59E0B' },
  ], [allTabLabel, allCount, upiCount, cashCount, partialCount]);

  // Filtered payments by active tab and search query (matches tab badge counts consistently)
  const filteredPayments = useMemo(
    () => filterMonthTransactionsForTab(allMonthTxns, activeFilter, deferredSearchQuery),
    [allMonthTxns, activeFilter, deferredSearchQuery]
  );

  // Single-pass Today / Yesterday / Earlier grouping + sums
  const {
    todayTxns,
    yesterdayTxns,
    earlierTxns,
    todaySum,
    yesterdaySum,
    earlierSum,
  } = useMemo(() => {
    const todayList: PaymentTransaction[] = [];
    const yesterdayList: PaymentTransaction[] = [];
    const earlierList: PaymentTransaction[] = [];
    let tSum = 0;
    let ySum = 0;
    let eSum = 0;

    const now = new Date();
    const todayIso = toLocalISODate(now);
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yesterdayIso = toLocalISODate(yest);

    for (let i = 0; i < filteredPayments.length; i++) {
      const p = filteredPayments[i];
      const isCounted = p.status !== 'Refunded' && p.subMode !== 'Advance Credit';
      if (!isCurrentMonth) {
        earlierList.push(p);
        if (isCounted) eSum += p.amount;
        continue;
      }

      const bucket = resolveDynamicDateBucket(p, todayIso, yesterdayIso);
      if (bucket === 'TODAY') {
        todayList.push(p);
        if (isCounted) tSum += p.amount;
      } else if (bucket === 'YESTERDAY') {
        yesterdayList.push(p);
        if (isCounted) ySum += p.amount;
      } else {
        earlierList.push(p);
        if (isCounted) eSum += p.amount;
      }
    }

    return {
      todayTxns: todayList,
      yesterdayTxns: yesterdayList,
      earlierTxns: earlierList,
      todaySum: tSum,
      yesterdaySum: ySum,
      earlierSum: eSum,
    };
  }, [filteredPayments, isCurrentMonth]);

  // Pre-indexed map of member payments for target month (O(P) instead of O(N * P))
  const paidByMemberMap = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < monthPayments.length; i++) {
      const p = monthPayments[i];
      if (!p.memberId) continue;
      map.set(p.memberId, (map.get(p.memberId) || 0) + p.amount);
    }
    return map;
  }, [monthPayments]);

  // Only scan all members eagerly for historical months; current-month statement dues are computed on-demand on export
  const pastMonthDueMembers = useMemo(
    () =>
      isCurrentMonth
        ? []
        : computeDueMembersForStatementMonth({
            members,
            paidByMemberMap,
            isCurrentMonth: false,
            targetDate,
            displayMonthString,
            absentMonthPolicy: settings.absentMonthPolicy,
          }),
    [members, paidByMemberMap, isCurrentMonth, targetDate, displayMonthString, settings.absentMonthPolicy]
  );

  const totalOutstandingDues = useMemo(() => {
    let total = 0;
    for (let i = 0; i < pastMonthDueMembers.length; i++) {
      total += pastMonthDueMembers[i].dueAmount;
    }
    return total;
  }, [pastMonthDueMembers]);

  const selectedMonthBadges = useMemo(() => {
    if (isCurrentMonth) {
      return {
        collectionGrowthPct: stats.collectionGrowthPct,
        outstandingRatePct: stats.outstandingRatePct,
      };
    }
    return computeSelectedMonthBadges({
      payments,
      targetDate,
      monthTotalCollected,
      totalOutstandingDues,
    });
  }, [
    isCurrentMonth,
    stats.collectionGrowthPct,
    stats.outstandingRatePct,
    payments,
    targetDate,
    monthTotalCollected,
    totalOutstandingDues,
  ]);

  // Dynamic settlement ratio matching the exact collected vs outstanding target
  const monthSettlementRatio = useMemo(() => {
    if (isCurrentMonth) {
      return stats.settlementRatio.toFixed(1);
    }
    if (monthTotalCollected <= 0) {
      return totalOutstandingDues <= 0 ? '100.0' : '0.0';
    }
    const target = monthTotalCollected + totalOutstandingDues;
    if (target <= 0) return '100.0';
    const ratio = Math.min(100, Math.max(0, (monthTotalCollected / target) * 100));
    return ratio.toFixed(1);
  }, [isCurrentMonth, monthTotalCollected, totalOutstandingDues, stats.settlementRatio]);

  const buildStatementParams = () => {
    const dueMembers = isCurrentMonth
      ? computeDueMembersForStatementMonth({
          members,
          paidByMemberMap,
          isCurrentMonth: true,
          targetDate,
          displayMonthString,
          absentMonthPolicy: settings.absentMonthPolicy,
        })
      : pastMonthDueMembers;

    let totalPendingDues = 0;
    for (let i = 0; i < dueMembers.length; i++) {
      totalPendingDues += dueMembers[i].dueAmount;
    }

    return {
      settings,
      monthString: displayMonthString,
      transactions: monthPayments,
      dueMembers,
      totalCollected: monthTotalCollected,
      totalPendingDues,
      upiTotal,
      upiCount,
      cashTotal,
      cashCount,
      settlementRatio: monthSettlementRatio,
    };
  };

  const executeSaveStatementToDevice = async () => {
    setIsGeneratingPdf(true);
    try {
      const saved = await saveMonthlyStatementPdfToDevice(buildStatementParams());
      if (saved) {
        playTaptic('success');
        showAlert({
          title: 'Statement Saved',
          message: `Monthly PDF statement for ${displayMonthString} saved to your device folder.`,
          type: 'success',
        });
      }
    } catch {
      playTaptic('warning');
      showAlert({
        title: 'Save Failed',
        message: 'Could not save the monthly payment statement PDF to device storage.',
        type: 'error',
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const executeShareStatement = async () => {
    setIsGeneratingPdf(true);
    try {
      await generateAndShareMonthlyStatementPdf(buildStatementParams());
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

  const handleDownloadStatement = async () => {
    playTaptic('medium');
    if (Platform.OS === 'android') {
      setStatementSheetOpen(true);
      return;
    }
    await executeShareStatement();
  };

  const handleSelectTxn = useCallback((txn: PaymentTransaction) => {
    playTaptic('light');
    setSelectedTxn(txn);
  }, []);

  // Flattened FlashList dataset across TODAY / YESTERDAY / EARLIER with zero artificial item cap
  const feedRows = useMemo<PaymentFeedRow[]>(() => {
    const rows: PaymentFeedRow[] = [];
    const appendSection = (
      title: string,
      txns: PaymentTransaction[],
      sum: number,
      isEarlier: boolean
    ) => {
      if (txns.length === 0) return;
      rows.push({
        type: 'section_header',
        key: `hdr_${title}`,
        title,
        count: txns.length,
        sum,
        topGap: rows.length > 0,
      });
      for (let i = 0; i < txns.length; i++) {
        const txn = txns[i];
        rows.push({
          type: 'txn',
          key: txn.id,
          txn,
          indexInSection: i,
          isFirstInSection: i === 0,
          isLastInSection: i === txns.length - 1,
          isEarlier,
        });
      }
    };

    appendSection('TODAY', todayTxns, todaySum, false);
    appendSection('YESTERDAY', yesterdayTxns, yesterdaySum, false);
    appendSection('EARLIER', earlierTxns, earlierSum, true);
    return rows;
  }, [todayTxns, yesterdayTxns, earlierTxns, todaySum, yesterdaySum, earlierSum]);

  const renderFeedItem = useCallback(
    ({ item }: { item: PaymentFeedRow }) => {
      if (item.type === 'section_header') {
        return (
          <View
            style={[
              styles.sectionHeaderRow,
              item.topGap && styles.sectionHeaderTopGap,
            ]}
          >
            <Text style={styles.sectionHeaderTitle}>{item.title}</Text>
            <Text style={styles.sectionHeaderMeta}>
              {item.count} updated • {formatRupees(item.sum)}
            </Text>
          </View>
        );
      }

      return (
        <PaymentTxnRow
          txn={item.txn}
          indexInSection={item.indexInSection}
          isFirstInSection={item.isFirstInSection}
          isLastInSection={item.isLastInSection}
          isEarlier={item.isEarlier}
          onSelect={handleSelectTxn}
        />
      );
    },
    [handleSelectTxn]
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <GlassScreenBackdrop />
      {/* ========================================================
          1. HEADER ROW: PAYMENTS + CALENDAR & PLUS BUTTONS
          ======================================================== */}
      <View style={styles.headerRow}>
        <Text
          style={styles.headerTitle}
          numberOfLines={1}
          adjustsFontSizeToFit={true}
          minimumFontScale={0.78}
        >
          Payments
        </Text>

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
            style={[styles.monthArrow, selectedMonthOffset >= 0 && { opacity: 0.35 }]}
            disabled={selectedMonthOffset >= 0}
            onPress={() => {
              if (selectedMonthOffset >= 0) return;
              playTaptic('selection');
              setSelectedMonthOffset((prev) => Math.min(0, prev + 1));
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <ChevronRight
              size={16}
              color={selectedMonthOffset >= 0 ? '#CBD5E1' : '#64748B'}
              strokeWidth={2.4}
            />
          </TouchableOpacity>
        </View>

        <ScalePressable
          style={styles.downloadStatementBtn}
          onPress={handleDownloadStatement}
          disabled={isGeneratingPdf}
          haptic="medium"
        >
          {isGeneratingPdf ? (
            <ActivityIndicator size="small" color="#0066FF" />
          ) : (
            <>
              <FileDown size={15} color="#0066FF" strokeWidth={2.4} />
              <Text style={styles.downloadStatementText} numberOfLines={1} allowFontScaling={false}>
                Download Statement
              </Text>
            </>
          )}
        </ScalePressable>

        {!isCurrentMonth && (
          <ScalePressable
            style={styles.resetMonthPill}
            onPress={() => {
              playTaptic('selection');
              setSelectedMonthOffset(0);
            }}
            scaleTo={0.95}
            haptic="none"
          >
            <RotateCcw size={13} color="#0066FF" strokeWidth={2.4} />
            <Text style={styles.resetMonthPillText} numberOfLines={1} allowFontScaling={false}>
              Current Month
            </Text>
          </ScalePressable>
        )}
      </View>

      <View style={styles.listWrapper}>
        <FlashList
          ref={flashListRef}
          data={feedRows}
          keyExtractor={(item) => item.key}
          getItemType={(item) => item.type}
          renderItem={renderFeedItem}
          drawDistance={450}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor="#0066FF"
              colors={['#0066FF', '#10B981']}
              progressBackgroundColor="#FFFFFF"
            />
          }
          ListHeaderComponent={
            <View style={styles.container}>
              {/* ========================================================
                  3. FINANCIAL OVERVIEW CARD
                  ======================================================== */}
              <View style={styles.summaryCard}>
            {/* Top Metrics Row */}
            <View style={styles.metricsTopRow}>
              {/* Collected Column */}
              <View style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
                <Text style={styles.metricLabel}>TOTAL COLLECTED</Text>
                <View style={styles.amountBadgeRow}>
                  <Text
                    style={styles.totalAmountText}
                    numberOfLines={1}
                    adjustsFontSizeToFit={true}
                    minimumFontScale={0.68}
                  >
                    {formatRupees(monthTotalCollected)}
                  </Text>
                  <View
                    style={[
                      styles.greenTrendBadge,
                      selectedMonthBadges.collectionGrowthPct < 0 && { backgroundColor: '#FEE2E2' },
                    ]}
                  >
                    {selectedMonthBadges.collectionGrowthPct < 0 ? (
                      <TrendingDown size={11} color="#DC2626" strokeWidth={2.4} />
                    ) : (
                      <TrendingUp size={11} color="#15803D" strokeWidth={2.4} />
                    )}
                    <Text
                      style={[
                        styles.greenTrendText,
                        selectedMonthBadges.collectionGrowthPct < 0 && { color: '#DC2626' },
                      ]}
                    >
                      {selectedMonthBadges.collectionGrowthPct >= 0
                        ? `+${selectedMonthBadges.collectionGrowthPct}%`
                        : `${selectedMonthBadges.collectionGrowthPct}%`}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Outstanding Column */}
              <View style={styles.outstandingCol}>
                <Text style={styles.metricLabel}>OUTSTANDING</Text>
                {(isCurrentMonth ? stats.totalPending > 0 : totalOutstandingDues > 0) ? (
                  <View style={styles.roseRateBadge}>
                    <TrendingDown size={11} color="#DC2626" strokeWidth={2.4} />
                    <Text style={styles.roseRateText}>
                      {isCurrentMonth
                        ? formatRupees(stats.totalPending)
                        : `Due ${selectedMonthBadges.outstandingRatePct}%`}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.greenTrendBadge}>
                    <Check size={11} color="#15803D" strokeWidth={2.6} />
                    <Text style={styles.greenTrendText}>Settled</Text>
                  </View>
                )}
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
            <View style={[styles.subcardsRow, isCompact && { gap: 8 }]}>
              {/* UPI Digital Card */}
              <ScalePressable
                style={[
                  styles.subCard,
                  isCompact && { padding: 10, gap: 7 },
                  activeFilter === 'UPI' && styles.subCardActiveBlue,
                ]}
                onPress={() => {
                  playTaptic('selection');
                  setActiveFilter(activeFilter === 'UPI' ? 'ALL' : 'UPI');
                }}
                haptic="selection"
              >
                <View style={[styles.subCardIconBox, isCompact && { width: 32, height: 32, borderRadius: 10 }, { backgroundColor: '#E0EDFF' }]}>
                  <QrCode size={isCompact ? 15 : 17} color="#0066FF" strokeWidth={2.2} />
                </View>
                <View style={styles.subCardInfo}>
                  <Text
                    style={[styles.subCardTitleBlue, isCompact && { fontSize: 9.5, letterSpacing: 0.2 }]}
                    numberOfLines={1}
                    allowFontScaling={false}
                  >
                    UPI DIGITAL
                  </Text>
                  <Text
                    style={[styles.subCardAmount, isCompact && { fontSize: 16 }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit={true}
                    minimumFontScale={0.72}
                    allowFontScaling={false}
                  >
                    {formatRupees(upiTotal)}
                  </Text>
                </View>
              </ScalePressable>

              {/* Cash Desk Card */}
              <ScalePressable
                style={[
                  styles.subCard,
                  isCompact && { padding: 10, gap: 7 },
                  activeFilter === 'CASH' && styles.subCardActiveGreen,
                ]}
                onPress={() => {
                  playTaptic('selection');
                  setActiveFilter(activeFilter === 'CASH' ? 'ALL' : 'CASH');
                }}
                haptic="selection"
              >
                <View style={[styles.subCardIconBox, isCompact && { width: 32, height: 32, borderRadius: 10 }, { backgroundColor: '#DCFCE7' }]}>
                  <Banknote size={isCompact ? 15 : 17} color="#16A34A" strokeWidth={2.2} />
                </View>
                <View style={styles.subCardInfo}>
                  <Text
                    style={[styles.subCardTitleGray, isCompact && { fontSize: 9.5, letterSpacing: 0.2 }]}
                    numberOfLines={1}
                    allowFontScaling={false}
                  >
                    CASH DESK
                  </Text>
                  <Text
                    style={[styles.subCardAmount, isCompact && { fontSize: 16 }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit={true}
                    minimumFontScale={0.72}
                    allowFontScaling={false}
                  >
                    {formatRupees(cashTotal)}
                  </Text>
                </View>
              </ScalePressable>
            </View>
          </View>

          {/* ========================================================
              4. ANIMATED FILTER TABS ROW (All, UPI, Cash, Partial)
              ======================================================== */}
          <SlidingSegmentedControl
            tabs={paymentTabs}
            activeKey={activeFilter}
            onChange={(key) => setActiveFilter(key as FilterTab)}
            style={{ marginBottom: adjustedCount > 0 && activeFilter === 'ALL' ? 6 : 12 }}
          />
          {adjustedCount > 0 && activeFilter === 'ALL' && (
            <Text
              style={{
                fontSize: 11.5,
                color: '#64748B',
                marginBottom: 10,
                paddingHorizontal: 4,
              }}
            >
              All Logs ({allCount}) = UPI ({upiCount}) + Cash ({cashCount}) + {adjustedCount} refunded / advance-credit
            </Text>
          )}

          {/* Search Transactions Bar */}
          <View style={styles.txnSearchBar}>
            <Search size={17} color="#8E8E93" strokeWidth={2.2} />
            <TextInput
              style={styles.txnSearchInput}
              placeholder="Search member name or receipt #"
              placeholderTextColor="#8E8E93"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCorrect={false}
            />
            {searchQuery ? (
              <TouchableOpacity
                onPress={() => setSearchQuery('')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={16} color="#8E8E93" />
              </TouchableOpacity>
            ) : null}
          </View>

              {/* ========================================================
                  5. EMPTY STATE (GROUPED TRANSACTIONS RENDER VIA FLASHLIST)
                  ======================================================== */}
              {feedRows.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Receipt size={32} color="#CBD5E1" strokeWidth={1.5} />
                  <Text style={styles.emptyTitle}>
                    {searchQuery.trim() ? 'No matching payments' : 'No payments found'}
                  </Text>
                  <Text style={styles.emptySub}>
                    {searchQuery.trim()
                      ? `No receipts matched "${searchQuery.trim()}" in ${displayMonthString}.`
                      : `No transactions recorded for ${displayMonthString}.`}
                  </Text>
                  {searchQuery.trim() ? (
                    <ScalePressable
                      style={styles.clearSearchPill}
                      onPress={() => {
                        playTaptic('selection');
                        setSearchQuery('');
                      }}
                      scaleTo={0.96}
                      haptic="none"
                    >
                      <Text style={styles.clearSearchPillText}>Clear Search</Text>
                    </ScalePressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          }
        />
      </View>

      {/* ========================================================
          6. FLOATING BOTTOM ACTION BUTTON: RECORD PAYMENT
          ======================================================== */}
      <View
        style={[
          styles.floatingActionContainer,
          { bottom: Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 12) + 76 },
        ]}
      >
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
          members={activeMembers}
          onRecord={async (id, amt, m, note) => {
            const receipt = await recordCustomPayment(id, amt, m, note);
            if (!receipt) return false;
            if (modalQueueTimerRef.current) clearTimeout(modalQueueTimerRef.current);
            modalQueueTimerRef.current = setTimeout(() => {
              setActiveReceiptSlip(receipt);
            }, 280);
            return true;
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
                  const durationMonths = resolveReceiptDurationMonths({
                    planName: selectedTxn.planName,
                    member: m,
                    settings,
                  });
                  const matchedHistory = m?.history?.find(
                    (h) => h.receiptNumber === selectedTxn.receiptNumber
                  );
                  const validityPeriod = resolveReceiptValidityPeriod({
                    member: m,
                    matchedTxn: selectedTxn,
                    durationMonths,
                    settings,
                    isAdvance:
                      Boolean(selectedTxn.isAdvancePayment) ||
                      /advance payment/i.test(matchedHistory?.details || ''),
                    periodLabel: matchedHistory?.monthYear || selectedTxn.periodLabel,
                    isInitialJoining: /initial payment/i.test(matchedHistory?.details || ''),
                  });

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
                    postRefundDue: selectedTxn.postRefundDue,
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

      <RoyalActionSheet
        visible={statementSheetOpen}
        title="Monthly Statement (PDF)"
        subtitle={`Save ${displayMonthString} statement to device storage or share it.`}
        options={[
          {
            id: 'save-pdf-device',
            title: 'Save PDF to Device (Downloads / Folder)',
            subtitle: 'Choose a folder on this phone to save the PDF locally',
            icon: <FolderDown size={20} color="#FFFFFF" strokeWidth={2.2} />,
            iconBgColor: '#10B981',
            onPress: () => {
              setStatementSheetOpen(false);
              setTimeout(() => {
                executeSaveStatementToDevice();
              }, 120);
            },
          },
          {
            id: 'share-pdf',
            title: 'Share / Open PDF',
            subtitle: 'Send via WhatsApp, Drive, or open in PDF viewer',
            icon: <Share2 size={20} color="#FFFFFF" strokeWidth={2.2} />,
            iconBgColor: '#007AFF',
            onPress: () => {
              setStatementSheetOpen(false);
              setTimeout(() => {
                executeShareStatement();
              }, 120);
            },
          },
        ]}
        onCancel={() => setStatementSheetOpen(false)}
      />
    </SafeAreaView>
  );
}