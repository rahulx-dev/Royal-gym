import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  useSharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Fonts } from '../../constants/typography';

interface FloatingCoinProps {
  theme?: 'green' | 'pink' | 'gold';
  size?: number;
  delay?: number;
}

export const FloatingCoin: React.FC<FloatingCoinProps> = ({
  theme = 'green',
  size = 34,
  delay = 0,
}) => {
  const reducedMotion = useReducedMotion();
  const translateY = useSharedValue(0);
  const rotate = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(translateY);
      cancelAnimation(rotate);
      translateY.set(0);
      rotate.set(0);
      return;
    }

    const timeout = setTimeout(() => {
      translateY.set(
        withRepeat(
          withSequence(
            withTiming(-5, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
            withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.quad) })
          ),
          -1,
          true
        )
      );
      rotate.set(
        withRepeat(
          withSequence(
            withTiming(4, { duration: 2200, easing: Easing.inOut(Easing.quad) }),
            withTiming(-3, { duration: 2200, easing: Easing.inOut(Easing.quad) })
          ),
          -1,
          true
        )
      );
    }, delay * 1000);

    return () => {
      clearTimeout(timeout);
      cancelAnimation(translateY);
      cancelAnimation(rotate);
    };
  }, [delay, reducedMotion, translateY, rotate]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        { translateY: translateY.get() },
        { rotate: `${rotate.get()}deg` },
      ],
    };
  });

  const themeColors = {
    green: {
      outer: ['#34D399', '#059669'] as const,
      inner: ['#6EE7B7', '#10B981'] as const,
      border: 'rgba(167, 243, 208, 0.7)',
      text: '#FFFFFF',
      shadow: '#059669',
    },
    pink: {
      outer: ['#FB7185', '#E11D48'] as const,
      inner: ['#FDA4AF', '#F43F5E'] as const,
      border: 'rgba(254, 205, 211, 0.7)',
      text: '#FFFFFF',
      shadow: '#E11D48',
    },
    gold: {
      outer: ['#FBBF24', '#D97706'] as const,
      inner: ['#FDE68A', '#F59E0B'] as const,
      border: 'rgba(254, 243, 199, 0.8)',
      text: '#78350F',
      shadow: '#D97706',
    },
  }[theme];

  return (
    <Animated.View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          shadowColor: themeColors.shadow,
        },
        animatedStyle,
      ]}
    >
      <LinearGradient
        colors={themeColors.outer}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.outerRim,
          {
            borderRadius: size / 2,
            borderColor: themeColors.border,
          },
        ]}
      >
        <LinearGradient
          colors={themeColors.inner}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.innerFace,
            {
              borderRadius: (size - 4) / 2,
            },
          ]}
        >
          {/* Top light reflection */}
          <View style={styles.highlight} />
          {/* Rupee Symbol */}
          <Text
            allowFontScaling={false}
            style={[
              styles.symbol,
              {
                fontSize: size * 0.48,
                color: themeColors.text,
              },
            ]}
          >
            ₹
          </Text>
        </LinearGradient>
      </LinearGradient>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  outerRim: {
    width: '100%',
    height: '100%',
    padding: 2,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  innerFace: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  highlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '48%',
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
    borderTopLeftRadius: 100,
    borderTopRightRadius: 100,
  },
  symbol: {
    fontFamily: Fonts.semiBold,
    includeFontPadding: false,
    textAlign: 'center',
  },
});
