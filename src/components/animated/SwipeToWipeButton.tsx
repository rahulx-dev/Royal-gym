import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { CreditCard, ChevronsLeft, Trash2 } from 'lucide-react-native';
import { ScalePressable } from './ScalePressable';
import { Fonts } from '../../constants/typography';
import { playTaptic } from '../../utils/haptics';

interface SwipeToWipeButtonProps {
  label: string;
  onPress: () => void;
  onSwipeWipe: () => void;
  variant?: 'due' | 'advance';
  resetToken?: string | number;
}

const WIPE_EASE = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * Interactive primary CTA button:
 * - Tap normally to record payment (`onPress`)
 * - Slide left past threshold to silently wipe the due or advance with zero record (`onSwipeWipe`)
 */
export const SwipeToWipeButton: React.FC<SwipeToWipeButtonProps> = ({
  label,
  onPress,
  onSwipeWipe,
  variant = 'due',
  resetToken,
}) => {
  const reducedMotion = useReducedMotion();

  const widthSv = useSharedValue(0);
  const translateX = useSharedValue(0);
  const passedThreshold = useSharedValue(false);
  const isWiping = useSharedValue(false);
  const currentKey = `${label}|${String(resetToken ?? '')}`;
  const [pendingWipeKey, setPendingWipeKey] = useState<string | null>(null);

  useEffect(() => {
    isWiping.set(false);
    passedThreshold.set(false);
    translateX.set(0);
  }, [label, resetToken, isWiping, passedThreshold, translateX]);

  useEffect(() => {
    if (pendingWipeKey !== currentKey) return;
    const timer = setTimeout(() => {
      isWiping.set(false);
      passedThreshold.set(false);
      translateX.set(
        withSpring(0, {
          damping: 22,
          stiffness: 300,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        })
      );
      setPendingWipeKey(null);
    }, 950);
    return () => clearTimeout(timer);
  }, [pendingWipeKey, currentKey, isWiping, passedThreshold, translateX]);

  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width;
      if (w > 0 && Math.abs(w - widthSv.get()) > 0.5) {
        widthSv.set(w);
      }
    },
    [widthSv]
  );

  const fireThresholdHaptic = useCallback(() => {
    playTaptic('medium');
  }, []);

  const triggerWipe = useCallback(() => {
    playTaptic('warning');
    onSwipeWipe();
    setPendingWipeKey(currentKey);
  }, [onSwipeWipe, currentKey]);

  const panGesture = Gesture.Pan()
    .activeOffsetX([-16, 16])
    .failOffsetY([-10, 10])
    .onUpdate((e) => {
      'worklet';
      if (isWiping.get()) return;
      const w = widthSv.get() || 300;
      const nextX = e.translationX > 0 ? e.translationX * 0.12 : Math.max(-w, e.translationX);
      translateX.set(nextX);

      const threshold = Math.max(110, w * 0.42);
      const isPast = -nextX >= threshold;
      if (isPast !== passedThreshold.get()) {
        passedThreshold.set(isPast);
        if (isPast) {
          scheduleOnRN(fireThresholdHaptic);
        }
      }
    })
    .onEnd(() => {
      'worklet';
      if (isWiping.get()) return;
      const w = widthSv.get() || 300;
      const threshold = Math.max(110, w * 0.42);

      if (-translateX.get() >= threshold) {
        isWiping.set(true);
        if (reducedMotion) {
          translateX.set(-w);
          scheduleOnRN(triggerWipe);
          return;
        }
        translateX.set(
          withTiming(-w, { duration: 160, easing: WIPE_EASE }, (finished) => {
            if (finished) {
              scheduleOnRN(triggerWipe);
            }
          })
        );
      } else {
        passedThreshold.set(false);
        translateX.set(
          withSpring(0, {
            damping: 22,
            stiffness: 300,
            overshootClamping: true,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
    });

  const frontButtonStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }],
  }));

  const revealTrackStyle = useAnimatedStyle(() => {
    const dragged = Math.max(0, -translateX.get());
    const w = widthSv.get() || 300;
    const threshold = Math.max(110, w * 0.42);
    const opacity = interpolate(dragged, [0, 12, 36], [0, 0.85, 1]);
    const backgroundColor = interpolateColor(
      dragged,
      [0, threshold * 0.75, threshold],
      ['#334155', '#9F1239', '#E11D48']
    );
    return {
      opacity,
      backgroundColor,
    };
  });

  const slidePromptStyle = useAnimatedStyle(() => ({
    opacity: passedThreshold.get() ? 0 : 1,
  }));

  const releasePromptStyle = useAnimatedStyle(() => ({
    opacity: passedThreshold.get() ? 1 : 0,
  }));

  return (
    <View style={styles.wrapper} onLayout={handleLayout}>
      {/* Underlying Wipe Track (hidden at rest, fades in as user slides left) */}
      <Animated.View style={[styles.revealTrack, revealTrackStyle]} pointerEvents="none">
        <View style={styles.revealContent}>
          <Trash2 size={18} color="#FFFFFF" strokeWidth={2.3} />
          <View style={styles.revealLabelSlot}>
            <Animated.Text
              style={[styles.revealText, releasePromptStyle]}
              numberOfLines={1}
              allowFontScaling={false}
            >
              Release to wipe (no record)
            </Animated.Text>
            <Animated.Text
              style={[styles.revealText, styles.revealOverlayText, slidePromptStyle]}
              numberOfLines={1}
              allowFontScaling={false}
            >
              {variant === 'advance' ? 'Slide left to wipe advance' : 'Slide left to wipe due'}
            </Animated.Text>
          </View>
        </View>
      </Animated.View>

      {/* Foreground Draggable Clear Due / Pay Advance CTA */}
      <GestureDetector gesture={panGesture} touchAction="pan-y">
        <Animated.View style={frontButtonStyle}>
          <ScalePressable
            style={[styles.ctaButton, variant === 'advance' && styles.ctaButtonAdvance]}
            onPress={onPress}
            haptic="light"
          >
            <View style={styles.ctaMainGroup}>
              <CreditCard size={19} color="#FFFFFF" strokeWidth={2.2} />
              <Text
                style={styles.ctaText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {label}
              </Text>
            </View>
            <View style={styles.wipeHintPill}>
              <ChevronsLeft size={13} color="rgba(255,255,255,0.92)" strokeWidth={2.3} />
              <Text style={styles.wipeHintText} allowFontScaling={false}>
                Wipe
              </Text>
            </View>
          </ScalePressable>
        </Animated.View>
      </GestureDetector>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
  },
  revealTrack: {
    ...StyleSheet.absoluteFill,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingHorizontal: 18,
  },
  revealContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  revealLabelSlot: {
    position: 'relative',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  revealText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontFamily: Fonts.semiBold,
    includeFontPadding: false,
  },
  revealOverlayText: {
    position: 'absolute',
    right: 0,
  },
  ctaButton: {
    backgroundColor: '#E11D48',
    borderRadius: 18,
    paddingVertical: 15,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    shadowColor: '#E11D48',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 4,
  },
  ctaButtonAdvance: {
    backgroundColor: '#10B981',
    shadowColor: '#10B981',
  },
  ctaMainGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontFamily: Fonts.bold,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  wipeHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexShrink: 0,
  },
  wipeHintText: {
    color: 'rgba(255, 255, 255, 0.94)',
    fontSize: 11,
    fontFamily: Fonts.semiBold,
    includeFontPadding: false,
  },
});
