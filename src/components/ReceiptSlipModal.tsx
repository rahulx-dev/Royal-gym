import React, { useRef, useState, useMemo, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  Easing,
  ReduceMotion,
  useReducedMotion,
} from 'react-native-reanimated';
import Svg, { Rect, Polygon } from 'react-native-svg';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { captureRef } from 'react-native-view-shot';
import {
  X,
  MessageCircle,
  Download,
  RotateCcw,
} from 'lucide-react-native';
import { PaymentReceipt } from '../types';
import { formatRupees, buildWhatsAppReceiptMessage } from '../utils/format';
import { openWhatsAppChat } from '../utils/whatsapp';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from './animated/ScalePressable';
import { RoyalCrestLogo } from './GlassIconBadge';
import { generateThermalReceiptPdfUri } from '../services/pdfService';
import { RoyalAlertDialog } from './RoyalActionSheet';
import { useGym } from '../context/GymContext';
import {
  resolveEffectiveReceipt,
  buildRefundConfirmationContent,
  buildReceiptBreakdown,
} from '../utils/billing';
import { Fonts } from '../constants/typography';
import { GlassEmeraldButton, GlassGoldButton, GlassPillButton, GlassRoseButton } from '../constants/glass';

const scheduleTempReceiptCleanup = (uri?: string | null) => {
  if (!uri || Platform.OS === 'web') return;
  const timer = setTimeout(() => {
    FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }, 60_000);
  const timerObj = timer as unknown as { unref?: () => void };
  if (typeof timerObj?.unref === 'function') {
    timerObj.unref();
  }
};

interface ReceiptSlipModalProps {
  receipt: PaymentReceipt | null;
  visible: boolean;
  onClose: () => void;
  inline?: boolean;
}

const TEETH_COUNT = 24;

export const ReceiptSlipModal: React.FC<ReceiptSlipModalProps> = ({
  receipt,
  visible,
  onClose,
  inline = false,
}) => {
  const { width: windowWidth } = useWindowDimensions();
  const slipWidth = Math.min(336, Math.floor(windowWidth - 36));

  const { refundPayment, payments, members, settings } = useGym();
  const slipViewRef = useRef<any>(null);
  const [isSharingWa, setIsSharingWa] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [confirmRefundOpen, setConfirmRefundOpen] = useState(false);
  const [alertDialog, setAlertDialog] = useState<{
    visible: boolean;
    title: string;
    message: string;
  }>({
    visible: false,
    title: '',
    message: '',
  });

  const reducedMotion = useReducedMotion();
  const stampScale = useSharedValue(2.2);
  const stampOpacity = useSharedValue(0);
  const slipTranslateY = useSharedValue(26);
  const slipScale = useSharedValue(0.96);
  const slipOpacity = useSharedValue(0);

  useEffect(() => {
    if (visible && receipt) {
      if (reducedMotion) {
        slipOpacity.set(1);
        slipTranslateY.set(0);
        slipScale.set(1);
        stampOpacity.set(1);
        stampScale.set(1);
        return;
      }

      slipOpacity.set(0);
      slipTranslateY.set(26);
      slipScale.set(0.96);
      slipOpacity.set(withTiming(1, { duration: 190, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
      slipTranslateY.set(
        withSpring(0, { damping: 24, stiffness: 280, reduceMotion: ReduceMotion.System })
      );
      slipScale.set(
        withSpring(1, { damping: 24, stiffness: 280, reduceMotion: ReduceMotion.System })
      );

      stampScale.set(2.2);
      stampOpacity.set(0);

      const timeout = setTimeout(() => {
        playTaptic('heavy');
        stampOpacity.set(withTiming(1, { duration: 90 }));
        stampScale.set(
          withSpring(1, {
            damping: 14,
            stiffness: 280,
            mass: 0.7,
            reduceMotion: ReduceMotion.System,
          })
        );
      }, 150);

      return () => clearTimeout(timeout);
    }
  }, [visible, receipt, reducedMotion, slipOpacity, slipScale, slipTranslateY, stampScale, stampOpacity]);

  const animatedSlipStyle = useAnimatedStyle(() => ({
    opacity: slipOpacity.get(),
    transform: [
      { translateY: slipTranslateY.get() },
      { scale: slipScale.get() },
    ],
  }));

  const animatedStampStyle = useAnimatedStyle(() => ({
    opacity: stampOpacity.get(),
    transform: [
      { rotate: '-10deg' },
      { scale: stampScale.get() },
    ],
  }));

  const matchedTxn = useMemo(
    () => payments.find((p) => p.receiptNumber === receipt?.receiptNumber),
    [payments, receipt?.receiptNumber]
  );
  const matchedMember = useMemo(
    () =>
      members.find(
        (m) => m.id === receipt?.memberId || (matchedTxn && m.id === matchedTxn.memberId)
      ),
    [members, receipt?.memberId, matchedTxn]
  );
  const resolvedReceiptState = useMemo(
    () => (receipt ? resolveEffectiveReceipt(receipt, matchedTxn, matchedMember) : null),
    [receipt, matchedTxn, matchedMember]
  );
  const isRefunded = resolvedReceiptState?.isRefunded ?? false;
  const refundCopy = useMemo(
    () =>
      receipt
        ? buildRefundConfirmationContent(receipt, matchedTxn, matchedMember, settings)
        : {
            confirmTitle: 'Refund & Cancel Payment?',
            confirmMessage: '',
            confirmText: 'Yes, Refund Payment',
            doneTitle: 'Payment Refunded',
            doneMessage: '',
          },
    [receipt, matchedTxn, matchedMember, settings]
  );

  // Deterministic barcode pattern derived from receiptNumber
  const barcodeBars = useMemo(() => {
    const seedStr = receipt?.receiptNumber || 'RG-2026-1001';
    const bars: { width: number; gap: number }[] = [];
    for (let i = 0; i < 38; i++) {
      const code = seedStr.charCodeAt(i % seedStr.length) + i * 17;
      const width = code % 3 === 0 ? 3.2 : code % 2 === 0 ? 2 : 1.2;
      const gap = code % 4 === 0 ? 3 : 1.8;
      bars.push({ width, gap });
    }
    return bars;
  }, [receipt?.receiptNumber]);

  // Jagged thermal paper teeth points for bottom SVG edge
  const jaggedPolygonPoints = useMemo(() => {
    const toothWidth = slipWidth / TEETH_COUNT;
    const points: string[] = ['0,0'];
    for (let i = 0; i < TEETH_COUNT; i++) {
      const xMid = i * toothWidth + toothWidth / 2;
      const xEnd = (i + 1) * toothWidth;
      points.push(`${xMid.toFixed(1)},11`);
      points.push(`${xEnd.toFixed(1)},0`);
    }
    return points.join(' ');
  }, [slipWidth]);

  if (!receipt) return null;

  const totalFee =
    typeof receipt.totalFee === 'number' && receipt.totalFee > 0
      ? receipt.totalFee
      : receipt.amount + (receipt.remainingDue || 0);
  const remainingDue = resolvedReceiptState?.effectiveRemainingDue ?? Math.max(0, receipt.remainingDue || 0);
  const breakdown = buildReceiptBreakdown({
    receipt,
    matchedTxn,
    matchedMember,
    settings,
    isRefunded,
    effectiveRemainingDue: remainingDue,
  });
  const isWaived =
    !isRefunded && (receipt.status === 'Waived' || (receipt.amount <= 0 && remainingDue === 0));
  const isFullyPaid = !isRefunded && remainingDue === 0 && receipt.amount > 0;
  const isUnpaidDue = !isRefunded && receipt.amount <= 0 && remainingDue > 0;

  const effectiveReceipt: PaymentReceipt = {
    ...(resolvedReceiptState?.effectiveReceipt ?? {
      ...receipt,
      remainingDue,
    }),
    purposeLabel: breakdown.purposeLabel,
    breakdownLines: breakdown.lines,
    advanceBalance: breakdown.advanceBalance,
  };

  const stampConfig = isRefunded
    ? {
        label: 'REFUNDED',
        borderColor: '#DC2626',
        textColor: '#DC2626',
        bgColor: 'rgba(220, 38, 38, 0.08)',
      }
    : isWaived
    ? {
        label: receipt.status === 'Waived' ? 'WAIVED' : 'SETTLED',
        borderColor: '#007AFF',
        textColor: '#007AFF',
        bgColor: 'rgba(0, 122, 255, 0.08)',
      }
    : isFullyPaid
    ? {
        label: 'PAID',
        borderColor: '#10B981',
        textColor: '#10B981',
        bgColor: 'rgba(16, 185, 129, 0.08)',
      }
    : isUnpaidDue
    ? {
        label: 'DUE',
        borderColor: '#EF4444',
        textColor: '#EF4444',
        bgColor: 'rgba(239, 68, 68, 0.08)',
      }
    : {
        label: 'PARTIAL PAID',
        borderColor: '#0D9488',
        textColor: '#0D9488',
        bgColor: 'rgba(13, 148, 136, 0.08)',
      };

  const formattedPlanLine = receipt.periodLabel
    ? `${receipt.plan.replace(/ Plan$/i, '')} — ${receipt.periodLabel}`
    : receipt.plan;

  // 1-Tap Share Slip on WhatsApp (Captures high-res PNG or PDF + WhatsApp fallback)
  const handleShareWhatsApp = async () => {
    playTaptic('success');
    setIsSharingWa(true);
    let capturedPngUri: string | undefined;
    let generatedPdfUri: string | undefined;
    try {
      if (Platform.OS !== 'web' && slipViewRef.current) {
        try {
          const pngUri = await captureRef(slipViewRef, {
            format: 'png',
            quality: 1,
            result: 'tmpfile',
          });
          capturedPngUri = pngUri;
          const canShare = await Sharing.isAvailableAsync();
          if (canShare && pngUri) {
            await Sharing.shareAsync(pngUri, {
              mimeType: 'image/png',
              dialogTitle: `Share ${receipt.memberName}'s Fee Receipt on WhatsApp`,
              UTI: 'public.png',
            });
            return;
          }
        } catch {
          // Fall through to PDF or direct WhatsApp link
        }
      }

      // Fallback: direct WhatsApp deep link with formatted receipt text (offline-friendly)
      const waResult = await openWhatsAppChat(
        effectiveReceipt.phone,
        buildWhatsAppReceiptMessage(effectiveReceipt)
      );
      if (waResult === 'failed') {
        const pdfUri = await generateThermalReceiptPdfUri(effectiveReceipt);
        generatedPdfUri = pdfUri;
        const canSharePdf = await Sharing.isAvailableAsync();
        if (canSharePdf) {
          await Sharing.shareAsync(pdfUri, {
            mimeType: 'application/pdf',
            dialogTitle: `Share ${receipt.memberName}'s Fee Receipt`,
          });
        }
      }
    } catch {
      setAlertDialog({
        visible: true,
        title: 'Share Error',
        message: 'Could not share receipt slip. Please try again.',
      });
    } finally {
      scheduleTempReceiptCleanup(capturedPngUri);
      scheduleTempReceiptCleanup(generatedPdfUri);
      setIsSharingWa(false);
    }
  };

  // Download / Print Slip
  const handleDownloadOrPrint = async () => {
    playTaptic('medium');
    setIsDownloading(true);
    let capturedPngUri: string | undefined;
    let generatedPdfUri: string | undefined;
    try {
      if (Platform.OS !== 'web' && slipViewRef.current) {
        try {
          const pngUri = await captureRef(slipViewRef, {
            format: 'png',
            quality: 1,
            result: 'tmpfile',
          });
          capturedPngUri = pngUri;
          const canShare = await Sharing.isAvailableAsync();
          if (canShare && pngUri) {
            await Sharing.shareAsync(pngUri, {
              mimeType: 'image/png',
              dialogTitle: `Save / Print Receipt ${receipt.receiptNumber}`,
              UTI: 'public.png',
            });
            return;
          }
        } catch {
          // Fall back to PDF print
        }
      }

      const pdfUri = await generateThermalReceiptPdfUri(effectiveReceipt);
      generatedPdfUri = pdfUri;
      const canShare = await Sharing.isAvailableAsync();
      if (canShare && Platform.OS !== 'web') {
        await Sharing.shareAsync(pdfUri, {
          mimeType: 'application/pdf',
          dialogTitle: `Receipt ${receipt.receiptNumber}`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        await Print.printAsync({ uri: pdfUri });
      }
    } catch {
      setAlertDialog({
        visible: true,
        title: 'Print / Save Error',
        message: 'Unable to save or print this receipt right now.',
      });
    } finally {
      scheduleTempReceiptCleanup(capturedPngUri);
      scheduleTempReceiptCleanup(generatedPdfUri);
      setIsDownloading(false);
    }
  };

  const content = (
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.modalContainer} onPress={(e) => e.stopPropagation()}>
          {/* Top Close Pill */}
          <View style={styles.topCloseRow}>
            <TouchableOpacity
              style={styles.closeRoundBtn}
              onPress={() => {
                playTaptic('light');
                onClose();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={18} color="#111827" strokeWidth={2.4} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollWrapper}
          >
            {/* ========================================================
                THERMAL POS PAPER RECEIPT SLIP (Capturable via ViewShot)
                ======================================================== */}
            <Animated.View style={[{ width: '100%', maxWidth: 336, alignItems: 'center' }, animatedSlipStyle]}>
              <View ref={slipViewRef} collapsable={false} style={styles.captureWrapper}>
                <View style={styles.receiptPaperCard}>
                  {/* 1. Brand Header: Royal Crest Dumbbell Emblem + ROYAL GYM */}
                  <View style={styles.brandHeader}>
                    <RoyalCrestLogo
                      mode="dumbbell"
                      size={44}
                      showCrownSeal
                      style={{ marginBottom: 12 }}
                    />
                    <Text style={styles.gymTitleText}>
                    {(receipt.gymName || 'ROYAL GYM').toUpperCase()}
                  </Text>
                  <Text style={styles.gymAddressSubtitle}>
                    {receipt.location || 'Your Gym Address'}
                  </Text>
                </View>

                {/* Clean Hairline Divider */}
                <View style={styles.hairlineSolid} />

                {/* 2. Section Label: F E E   R E C E I P T + Payment Purpose */}
                <Text style={styles.sectionReceiptTitle}>F E E   R E C E I P T</Text>
                <View style={styles.purposePillWrap}>
                  <Text style={styles.purposePillText}>{breakdown.purposeLabel}</Text>
                </View>

                {/* 3. Customer & Plan Metadata */}
                <View style={styles.fieldsSection}>
                  <View style={styles.fieldRow}>
                    <Text style={styles.fieldLabel}>Receipt No</Text>
                    <Text style={styles.fieldValueMono}>{receipt.receiptNumber}</Text>
                  </View>

                  <View style={styles.fieldRow}>
                    <Text style={styles.fieldLabel}>Date</Text>
                    <Text style={styles.fieldValue}>
                      {receipt.date}
                      {receipt.time ? ` • ${receipt.time}` : ''}
                    </Text>
                  </View>

                  <View style={styles.fieldRow}>
                    <Text style={styles.fieldLabel}>Member</Text>
                    <Text style={styles.fieldValueBold} numberOfLines={1}>
                      {receipt.memberName} ({receipt.memberId})
                    </Text>
                  </View>

                  <View style={styles.fieldRow}>
                    <Text style={styles.fieldLabel}>Phone</Text>
                    <Text style={styles.fieldValue}>
                      {receipt.phone ? `+91 ${receipt.phone}` : 'Not recorded'}
                    </Text>
                  </View>

                  <View style={styles.fieldRow}>
                    <Text style={styles.fieldLabel}>Plan</Text>
                    <Text style={styles.fieldValue} numberOfLines={1}>
                      {formattedPlanLine}
                    </Text>
                  </View>

                  {receipt.validityPeriod ? (
                    <View style={styles.fieldRow}>
                      <Text style={styles.fieldLabel}>Validity</Text>
                      <Text style={[styles.fieldValueBold, styles.validityValue, { color: '#0066FF' }]}>
                        {receipt.validityPeriod}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Dashed Thermal Divider */}
                <View style={styles.dashedDivider} />

                {/* 4. Itemized Financial Breakdown */}
                <Text style={styles.breakdownHeading}>FEE SUMMARY</Text>
                <View style={styles.financialSection}>
                  {breakdown.lines.length > 0 ? (
                    breakdown.lines.map((line, lineIdx) => (
                      <View key={`${line.label}-${lineIdx}`} style={styles.fieldRow}>
                        <Text style={styles.fieldLabel}>{line.label}</Text>
                        <Text
                          style={[
                            line.tone === 'bold' ? styles.fieldValueBold : styles.fieldValue,
                            line.tone === 'discount' && { color: '#059669' },
                            line.tone === 'advance' && { color: '#0066FF' },
                          ]}
                        >
                          {line.value}
                        </Text>
                      </View>
                    ))
                  ) : (
                    <View style={styles.fieldRow}>
                      <Text style={styles.fieldLabel}>Total Fee</Text>
                      <Text style={styles.fieldValueBold}>{formatRupees(totalFee)}</Text>
                    </View>
                  )}

                  <View style={styles.thinDashedDivider} />

                  <View style={styles.fieldRow}>
                    <Text style={styles.fieldLabel}>
                      {isRefunded ? 'Originally Paid' : 'Amount Paid'}
                    </Text>
                    <Text style={styles.receivedBronzeValue}>
                      {receipt.amount > 0
                        ? `${formatRupees(receipt.amount)} (${receipt.mode})`
                        : isWaived
                        ? '₹0 (Waived)'
                        : '₹0 (Unpaid)'}
                    </Text>
                  </View>

                  <View style={[styles.fieldRow, { marginTop: 2 }]}>
                    <Text style={styles.balanceLabel}>
                      {remainingDue > 0 ? 'Balance Due' : 'Balance Status'}
                    </Text>
                    <Text
                      style={[
                        styles.balanceValue,
                        remainingDue > 0 ? styles.balanceRed : styles.balanceCleared,
                      ]}
                    >
                      {remainingDue > 0 ? `${formatRupees(remainingDue)} Due` : '₹0 (Cleared)'}
                    </Text>
                  </View>

                  {breakdown.advanceBalance > 0 ? (
                    <View style={styles.fieldRow}>
                      <Text style={styles.fieldLabel}>Advance Credit Available</Text>
                      <Text style={[styles.fieldValueBold, { color: '#0066FF' }]}>
                        {formatRupees(breakdown.advanceBalance)}
                      </Text>
                    </View>
                  ) : null}

                  {isRefunded && (effectiveReceipt.refundReason || matchedTxn?.refundReason) ? (
                    <View style={styles.refundMetaBox}>
                      <Text style={styles.refundMetaText}>
                        Refund Note: {effectiveReceipt.refundReason || matchedTxn?.refundReason}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* 5. Slanted Grunge / Outline Rubber Stamp (Physics Impact Animation) */}
                <View style={styles.stampContainer}>
                  <Animated.View
                    style={[
                      styles.stampOuterBox,
                      {
                        borderColor: stampConfig.borderColor,
                        backgroundColor: stampConfig.bgColor,
                      },
                      animatedStampStyle,
                    ]}
                  >
                    <View
                      style={[
                        styles.stampInnerBox,
                        { borderColor: stampConfig.borderColor },
                      ]}
                    >
                      <Text
                        style={[
                          styles.stampText,
                          { color: stampConfig.textColor },
                        ]}
                      >
                        {stampConfig.label}
                      </Text>
                    </View>
                  </Animated.View>
                </View>

                {/* Clean Hairline Divider */}
                <View style={styles.hairlineSolid} />

                {/* 6. Realistic Barcode Graphic & Thank You Footer */}
                <View style={styles.barcodeContainer}>
                  <Svg height={42} width={220}>
                    {(() => {
                      let currentX = 8;
                      return barcodeBars.map((bar, index) => {
                        const x = currentX;
                        currentX += bar.width + bar.gap;
                        if (x + bar.width > 212) return null;
                        return (
                          <Rect
                            key={index}
                            x={x}
                            y={2}
                            width={bar.width}
                            height={38}
                            fill="#111827"
                          />
                        );
                      });
                    })()}
                  </Svg>
                  <Text style={styles.barcodeCodeSub}>{receipt.receiptNumber}</Text>
                  <Text style={styles.thankYouFooter}>Thank You</Text>
                </View>
              </View>

              {/* 7. Zig-Zag / Jagged Thermal Paper Cut Edge */}
              <View style={styles.jaggedEdgeWrapper}>
                <Svg width={slipWidth} height={12}>
                  <Polygon points={jaggedPolygonPoints} fill="#FFFFFF" />
                </Svg>
              </View>
            </View>
            </Animated.View>

            {/* ========================================================
                ACTION BUTTONS BELOW SLIP
                ======================================================== */}
            <View style={styles.actionsContainer}>
              {/* Share Slip on WhatsApp */}
              <ScalePressable
                style={styles.whatsappShareBtn}
                onPress={handleShareWhatsApp}
                disabled={isSharingWa}
                haptic="success"
              >
                {isSharingWa ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <MessageCircle size={19} color="#FFFFFF" strokeWidth={2.4} />
                    <Text style={styles.whatsappShareBtnText}>
                      Share Slip on WhatsApp
                    </Text>
                  </>
                )}
              </ScalePressable>

              {/* Download / Print Slip */}
              <ScalePressable
                style={styles.downloadSlipBtn}
                onPress={handleDownloadOrPrint}
                disabled={isDownloading}
                haptic="light"
              >
                {isDownloading ? (
                  <ActivityIndicator size="small" color="#111827" />
                ) : (
                  <>
                    <Download size={18} color="#0066FF" strokeWidth={2.4} />
                    <Text style={styles.downloadSlipBtnText}>
                      Download / Print Slip
                    </Text>
                  </>
                )}
              </ScalePressable>

              {/* Refund / Cancel Action */}
              {isRefunded ? (
                <View style={styles.refundedNoticePill}>
                  <RotateCcw size={15} color="#DC2626" />
                  <Text style={styles.refundedNoticeText}>
                    This payment was cancelled & refunded.
                  </Text>
                </View>
              ) : matchedTxn && matchedTxn.status !== 'Refunded' && receipt.amount > 0 ? (
                <ScalePressable
                  style={styles.refundSlipBtn}
                  onPress={() => setConfirmRefundOpen(true)}
                  haptic="warning"
                >
                  <RotateCcw size={16} color="#DC2626" strokeWidth={2.2} />
                  <Text style={styles.refundSlipBtnText}>
                    Cancel & Refund Payment
                  </Text>
                </ScalePressable>
              ) : null}
            </View>
          </ScrollView>
        </Pressable>

        <RoyalAlertDialog
          inline
          visible={confirmRefundOpen}
          title={refundCopy.confirmTitle}
          message={refundCopy.confirmMessage}
          confirmText={refundCopy.confirmText}
          cancelText="No, Keep"
          onConfirm={async () => {
            setConfirmRefundOpen(false);
            const success = await refundPayment(receipt.receiptNumber);
            if (success) {
              playTaptic('warning');
              setAlertDialog({
                visible: true,
                title: refundCopy.doneTitle,
                message: refundCopy.doneMessage,
              });
            } else {
              playTaptic('warning');
              setAlertDialog({
                visible: true,
                title: 'Refund Not Available',
                message: 'Could not process refund for this transaction.',
              });
            }
          }}
          onCancel={() => setConfirmRefundOpen(false)}
        />

        <RoyalAlertDialog
          inline
          visible={alertDialog.visible}
          title={alertDialog.title}
          message={alertDialog.message}
          onConfirm={() => setAlertDialog((prev) => ({ ...prev, visible: false }))}
        />
      </Pressable>
  );

  if (inline) {
    return (
      <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 9999 }]}>
        {content}
      </View>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      {content}
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 24, 39, 0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  modalContainer: {
    width: '100%',
    maxWidth: 368,
    maxHeight: '92%',
    alignItems: 'center',
  },
  topCloseRow: {
    width: '100%',
    maxWidth: 336,
    alignItems: 'flex-end',
    marginBottom: 10,
  },
  closeRoundBtn: {
    ...GlassPillButton,
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollWrapper: {
    alignItems: 'center',
    paddingBottom: 20,
  },
  captureWrapper: {
    width: '100%',
    maxWidth: 336,
    alignItems: 'center',
    backgroundColor: 'transparent',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 10,
  },
  receiptPaperCard: {
    width: '100%',
    maxWidth: 336,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 24,
    paddingTop: 26,
    paddingBottom: 18,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 14,
  },
  gymTitleText: {
    fontSize: 22,
    fontFamily: Fonts.extraBold,
    letterSpacing: 1.4,
    color: '#111827',
    textAlign: 'center',
  },
  gymAddressSubtitle: {
    fontSize: 12.5,
    fontFamily: Fonts.medium,
    color: '#6B7280',
    marginTop: 3,
    textAlign: 'center',
  },
  hairlineSolid: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 14,
  },
  dashedDivider: {
    height: 1,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderStyle: 'dashed',
    marginVertical: 14,
  },
  sectionReceiptTitle: {
    fontSize: 11.5,
    fontFamily: Fonts.bold,
    letterSpacing: 4.5,
    color: '#4B5563',
    textAlign: 'center',
    marginBottom: 8,
  },
  purposePillWrap: {
    alignSelf: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 4,
    marginBottom: 14,
  },
  purposePillText: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: '#374151',
    letterSpacing: 0.2,
  },
  breakdownHeading: {
    fontSize: 10,
    fontFamily: Fonts.bold,
    letterSpacing: 1.4,
    color: '#9CA3AF',
    marginBottom: 8,
  },
  thinDashedDivider: {
    height: 1,
    borderTopWidth: 1,
    borderColor: '#E5E7EB',
    borderStyle: 'dashed',
    marginVertical: 4,
  },
  refundMetaBox: {
    marginTop: 6,
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  refundMetaText: {
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    color: '#B91C1C',
  },
  fieldsSection: {
    gap: 9,
  },
  financialSection: {
    gap: 9,
  },
  fieldRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  fieldLabel: {
    fontSize: 13,
    fontFamily: Fonts.medium,
    color: '#6B7280',
    flexShrink: 0,
  },
  fieldValue: {
    fontSize: 13.5,
    fontFamily: Fonts.semiBold,
    color: '#111827',
    flexShrink: 1,
    maxWidth: '64%',
    textAlign: 'right',
  },
  fieldValueBold: {
    fontSize: 14,
    fontFamily: Fonts.bold,
    color: '#111827',
    flexShrink: 1,
    maxWidth: '64%',
    textAlign: 'right',
  },
  validityValue: {
    lineHeight: 19,
  },
  fieldValueMono: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    color: '#111827',
    fontVariant: ['tabular-nums'],
  },
  receivedBronzeValue: {
    fontSize: 14,
    fontFamily: Fonts.extraBold,
    color: '#C5A059',
  },
  balanceLabel: {
    fontSize: 13.5,
    fontFamily: Fonts.bold,
    color: '#111827',
  },
  balanceValue: {
    fontSize: 16,
    fontFamily: Fonts.extraBold,
  },
  balanceRed: {
    color: '#DC2626',
  },
  balanceCleared: {
    color: '#10B981',
  },

  /* Slanted Rubber Stamp */
  stampContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    marginBottom: 4,
  },
  stampOuterBox: {
    borderWidth: 2.5,
    borderRadius: 8,
    padding: 3,
  },
  stampInnerBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 5,
    paddingHorizontal: 18,
    paddingVertical: 5,
  },
  stampText: {
    fontSize: 18,
    fontFamily: Fonts.extraBold,
    letterSpacing: 2.4,
    textTransform: 'uppercase',
  },

  /* Barcode & Footer */
  barcodeContainer: {
    alignItems: 'center',
    paddingTop: 2,
  },
  barcodeCodeSub: {
    fontSize: 10,
    fontFamily: Fonts.semiBold,
    letterSpacing: 2.2,
    color: '#9CA3AF',
    marginTop: 4,
  },
  thankYouFooter: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    letterSpacing: 0.6,
    color: '#374151',
    marginTop: 8,
  },
  jaggedEdgeWrapper: {
    width: '100%',
    maxWidth: 336,
    height: 12,
    marginTop: -1,
  },

  /* Action Buttons Below Slip */
  actionsContainer: {
    width: '100%',
    maxWidth: 336,
    marginTop: 18,
    gap: 10,
  },
  whatsappShareBtn: {
    ...GlassEmeraldButton,
    height: 52,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  whatsappShareBtnText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontFamily: Fonts.bold,
    letterSpacing: -0.2,
  },
  downloadSlipBtn: {
    ...GlassPillButton,
    height: 48,
    borderRadius: 16,
    borderColor: GlassGoldButton.borderColor,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  downloadSlipBtnText: {
    color: '#111827',
    fontSize: 14.5,
    fontFamily: Fonts.bold,
  },
  refundSlipBtn: {
    ...GlassPillButton,
    backgroundColor: 'rgba(255, 241, 242, 0.92)',
    height: 48,
    borderRadius: 16,
    borderColor: GlassRoseButton.borderColor,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  refundSlipBtnText: {
    color: '#DC2626',
    fontSize: 14.5,
    fontFamily: Fonts.bold,
  },
  refundedNoticePill: {
    backgroundColor: '#FEF2F2',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  refundedNoticeText: {
    fontSize: 13.5,
    fontFamily: Fonts.bold,
    color: '#DC2626',
  },
});