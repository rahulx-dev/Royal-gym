import React, { memo, useCallback, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  ReduceMotion,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { scheduleOnRN } from 'react-native-worklets';
import { Check, CreditCard, MessageCircle, Phone } from 'lucide-react-native';
import { ScalePressable } from './ScalePressable';
import { Fonts } from '../../constants/typography';
import { playTaptic } from '../../utils/haptics';

interface SwipeableMemberRowProps {
  children: React.ReactNode;
  hasDue: boolean;
  isArchived?: boolean;
  phone?: string;
  onPay?: () => void;
  onWhatsApp?: () => void;
  onCall?: () => void;
  onRowOpen?: (methods: SwipeableMethods | null) => void;
  onRowClose?: (methods: SwipeableMethods | null) => void;
  containerStyle?: StyleProp<ViewStyle>;
  childrenContainerStyle?: StyleProp<ViewStyle>;
  cardRadius?: number;
}

const ACTION_BTN_WIDTH = 78;
const SNAP_SPRING = {
  damping: 24,
  stiffness: 300,
  overshootClamping: true,
  reduceMotion: ReduceMotion.System,
} as const;

const SwipeableMemberRowInner: React.FC<SwipeableMemberRowProps> = ({
  children,
  hasDue,
  isArchived = false,
  phone,
  onPay,
  onWhatsApp,
  onCall,
  onRowOpen,
  onRowClose,
  containerStyle,
  childrenContainerStyle,
  cardRadius = 0,
}) => {
  const hasPhone = Boolean(phone && phone.replace(/\D/g, '').length >= 7);
  const canSwipeRight = !isArchived && Boolean(onPay);
  const hasWhatsApp = Boolean(onWhatsApp);
  const hasCall = Boolean(onCall);
  const canSwipeLeft = !isArchived && hasPhone && (hasWhatsApp || hasCall);

  const leftWidth = canSwipeRight ? ACTION_BTN_WIDTH : 0;
  const rightWidth = canSwipeLeft
    ? (hasWhatsApp ? ACTION_BTN_WIDTH : 0) + (hasCall ? ACTION_BTN_WIDTH : 0)
    : 0;

  const translateX = useSharedValue(0);
  const dragStartX = useSharedValue(0);
  const [isRowOpen, setIsRowOpen] = useState(false);

  const notifyClose = useCallback(() => {
    setIsRowOpen(false);
  }, []);

  const methods = useMemo<SwipeableMethods>(
    () => ({
      close: () => {
        translateX.set(withSpring(0, SNAP_SPRING));
        setIsRowOpen(false);
      },
      openLeft: () => {
        if (leftWidth <= 0) return;
        translateX.set(withSpring(leftWidth, SNAP_SPRING));
        setIsRowOpen(true);
      },
      openRight: () => {
        if (rightWidth <= 0) return;
        translateX.set(withSpring(-rightWidth, SNAP_SPRING));
        setIsRowOpen(true);
      },
      reset: () => {
        translateX.set(0);
        setIsRowOpen(false);
      },
    }),
    [leftWidth, rightWidth, translateX]
  );

  const notifyOpen = useCallback(() => {
    setIsRowOpen(true);
    playTaptic('selection');
    onRowOpen?.(methods);
  }, [methods, onRowOpen]);

  const handleNotifyClose = useCallback(() => {
    notifyClose();
    onRowClose?.(methods);
  }, [methods, notifyClose, onRowClose]);

  const closeAndRun = useCallback(
    (cb?: () => void) => {
      methods.close();
      onRowClose?.(methods);
      if (cb) cb();
    },
    [methods, onRowClose]
  );

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(canSwipeRight || canSwipeLeft)
        .activeOffsetX([-30, 30])
        .failOffsetY([-8, 8])
        .onStart(() => {
          'worklet';
          dragStartX.set(translateX.get());
        })
        .onUpdate((e) => {
          'worklet';
          const raw = dragStartX.get() + e.translationX;
          const clamped = Math.max(-rightWidth, Math.min(leftWidth, raw));
          translateX.set(clamped);
        })
        .onEnd((e) => {
          'worklet';
          const curX = translateX.get();
          const startX = dragStartX.get();
          let toValue = 0;

          if (startX === 0) {
            if (
              leftWidth > 0 &&
              (curX >= 48 || (e.translationX > 24 && e.velocityX > 480))
            ) {
              toValue = leftWidth;
            } else if (
              rightWidth > 0 &&
              (-curX >= 52 || (-e.translationX > 24 && -e.velocityX > 480))
            ) {
              toValue = -rightWidth;
            }
          } else if (startX > 0) {
            if (curX >= leftWidth - 24 && e.velocityX >= -350) {
              toValue = leftWidth;
            }
          } else {
            if (curX <= -rightWidth + 24 && e.velocityX <= 350) {
              toValue = -rightWidth;
            }
          }

          translateX.set(withSpring(toValue, SNAP_SPRING));
          if (toValue !== 0) {
            scheduleOnRN(notifyOpen);
          } else {
            scheduleOnRN(handleNotifyClose);
          }
        }),
    [
      canSwipeLeft,
      canSwipeRight,
      dragStartX,
      handleNotifyClose,
      leftWidth,
      notifyOpen,
      rightWidth,
      translateX,
    ]
  );

  const foregroundStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }],
  }));

  const leftActionsStyle = useAnimatedStyle(() => {
    const x = translateX.get();
    const opacity = leftWidth > 0 ? interpolate(x, [0, 12, leftWidth], [0, 0.9, 1]) : 0;
    const tx = leftWidth > 0 ? interpolate(x, [0, leftWidth], [-12, 0]) : -12;
    return {
      opacity,
      transform: [{ translateX: tx }],
      pointerEvents: x > 2 ? 'auto' : 'none',
    };
  });

  const rightActionsStyle = useAnimatedStyle(() => {
    const x = translateX.get();
    const opacity = rightWidth > 0 ? interpolate(-x, [0, 12, rightWidth], [0, 0.9, 1]) : 0;
    const tx = rightWidth > 0 ? interpolate(-x, [0, rightWidth], [12, 0]) : 12;
    return {
      opacity,
      transform: [{ translateX: tx }],
      pointerEvents: x < -2 ? 'auto' : 'none',
    };
  });

  if (isArchived || (!canSwipeRight && !canSwipeLeft)) {
    return <View style={containerStyle}>{children}</View>;
  }

  return (
    <GestureDetector gesture={panGesture} touchAction="pan-y">
      <View
        style={[
          styles.swipeContainer,
          cardRadius > 0 && { borderRadius: cardRadius },
          containerStyle,
        ]}
      >
        {canSwipeRight && (
          <Animated.View style={[styles.leftTray, leftActionsStyle]}>
            <View style={styles.actionsStrip}>
              <ScalePressable
                style={[
                  styles.actionBtn,
                  hasDue ? styles.payActionBtn : styles.collectActionBtn,
                ]}
                onPress={() => closeAndRun(onPay)}
                scaleTo={0.95}
                haptic="medium"
              >
                {hasDue ? (
                  <Check size={18} color="#FFFFFF" strokeWidth={2.7} />
                ) : (
                  <CreditCard size={18} color="#FFFFFF" strokeWidth={2.3} />
                )}
                <Text style={styles.actionLabel} numberOfLines={1} allowFontScaling={false}>
                  {hasDue ? 'Pay' : 'Collect'}
                </Text>
              </ScalePressable>
            </View>
          </Animated.View>
        )}

        {canSwipeLeft && (
          <Animated.View style={[styles.rightTray, rightActionsStyle]}>
            <View style={styles.actionsStrip}>
              {onWhatsApp && (
                <ScalePressable
                  style={[styles.actionBtn, styles.whatsappActionBtn]}
                  onPress={() => closeAndRun(onWhatsApp)}
                  scaleTo={0.95}
                  haptic="light"
                >
                  <MessageCircle size={18} color="#FFFFFF" strokeWidth={2.3} />
                  <Text style={styles.actionLabel} numberOfLines={1} allowFontScaling={false}>
                    WhatsApp
                  </Text>
                </ScalePressable>
              )}
              {onCall && (
                <ScalePressable
                  style={[styles.actionBtn, styles.callActionBtn]}
                  onPress={() => closeAndRun(onCall)}
                  scaleTo={0.95}
                  haptic="light"
                >
                  <Phone size={18} color="#FFFFFF" strokeWidth={2.3} />
                  <Text style={styles.actionLabel} numberOfLines={1} allowFontScaling={false}>
                    Call
                  </Text>
                </ScalePressable>
              )}
            </View>
          </Animated.View>
        )}

        <Animated.View
          style={[
            Platform.OS === 'android' ? styles.foregroundAndroid : styles.foregroundGlass,
            childrenContainerStyle,
            foregroundStyle,
          ]}
        >
          {children}
          {isRowOpen && (
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => closeAndRun()}
              accessibilityLabel="Close swipe actions"
            />
          )}
        </Animated.View>
      </View>
    </GestureDetector>
  );
};

export const SwipeableMemberRow = memo(SwipeableMemberRowInner);

const styles = StyleSheet.create({
  swipeContainer: {
    overflow: 'hidden',
    position: 'relative',
  },
  leftTray: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  rightTray: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
  },
  foregroundAndroid: {
    backgroundColor: '#FFFFFF',
  },
  foregroundGlass: {
    backgroundColor: '#FAFBFD',
  },
  actionsStrip: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: '100%',
  },
  actionBtn: {
    width: ACTION_BTN_WIDTH,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  payActionBtn: {
    backgroundColor: '#10B981',
  },
  collectActionBtn: {
    backgroundColor: '#0066FF',
  },
  whatsappActionBtn: {
    backgroundColor: '#16A34A',
  },
  callActionBtn: {
    backgroundColor: '#007AFF',
  },
  actionLabel: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontFamily: Fonts.semiBold,
    letterSpacing: 0.1,
    includeFontPadding: false,
  },
});
