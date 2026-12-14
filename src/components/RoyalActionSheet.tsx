import React, { useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import LottieView from 'lottie-react-native';
import { ANIMATION_ASSETS } from '../constants/animations';
import { playTaptic } from '../utils/haptics';
import { Fonts } from '../constants/typography';
import { GlassPrimaryButton, GlassRoseButton } from '../constants/glass';
import { ScalePressable } from './animated/ScalePressable';

const SHEET_EASE = Easing.bezier(0.23, 1, 0.32, 1);

export interface RoyalActionSheetOption {
  id: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  iconBgColor?: string;
  destructive?: boolean;
  onPress: () => void;
}

export interface RoyalActionSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: RoyalActionSheetOption[];
  onCancel: () => void;
  cancelText?: string;
  inline?: boolean;
}

export const RoyalActionSheet: React.FC<RoyalActionSheetProps> = ({
  visible,
  title,
  subtitle,
  options,
  onCancel,
  cancelText = 'Cancel',
  inline = false,
}) => {
  const reducedMotion = useReducedMotion();
  const backdropOpacity = useSharedValue(0);
  const sheetTranslateY = useSharedValue(40);

  useEffect(() => {
    if (!visible) return;
    if (reducedMotion) {
      backdropOpacity.set(1);
      sheetTranslateY.set(0);
      return;
    }
    backdropOpacity.set(0);
    sheetTranslateY.set(40);
    backdropOpacity.set(withTiming(1, { duration: 180, easing: SHEET_EASE }));
    sheetTranslateY.set(
      withSpring(0, { damping: 24, stiffness: 300, reduceMotion: ReduceMotion.System })
    );
  }, [visible, reducedMotion, backdropOpacity, sheetTranslateY]);

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const cardAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetTranslateY.get() }],
  }));

  if (!visible) return null;

  const content = (
    <Animated.View style={[styles.backdrop, backdropAnimStyle]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
      <Animated.View style={[styles.card, cardAnimStyle]}>
        {/* Subtle Top iOS Drag Indicator Handle */}
        <View style={styles.dragHandle} />

        {/* Sheet Header Title */}
        <Text style={styles.title}>{title}</Text>
        {Boolean(subtitle) && <Text style={styles.headerSubtitle}>{subtitle}</Text>}

        {/* Action Options List */}
        <View style={styles.optionsList}>
          {options.map((opt) => (
            <ScalePressable
              key={opt.id}
              style={styles.optionRow}
              scaleTo={0.98}
              haptic="none"
              onPress={() => {
                if (opt.destructive) {
                  playTaptic('warning');
                } else {
                  playTaptic('selection');
                }
                opt.onPress();
              }}
            >
              {/* Circle Icon Badge */}
              <View
                style={[
                  styles.iconCircle,
                  { backgroundColor: opt.iconBgColor || (opt.destructive ? '#FF3B30' : '#007AFF') },
                ]}
              >
                {opt.icon}
              </View>

              {/* Text Content */}
              <View style={styles.textCol}>
                <Text style={[styles.optionTitle, opt.destructive && styles.destructiveTitle]}>
                  {opt.title}
                </Text>
                {Boolean(opt.subtitle) && (
                  <Text style={styles.optionSubtitle}>{opt.subtitle}</Text>
                )}
              </View>
            </ScalePressable>
          ))}
        </View>

        {/* Centered iOS Cancel Button */}
        <ScalePressable
          style={styles.cancelBtn}
          scaleTo={0.97}
          haptic="none"
          onPress={() => {
            playTaptic('light');
            onCancel();
          }}
        >
          <Text style={styles.cancelText}>{cancelText}</Text>
        </ScalePressable>
      </Animated.View>
    </Animated.View>
  );

  if (inline) {
    return <View style={styles.inlineOverlay}>{content}</View>;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      {content}
    </Modal>
  );
};

export interface RoyalAlertDialogProps {
  visible: boolean;
  title: string;
  message: string;
  icon?: React.ReactNode;
  iconBgColor?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel?: () => void;
  destructive?: boolean;
  inline?: boolean;
}

export const RoyalAlertDialog: React.FC<RoyalAlertDialogProps> = ({
  visible,
  title,
  message,
  icon,
  iconBgColor = '#007AFF',
  confirmText = 'OK',
  cancelText,
  onConfirm,
  onCancel,
  destructive = false,
  inline = false,
}) => {
  const reducedMotion = useReducedMotion();
  const backdropOpacity = useSharedValue(0);
  const dialogScale = useSharedValue(0.94);

  useEffect(() => {
    if (!visible) return;
    if (reducedMotion) {
      backdropOpacity.set(1);
      dialogScale.set(1);
      return;
    }
    backdropOpacity.set(0);
    dialogScale.set(0.94);
    backdropOpacity.set(withTiming(1, { duration: 170, easing: SHEET_EASE }));
    dialogScale.set(
      withSpring(1, { damping: 24, stiffness: 320, reduceMotion: ReduceMotion.System })
    );
  }, [visible, reducedMotion, backdropOpacity, dialogScale]);

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const dialogAnimStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
    transform: [{ scale: dialogScale.get() }],
  }));

  if (!visible) return null;

  const content = (
    <Animated.View style={[styles.backdrop, backdropAnimStyle]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onCancel || onConfirm} />
      <Animated.View style={[styles.card, dialogAnimStyle]}>
        <View style={styles.dragHandle} />

        {destructive ? (
          <View style={styles.deleteLottieContainer}>
            <LottieView
              source={ANIMATION_ASSETS.delete}
              autoPlay
              loop={false}
              style={styles.deleteLottie}
            />
          </View>
        ) : Boolean(icon) ? (
          <View style={[styles.iconCircle, { backgroundColor: iconBgColor, alignSelf: 'center', marginBottom: 14 }]}>
            {icon}
          </View>
        ) : null}

        <Text style={styles.title}>{title}</Text>
        <Text style={styles.headerSubtitle}>{message}</Text>

        <View style={styles.dialogButtonsContainer}>
          <ScalePressable
            style={[
              styles.dialogPrimaryBtn,
              destructive ? styles.destructiveBtn : styles.primaryBtn,
            ]}
            scaleTo={0.97}
            haptic="none"
            onPress={() => {
              if (destructive) playTaptic('warning');
              else playTaptic('selection');
              onConfirm();
            }}
          >
            <Text style={styles.dialogPrimaryBtnText}>{confirmText}</Text>
          </ScalePressable>

          {Boolean(cancelText && onCancel) && (
            <ScalePressable
              style={styles.cancelBtn}
              scaleTo={0.97}
              haptic="none"
              onPress={() => {
                playTaptic('light');
                onCancel?.();
              }}
            >
              <Text style={styles.cancelText}>{cancelText}</Text>
            </ScalePressable>
          )}
        </View>
      </Animated.View>
    </Animated.View>
  );

  if (inline) {
    return <View style={styles.inlineOverlay}>{content}</View>;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel || onConfirm}
      statusBarTranslucent
    >
      {content}
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 16,
  },
  inlineOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 9999,
  },
  card: {
    backgroundColor: Platform.OS === 'android' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.90)',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.9)' : 'rgba(255, 255, 255, 0.96)',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 28,
    elevation: 12,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(24px) saturate(180%)',
      },
    }),
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    alignSelf: 'center',
    marginBottom: 18,
  },
  title: {
    fontSize: 18,
    fontFamily: Fonts.extraBold,
    color: '#111827',
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  headerSubtitle: {
    fontSize: 13,
    fontFamily: Fonts.regular,
    color: '#6B7280',
    textAlign: 'center',
    marginBottom: 16,
    paddingHorizontal: 10,
    lineHeight: 18,
  },
  optionsList: {
    marginTop: 10,
    marginBottom: 8,
    gap: 16,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 4,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  textCol: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 16,
    fontFamily: Fonts.bold,
    color: '#111827',
    letterSpacing: -0.2,
  },
  destructiveTitle: {
    color: '#111827',
  },
  optionSubtitle: {
    fontSize: 13,
    fontFamily: Fonts.regular,
    color: '#6B7280',
    marginTop: 2,
    lineHeight: 18,
  },
  cancelBtn: {
    marginTop: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 17,
    fontFamily: Fonts.semiBold,
    color: '#007AFF',
  },
  dialogButtonsContainer: {
    marginTop: 20,
    gap: 4,
  },
  dialogPrimaryBtn: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    ...GlassPrimaryButton,
  },
  destructiveBtn: {
    ...GlassRoseButton,
  },
  dialogPrimaryBtnText: {
    fontSize: 16,
    fontFamily: Fonts.bold,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  deleteLottieContainer: {
    width: 68,
    height: 68,
    alignSelf: 'center',
    marginBottom: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteLottie: {
    width: 68,
    height: 68,
  },
});
