import React, { memo, useCallback } from 'react';
import { Pressable, PressableProps, StyleProp, ViewStyle, GestureResponderEvent } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  Easing,
  ReduceMotion,
  useReducedMotion,
} from 'react-native-reanimated';
import { playTaptic } from '../../utils/haptics';

interface ScalePressableProps extends PressableProps {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error' | 'none';
  children: React.ReactNode;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const PRESS_EASE = Easing.bezier(0.23, 1, 0.32, 1);

const ScalePressableInner: React.FC<ScalePressableProps> = ({
  style,
  scaleTo = 0.97,
  haptic = 'light',
  onPressIn,
  onPressOut,
  children,
  ...props
}) => {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scale.get() }],
    };
  });

  const handlePressIn = useCallback(
    (e: GestureResponderEvent) => {
      if (!reducedMotion) {
        scale.set(
          withTiming(scaleTo, {
            duration: 110,
            easing: PRESS_EASE,
          })
        );
      }
      if (haptic !== 'none') {
        playTaptic(haptic);
      }
      if (onPressIn) {
        onPressIn(e);
      }
    },
    [reducedMotion, scale, scaleTo, haptic, onPressIn]
  );

  const handlePressOut = useCallback(
    (e: GestureResponderEvent) => {
      if (!reducedMotion) {
        scale.set(
          withSpring(1, {
            duration: 240,
            dampingRatio: 0.82,
            reduceMotion: ReduceMotion.System,
          })
        );
      }
      if (onPressOut) {
        onPressOut(e);
      }
    },
    [reducedMotion, scale, onPressOut]
  );

  return (
    <AnimatedPressable
      {...props}
      pressRetentionOffset={{ top: 12, bottom: 12, left: 12, right: 12 }}
      style={[style, animatedStyle]}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
    >
      {children}
    </AnimatedPressable>
  );
};

export const ScalePressable = memo(ScalePressableInner);
