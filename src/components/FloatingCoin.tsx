import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

interface FloatingCoinProps {
  theme?: 'green' | 'pink' | 'gold';
  size?: number;
}

export const FloatingCoin: React.FC<FloatingCoinProps> = ({
  theme = 'green',
  size = 38,
}) => {
  const translateY = useSharedValue(0);
  const rotate = useSharedValue(0);

  useEffect(() => {
    translateY.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 1600, easing: Easing.inOut(Easing.quad) }),
        withTiming(2, { duration: 1600, easing: Easing.inOut(Easing.quad) })
      ),
      -1,
      true
    );

    rotate.value = withRepeat(
      withSequence(
        withTiming(4, { duration: 2000, easing: Easing.inOut(Easing.quad) }),
        withTiming(-4, { duration: 2000, easing: Easing.inOut(Easing.quad) })
      ),
      -1,
      true
    );
  }, [rotate, translateY]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        { translateY: translateY.value },
        { rotate: `${rotate.value}deg` },
      ],
    };
  });

  const getGradientColors = (): [string, string] => {
    switch (theme) {
      case 'green':
        return ['#34D399', '#059669'];
      case 'pink':
        return ['#FB7185', '#E11D48'];
      case 'gold':
      default:
        return ['#FBBF24', '#D97706'];
    }
  };

  return (
    <Animated.View style={[styles.container, { width: size, height: size }, animatedStyle]}>
      <LinearGradient
        colors={getGradientColors()}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.coin, { width: size, height: size, borderRadius: size / 2 }]}
      >
        <View style={[styles.innerRing, { borderRadius: (size - 4) / 2 }]}>
          <Text style={[styles.symbol, { fontSize: size * 0.48 }]}>₹</Text>
        </View>
      </LinearGradient>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  coin: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  innerRing: {
    width: '84%',
    height: '84%',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  symbol: {
    color: '#FFFFFF',
    fontWeight: '800',
    textAlign: 'center',
  },
});
