import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedProps,
  withTiming,
  Easing,
  useReducedMotion,
} from 'react-native-reanimated';
import { Fonts } from '../../constants/typography';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const ARC_EASE = Easing.bezier(0.23, 1, 0.32, 1);

interface AnimatedCircularProgressProps {
  value: number; // 0 to 100
  size?: number;
  strokeWidth?: number;
  showText?: boolean;
}

export const AnimatedCircularProgress: React.FC<AnimatedCircularProgressProps> = ({
  value,
  size = 40,
  strokeWidth = 4,
  showText = true,
}) => {
  const reducedMotion = useReducedMotion();
  const clampedValue = Math.min(Math.max(value, 0), 100);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const animatedOffset = useSharedValue(circumference);

  useEffect(() => {
    const target = circumference - (clampedValue / 100) * circumference;
    if (reducedMotion) {
      animatedOffset.set(target);
      return;
    }
    animatedOffset.set(
      withTiming(target, {
        duration: 550,
        easing: ARC_EASE,
      })
    );
  }, [clampedValue, circumference, animatedOffset, reducedMotion]);

  const animatedProps = useAnimatedProps(() => {
    return {
      strokeDashoffset: animatedOffset.get(),
    };
  });

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Svg width={size} height={size} style={styles.svg}>
        <Defs>
          <LinearGradient id="settlementGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#007AFF" />
            <Stop offset="100%" stopColor="#10B981" />
          </LinearGradient>
        </Defs>

        {/* Background Track */}
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#E2E8F0"
          strokeWidth={strokeWidth}
          fill="none"
          opacity={0.6}
        />

        {/* Animated Progress Arc */}
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="url(#settlementGrad)"
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeLinecap="round"
          animatedProps={animatedProps}
        />
      </Svg>

      {showText && (
        <View style={styles.textContainer}>
          <Text
            style={[
              styles.percentText,
              {
                fontFamily: Fonts.bold,
                fontSize: size <= 36 ? 8.5 : 10,
                letterSpacing: -0.4,
              },
            ]}
            allowFontScaling={false}
            numberOfLines={1}
          >
            {clampedValue}%
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  svg: {
    transform: [{ rotate: '-90deg' }],
  },
  textContainer: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  percentText: {
    fontSize: 10,
    fontFamily: Fonts.bold,
    color: '#0F172A',
    letterSpacing: -0.2,
  },
});
