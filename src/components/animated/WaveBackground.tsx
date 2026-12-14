import React, { useEffect } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  useSharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withRepeat,
  withTiming,
  Easing,
} from 'react-native-reanimated';

interface WaveBackgroundProps {
  color?: string;
  duration?: number;
}

export const WaveBackground: React.FC<WaveBackgroundProps> = ({
  color = '#10B981',
  duration = 8000,
}) => {
  const reducedMotion = useReducedMotion();
  const { width: screenWidth } = useWindowDimensions();
  const waveWidth = Math.max(screenWidth, 400);

  const translateX1 = useSharedValue(0);
  const translateX2 = useSharedValue(-waveWidth / 2);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(translateX1);
      cancelAnimation(translateX2);
      translateX1.set(0);
      translateX2.set(-waveWidth / 2);
      return;
    }

    translateX1.set(0);
    translateX2.set(-waveWidth / 2);

    translateX1.set(
      withRepeat(
        withTiming(-waveWidth, {
          duration,
          easing: Easing.linear,
        }),
        -1,
        false
      )
    );

    translateX2.set(
      withRepeat(
        withTiming(0, {
          duration: duration * 1.3,
          easing: Easing.linear,
        }),
        -1,
        false
      )
    );

    return () => {
      cancelAnimation(translateX1);
      cancelAnimation(translateX2);
    };
  }, [duration, waveWidth, reducedMotion, translateX1, translateX2]);

  const wave1Style = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: translateX1.get() }],
    };
  });

  const wave2Style = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: translateX2.get() }],
    };
  });

  return (
    <View style={styles.container} pointerEvents="none">
      {/* Wave Layer 1 */}
      <Animated.View style={[styles.waveRow, { width: waveWidth * 2 }, wave1Style]}>
        <Svg
          width={waveWidth * 2}
          height={48}
          viewBox="0 0 1000 60"
          preserveAspectRatio="none"
          style={styles.svg}
        >
          <Path
            d="M0,25 C150,55 350,-5 500,25 C650,55 850,-5 1000,25 L1000,60 L0,60 Z"
            fill={color}
            opacity={0.16}
          />
        </Svg>
      </Animated.View>

      {/* Wave Layer 2 (Opposite flow, higher frequency) */}
      <Animated.View style={[styles.waveRow, { width: waveWidth * 2 }, wave2Style]}>
        <Svg
          width={waveWidth * 2}
          height={40}
          viewBox="0 0 1000 60"
          preserveAspectRatio="none"
          style={styles.svg}
        >
          <Path
            d="M0,15 C200,45 300,5 500,20 C700,45 800,5 1000,20 L1000,60 L0,60 Z"
            fill={color}
            opacity={0.11}
          />
        </Svg>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 48,
    overflow: 'hidden',
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  waveRow: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    height: 48,
  },
  svg: {
    position: 'absolute',
    bottom: 0,
    left: 0,
  },
});