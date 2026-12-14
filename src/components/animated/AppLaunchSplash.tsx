import React, { useCallback, useEffect, useRef } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  cancelAnimation,
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withDelay,
  Easing,
  ReduceMotion,
  useReducedMotion,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { RoyalCrestLogo } from '../GlassIconBadge';
import { Fonts } from '../../constants/typography';

interface AppLaunchSplashProps {
  onFinish: () => void;
}

const SPLASH_EASE = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Boutique iOS-style animated launch transition rendered cleanly on the Reanimated UI thread.
 * Plays once on cold launch once fonts and local AsyncStorage data are hydrated.
 */
export const AppLaunchSplash: React.FC<AppLaunchSplashProps> = ({ onFinish }) => {
  const reducedMotion = useReducedMotion();
  const didFinishRef = useRef(false);

  const finishOnce = useCallback(() => {
    if (didFinishRef.current) return;
    didFinishRef.current = true;
    onFinish();
  }, [onFinish]);

  const containerOpacity = useSharedValue(1);
  const containerScale = useSharedValue(1);
  const logoScale = useSharedValue(0.76);
  const logoOpacity = useSharedValue(0);
  const ringScale = useSharedValue(0.65);
  const ringOpacity = useSharedValue(0);
  const textTranslateY = useSharedValue(12);
  const textOpacity = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      finishOnce();
      return;
    }

    logoOpacity.set(withTiming(1, { duration: 220, easing: SPLASH_EASE }));
    logoScale.set(
      withSpring(1, {
        duration: 420,
        dampingRatio: 0.72,
        reduceMotion: ReduceMotion.System,
      })
    );

    ringOpacity.set(
      withDelay(
        80,
        withTiming(0.55, { duration: 300, easing: SPLASH_EASE })
      )
    );
    ringScale.set(
      withDelay(
        80,
        withTiming(1.38, { duration: 580, easing: SPLASH_EASE })
      )
    );

    textOpacity.set(
      withDelay(110, withTiming(1, { duration: 260, easing: SPLASH_EASE }))
    );
    textTranslateY.set(
      withDelay(110, withTiming(0, { duration: 280, easing: SPLASH_EASE }))
    );

    const exitTimer = setTimeout(() => {
      containerScale.set(withTiming(1.035, { duration: 240, easing: SPLASH_EASE }));
      containerOpacity.set(
        withTiming(0, { duration: 240, easing: SPLASH_EASE }, (finished) => {
          if (finished) {
            scheduleOnRN(finishOnce);
          }
        })
      );
    }, 760);

    // Safety fallback so splash overlay can never stay stuck if exit animation is interrupted
    const fallbackTimer = setTimeout(() => {
      finishOnce();
    }, 1400);

    return () => {
      clearTimeout(exitTimer);
      clearTimeout(fallbackTimer);
      cancelAnimation(containerOpacity);
      cancelAnimation(containerScale);
      cancelAnimation(logoScale);
      cancelAnimation(logoOpacity);
      cancelAnimation(ringScale);
      cancelAnimation(ringOpacity);
      cancelAnimation(textTranslateY);
      cancelAnimation(textOpacity);
    };
  }, [
    reducedMotion,
    finishOnce,
    containerOpacity,
    containerScale,
    logoScale,
    logoOpacity,
    ringScale,
    ringOpacity,
    textTranslateY,
    textOpacity,
  ]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.get(),
    transform: [{ scale: containerScale.get() }],
  }));

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.get(),
    transform: [{ scale: logoScale.get() }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.get() * (1 - (ringScale.get() - 0.65) * 0.9),
    transform: [{ scale: ringScale.get() }],
  }));

  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.get(),
    transform: [{ translateY: textTranslateY.get() }],
  }));

  return (
    <Animated.View style={[styles.overlay, containerStyle]} pointerEvents="none">
      <LinearGradient
        colors={['#EEF3FB', '#F8FAFF', '#EEF3FB']}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.centerContent}>
        <View style={styles.logoWrap}>
          <Animated.View style={[styles.haloRing, ringStyle]} />
          <Animated.View style={logoStyle}>
            <RoyalCrestLogo mode="dumbbell" size={76} showCrownSeal />
          </Animated.View>
        </View>

        <Animated.View style={[styles.brandBlock, textStyle]}>
          <Text style={styles.brandTitle} allowFontScaling={false}>
            Royal Gym
          </Text>
          <View style={styles.pillBadge}>
            <Text style={styles.pillText} allowFontScaling={false}>
              MANAGEMENT STUDIO
            </Text>
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 9999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoWrap: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  haloRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderColor: 'rgba(0, 102, 255, 0.35)',
    backgroundColor: 'rgba(0, 122, 255, 0.06)',
  },
  brandBlock: {
    alignItems: 'center',
  },
  brandTitle: {
    fontSize: 30,
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.7,
    color: '#0F172A',
    marginBottom: 8,
  },
  pillBadge: {
    backgroundColor: 'rgba(0, 102, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(0, 102, 255, 0.16)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  pillText: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
    color: '#0066FF',
    letterSpacing: 1.5,
  },
});
