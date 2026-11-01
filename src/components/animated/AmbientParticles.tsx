import React, { useEffect } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
} from 'react-native-reanimated';

interface ParticleConfig {
  id: number;
  left: `${number}%`;
  top: `${number}%`;
  size: number;
  color: string;
  duration: number;
  delay: number;
}

const PARTICLES: ParticleConfig[] = [
  { id: 1, left: '14%', top: '22%', size: 5, color: '#007AFF', duration: 4200, delay: 0 },
  { id: 2, left: '76%', top: '28%', size: 6, color: '#10B981', duration: 4800, delay: 800 },
  { id: 3, left: '42%', top: '75%', size: 4, color: '#C5A059', duration: 5200, delay: 1500 },
  { id: 4, left: '88%', top: '78%', size: 5, color: '#007AFF', duration: 4600, delay: 500 },
];

const SingleParticle: React.FC<{ config: ParticleConfig }> = ({ config }) => {
  const translateY = useSharedValue(0);
  const opacity = useSharedValue(0.2);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    const timeout = setTimeout(() => {
      translateY.value = withRepeat(
        withSequence(
          withTiming(-6, { duration: config.duration / 2, easing: Easing.inOut(Easing.quad) }),
          withTiming(4, { duration: config.duration / 2, easing: Easing.inOut(Easing.quad) })
        ),
        -1,
        true
      );
      opacity.value = withRepeat(
        withSequence(
          withTiming(0.55, { duration: config.duration / 2, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.15, { duration: config.duration / 2, easing: Easing.inOut(Easing.quad) })
        ),
        -1,
        true
      );
    }, config.delay);

    return () => clearTimeout(timeout);
  }, [config, translateY, opacity]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateY: translateY.value }],
      opacity: opacity.value,
    };
  });

  return (
    <Animated.View
      style={[
        styles.particle,
        {
          left: config.left,
          top: config.top,
          width: config.size,
          height: config.size,
          borderRadius: config.size / 2,
          backgroundColor: config.color,
        },
        animatedStyle,
      ]}
    />
  );
};

export const AmbientParticles: React.FC = () => {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {PARTICLES.map((p) => (
        <SingleParticle key={p.id} config={p} />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  particle: {
    position: 'absolute',
  },
});
