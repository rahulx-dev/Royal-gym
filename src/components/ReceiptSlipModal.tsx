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
  Linking,
  Platform,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Rect, Polygon } from 'react-native-svg';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import {
  Dumbbell,
  X,
  MessageCircle,
  Download,
  RotateCcw,
} from 'lucide-react-native';
import { PaymentReceipt } from '../types';
import { formatRupees, getWhatsAppReceiptUrl } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from './animated/ScalePressable';
import { generateThermalReceiptPdfUri } from '../services/pdfService';
import { RoyalAlertDialog } from './RoyalActionSheet';
import { useGym } from '../context/GymContext';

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

  const { refundPayment, payments } = useGym();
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

  const stampScale = useSharedValue(2.2);
  const stampOpacity = useSharedValue(0);

  useEffect(() => {
    if (visible && receipt) {
      stampScale.value = 2.2;
      stampOpacity.value = 0;

      const timeout = setTimeout(() => {
        playTaptic('heavy');
        stampOpacity.value = withTiming(1, { duration: 90 });
        stampScale.value = withSpring(1, {
          damping: 14,
          stiffness: 280,
          mass: 0.7,
        });
      }, 150);

      return () => clearTimeout(timeout);
    }
  }, [visible, receipt, stampScale, stampOpacity]);

  const animatedStampStyle = useAnimatedStyle(() => ({
    opacity: stampOpacity.value,
    transform: [
      { rotate: '-10deg' },
      { scale: stampScale.value },
    ],
  }));

  const matchedTxn = useMemo(
    () => payments.find((p) => p.receiptNumber === receipt?.receiptNumber),
    [payments, receipt?.receiptNumber]
  );
  const isRefunded = receipt?.status === 'Refunded' || matchedTxn?.status === 'Refunded';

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
  const remainingDue = Math.max(0, receipt.remainingDue || 0);
  const isWaived = receipt.status === 'Waived' || (receipt.amount <= 0 && remainingDue === 0);
  const isFullyPaid = remainingDue === 0 && receipt.amount > 0;
  const isUnpaidDue = receipt.amount <= 0 && remainingDue > 0;

  const effectiveReceipt: PaymentReceipt = isRefunded
    ? { ...receipt, status: 'Refunded' }
    : receipt;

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
    try {
      if (Platform.OS !== 'web' && slipViewRef.current) {
        try {
          const pngUri = await captureRef(slipViewRef, {
            format: 'png',
            quality: 1,
            result: 'tmpfile',
          });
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

      // Fallback: direct WhatsApp deep link with formatted receipt text
      const waUrl = getWhatsAppReceiptUrl(effectiveReceipt);
      try {
        await Linking.openURL(waUrl);
      } catch {
        const pdfUri = await generateThermalReceiptPdfUri(effectiveReceipt);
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
      setIsSharingWa(false);
    }
  };

  // Download / Print Slip
  const handleDownloadOrPrint = async () => {
    playTaptic('medium');
    setIsDownloading(true);
    try {
      if (Platform.OS !== 'web' && slipViewRef.current) {
        try {
          const pngUri = await captureRef(slipViewRef, {
            format: 'png',
            quality: 1,
            result: 'tmpfile',
          });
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
            <View ref={slipViewRef} collapsable={false} style={styles.captureWrapper}>
              <View style={styles.receiptPaperCard}>
                {/* 1. Brand Header: Warm Champagne Bronze Dumbbell + ROYAL GYM */}
                <View style={styles.brandHeader}>
                  <View style={styles.dumbbellBadge}>
                    <Dumbbell size={24} color="#C5A059" strokeWidth={2.4} />
                  </View>
                  <Text style={styles.gymTitleText}>
                    {(receipt.gymName || 'ROYAL GYM').toUpperCase()}
                  </Text>
                  <Text style={styles.gymAddressSubtitle}>
                    {receipt.location || 'Your Gym Address'}
                  </Text>
                </View>

                {/* Clean Hairline Divider */}
                <View style={styles.hairlineSolid} />

                {/* 2. Section Label: F E E   R E C E I P T */}
                <Text style={styles.sectionReceiptTitle}>F E E   R E C E I P T</Text>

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
                      {receipt.memberName}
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
                      <Text style={[styles.fieldValueBold, { color: '#0066FF' }]} numberOfLines={1}>
                        {receipt.validityPeriod}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Dashed Thermal Divider */}
                <View style={styles.dashedDivider} />

                {/* 4. Financial Breakdown */}
                <View style={styles.financialSection}>
                  <View style={styles.fieldRow}>
                    <Text style={styles.fieldLabel}>Total Fee</Text>
                    <Text style={styles.fieldValueBold}>{formatRupees(totalFee)}</Text>
                  </View>

                  <View style={styles.fieldRow}>
                    <Text style={styles.fieldLabel}>Received</Text>
                    <Text style={styles.receivedBronzeValue}>
                      {formatRupees(receipt.amount)} via {receipt.mode}
                    </Text>
                  </View>

                  <View style={[styles.fieldRow, { marginTop: 2 }]}>
                    <Text style={styles.balanceLabel}>Balance (Baki)</Text>
                    <Text
                      style={[
                        styles.balanceValue,
                        remainingDue > 0 ? styles.balanceRed : styles.balanceCleared,
                      ]}
                    >
                      {formatRupees(remainingDue)}
                    </Text>
                  </View>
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
                    <Download size={18} color="#C5A059" strokeWidth={2.4} />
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
          title={matchedTxn?.subMode === 'Advance Credit' ? 'Cancel Advance Settlement?' : 'Refund & Cancel Payment?'}
          message={
            matchedTxn?.subMode === 'Advance Credit'
              ? `This receipt was settled using prepaid advance credit. Cancelling it will restore ₹${receipt.amount} back to ${receipt.memberName}'s advance credit balance and rewind their membership validity.`
              : `Are you sure you want to refund ₹${receipt.amount} for ${receipt.memberName}? This receipt will be cancelled and their due balance will be increased by ₹${receipt.amount}.`
          }
          confirmText={matchedTxn?.subMode === 'Advance Credit' ? 'Yes, Cancel Settlement' : 'Yes, Refund Payment'}
          cancelText="No, Keep"
          onConfirm={() => {
            setConfirmRefundOpen(false);
            const success = refundPayment(receipt.receiptNumber);
            if (success) {
              playTaptic('warning');
              setAlertDialog({
                visible: true,
                title: matchedTxn?.subMode === 'Advance Credit' ? 'Settlement Cancelled' : 'Payment Refunded',
                message:
                  matchedTxn?.subMode === 'Advance Credit'
                    ? `Receipt #${receipt.receiptNumber} has been cancelled. ₹${receipt.amount} advance credit restored.`
                    : `Receipt #${receipt.receiptNumber} has been refunded and cancelled. Member due balance has been restored.`,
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
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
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
  dumbbellBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: 'rgba(197, 160, 89, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  gymTitleText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: '#111827',
    textAlign: 'center',
  },
  gymAddressSubtitle: {
    fontSize: 12.5,
    fontWeight: '500',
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
    fontWeight: '700',
    letterSpacing: 4.5,
    color: '#4B5563',
    textAlign: 'center',
    marginBottom: 16,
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
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#6B7280',
  },
  fieldValue: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#111827',
    maxWidth: '64%',
    textAlign: 'right',
  },
  fieldValueBold: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
    maxWidth: '64%',
    textAlign: 'right',
  },
  fieldValueMono: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
    fontVariant: ['tabular-nums'],
  },
  receivedBronzeValue: {
    fontSize: 14,
    fontWeight: '800',
    color: '#C5A059',
  },
  balanceLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#111827',
  },
  balanceValue: {
    fontSize: 16,
    fontWeight: '800',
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
    fontWeight: '900',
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
    fontWeight: '600',
    letterSpacing: 2.2,
    color: '#9CA3AF',
    marginTop: 4,
  },
  thankYouFooter: {
    fontSize: 13,
    fontWeight: '700',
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
    backgroundColor: '#10B981',
    height: 52,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 4,
  },
  whatsappShareBtnText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  downloadSlipBtn: {
    backgroundColor: '#FFFFFF',
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#C5A059',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  downloadSlipBtnText: {
    color: '#111827',
    fontSize: 14.5,
    fontWeight: '700',
  },
  refundSlipBtn: {
    backgroundColor: '#FFF1F2',
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECDD3',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  refundSlipBtnText: {
    color: '#DC2626',
    fontSize: 14.5,
    fontWeight: '700',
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
    fontWeight: '700',
    color: '#DC2626',
  },
});