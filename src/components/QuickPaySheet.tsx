/* eslint-disable react-hooks/immutability */
import React, { useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  Platform,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import { Banknote, QrCode, ChevronRight, X, Clock } from 'lucide-react-native';
import { Member } from '../types';
import { formatRupees } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { ScalePressable } from './animated/ScalePressable';

interface QuickPaySheetProps {
  member: Member | null;
  visible: boolean;
  onClose: () => void;
  onSelectMode: (mode: 'CASH' | 'UPI') => void;
}

export const QuickPaySheet: React.FC<QuickPaySheetProps> = ({
  member,
  visible,
  onClose,
  onSelectMode,
}) => {
  const translateY = useSharedValue(400);
  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    if (visible && member) {
      playTaptic('light');
      backdropOpacity.value = withTiming(1, { duration: 200 });
      translateY.value = withSpring(0, {
        damping: 24,
        stiffness: 280,
        mass: 0.8,
      });
    } else {
      translateY.value = 400;
      backdropOpacity.value = 0;
    }
  }, [visible, member, translateY, backdropOpacity]);

  const handleClose = () => {
    backdropOpacity.value = withTiming(0, { duration: 150 });
    translateY.value = withTiming(380, { duration: 150 }, (finished) => {
      if (finished) {
        runOnJS(onClose)();
      }
    });
  };

  const handleSelect = (mode: 'CASH' | 'UPI') => {
    playTaptic('selection');
    backdropOpacity.value = withTiming(0, { duration: 120 });
    translateY.value = withTiming(380, { duration: 120 }, (finished) => {
      if (finished) {
        runOnJS(onSelectMode)(mode);
      }
    });
  };

  const animatedBackdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const animatedSheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!visible || !member) return null;

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        {/* Animated Dim Backdrop */}
        <Animated.View style={[styles.backdrop, animatedBackdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>

        {/* Bottom Sheet Card */}
        <Animated.View style={[styles.sheetContainer, animatedSheetStyle]}>
          {/* Top Drag Handle */}
          <View style={styles.handleBar} />

          {/* Close button top right */}
          <Pressable
            style={styles.closeButton}
            onPress={handleClose}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <X size={18} color="#9CA3AF" />
          </Pressable>

          {/* Member Header Information */}
          <View style={styles.memberHeader}>
            <View style={styles.avatar}>
              {member.photoUri ? (
                <Image source={{ uri: member.photoUri }} style={styles.avatarImage} />
              ) : (
                <Text style={styles.avatarText} allowFontScaling={false}>
                  {member.initials}
                </Text>
              )}
            </View>

            <View style={styles.memberMeta}>
              <Text style={styles.memberName} numberOfLines={1}>
                {member.fullName}
              </Text>
              <Text style={styles.memberPlan} numberOfLines={1}>
                {member.plan || 'Standard Plan'} • {member.phone || 'No phone'}
              </Text>
            </View>
          </View>

          {/* Due Amount Highlight Card */}
          <View style={styles.dueHighlightCard}>
            <View style={styles.dueHeaderRow}>
              <Text style={styles.dueLabel} allowFontScaling={false}>
                FEES DUE TO COLLECT
              </Text>
              <View style={styles.statusPill}>
                <Clock size={11} color="#E11D48" strokeWidth={2.2} />
                <Text style={styles.statusPillText} allowFontScaling={false}>
                  {member.dueStatusText || 'Overdue'}
                </Text>
              </View>
            </View>
            <Text style={styles.dueAmountText} allowFontScaling={false}>
              {formatRupees(member.dueAmount)}
            </Text>
          </View>

          {/* Selection Instruction */}
          <Text style={styles.sectionTitle} allowFontScaling={false}>
            CHOOSE PAYMENT METHOD
          </Text>

          {/* 2 Tactile Payment Method Options */}
          <View style={styles.optionsContainer}>
            {/* Cash Payment Option */}
            <ScalePressable
              style={[styles.optionCard, styles.cashCard]}
              onPress={() => handleSelect('CASH')}
              haptic="selection"
              scaleTo={0.97}
            >
              <View style={[styles.iconCircle, styles.cashIconCircle]}>
                <Banknote size={22} color="#059669" strokeWidth={2.2} />
              </View>

              <View style={styles.optionDetails}>
                <Text style={styles.optionTitle}>Cash Payment</Text>
                <Text style={styles.optionSubtitle}>Direct cash received at front desk</Text>
              </View>

              <View style={[styles.arrowCircle, styles.cashArrowCircle]}>
                <ChevronRight size={16} color="#059669" strokeWidth={2.4} />
              </View>
            </ScalePressable>

            {/* UPI Payment Option */}
            <ScalePressable
              style={[styles.optionCard, styles.upiCard]}
              onPress={() => handleSelect('UPI')}
              haptic="selection"
              scaleTo={0.97}
            >
              <View style={[styles.iconCircle, styles.upiIconCircle]}>
                <QrCode size={22} color="#0066FF" strokeWidth={2.2} />
              </View>

              <View style={styles.optionDetails}>
                <Text style={styles.optionTitle}>Online / UPI Transfer</Text>
                <Text style={styles.optionSubtitle}>GPay, PhonePe, Paytm or QR scan</Text>
              </View>

              <View style={[styles.arrowCircle, styles.upiArrowCircle]}>
                <ChevronRight size={16} color="#0066FF" strokeWidth={2.4} />
              </View>
            </ScalePressable>
          </View>

          {/* Dismiss / Cancel */}
          <ScalePressable
            style={styles.cancelButton}
            onPress={handleClose}
            haptic="light"
            scaleTo={0.98}
          >
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </ScalePressable>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    paddingHorizontal: 20,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.12,
        shadowRadius: 16,
      },
      android: {
        elevation: 16,
      },
      web: {
        boxShadow: '0 -8px 30px rgba(0, 0, 0, 0.12)',
        maxWidth: 520,
        width: '100%',
        alignSelf: 'center',
        borderRadius: 28,
        marginBottom: 20,
      },
    }),
  },
  handleBar: {
    width: 38,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: '#E5E7EB',
    alignSelf: 'center',
    marginBottom: 16,
  },
  closeButton: {
    position: 'absolute',
    top: 14,
    right: 18,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    paddingRight: 32,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    borderWidth: 1.5,
    borderColor: '#E0E7FF',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#4F46E5',
  },
  memberMeta: {
    flex: 1,
  },
  memberName: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
    letterSpacing: -0.3,
  },
  memberPlan: {
    fontSize: 12.5,
    color: '#6B7280',
    marginTop: 2,
    fontWeight: '500',
  },
  dueHighlightCard: {
    backgroundColor: '#FFF1F2',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FFE4E6',
    marginBottom: 18,
  },
  dueHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  dueLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#BE123C',
    letterSpacing: 0.8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#E11D48',
  },
  dueAmountText: {
    fontSize: 28,
    fontWeight: '800',
    color: '#9F1239',
    letterSpacing: -0.5,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6B7280',
    letterSpacing: 0.8,
    marginBottom: 10,
    marginLeft: 2,
  },
  optionsContainer: {
    gap: 10,
    marginBottom: 14,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1.5,
    backgroundColor: '#FFFFFF',
  },
  cashCard: {
    borderColor: 'rgba(16, 185, 129, 0.25)',
    backgroundColor: '#F0FDF4',
  },
  upiCard: {
    borderColor: 'rgba(0, 102, 255, 0.25)',
    backgroundColor: '#F0F7FF',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cashIconCircle: {
    backgroundColor: '#DCFCE7',
  },
  upiIconCircle: {
    backgroundColor: '#DBEAFE',
  },
  optionDetails: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#111827',
    letterSpacing: -0.2,
  },
  optionSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
    fontWeight: '400',
  },
  arrowCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  cashArrowCircle: {
    backgroundColor: '#DCFCE7',
  },
  upiArrowCircle: {
    backgroundColor: '#DBEAFE',
  },
  cancelButton: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  cancelButtonText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#6B7280',
  },
});
