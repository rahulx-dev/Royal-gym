import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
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
  { id: 3, left: '42%', top: '75%', size: 4, color: '#6366F1', duration: 5200, delay: 1500 },
  { id: 4, left: '88%', top: '78%', size: 5, color: '#007AFF', duration: 4600, delay: 500 },
];

const SingleParticle: React.FC<{ config: ParticleConfig }> = ({ config }) => {
  const reducedMotion = useReducedMotion();
  const translateY = useSharedValue(0);
  const opacity = useSharedValue(0.2);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(translateY);
      cancelAnimation(opacity);
      translateY.set(0);
      opacity.set(0.2);
      return;
    }

    const timeout = setTimeout(() => {
      translateY.set(
        withRepeat(
          withSequence(
            withTiming(-6, { duration: config.duration / 2, easing: Easing.inOut(Easing.quad) }),
            withTiming(4, { duration: config.duration / 2, easing: Easing.inOut(Easing.quad) })
          ),
          -1,
          true
        )
      );
      opacity.set(
        withRepeat(
          withSequence(
            withTiming(0.55, { duration: config.duration / 2, easing: Easing.inOut(Easing.quad) }),
            withTiming(0.15, { duration: config.duration / 2, easing: Easing.inOut(Easing.quad) })
          ),
          -1,
          true
        )
      );
    }, config.delay);

    return () => {
      clearTimeout(timeout);
      cancelAnimation(translateY);
      cancelAnimation(opacity);
    };
  }, [config, reducedMotion, translateY, opacity]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateY: translateY.get() }],
      opacity: opacity.get(),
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
