import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
  LayoutChangeEvent,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  Easing,
  ReduceMotion,
  useReducedMotion,
} from 'react-native-reanimated';
import { Tabs } from 'expo-router';
import { playTaptic } from '../utils/haptics';
import { Fonts } from '../constants/typography';

export type GlassTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const TAB_BAR_HORIZONTAL_PADDING = 6;
const PRESS_EASE = Easing.bezier(0.23, 1, 0.32, 1);

interface TabItemProps {
  routeKey: string;
  label: string;
  isFocused: boolean;
  badge?: string | number;
  icon: React.ReactNode;
  onPress: () => void;
  onLongPress: () => void;
  reducedMotion: boolean;
}

const GlassTabItem: React.FC<TabItemProps> = ({
  label,
  isFocused,
  badge,
  icon,
  onPress,
  onLongPress,
  reducedMotion,
}) => {
  const pressScale = useSharedValue(1);
  const focusProgress = useSharedValue(isFocused ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      focusProgress.set(isFocused ? 1 : 0);
      return;
    }
    focusProgress.set(
      withTiming(isFocused ? 1 : 0, {
        duration: 160,
        easing: PRESS_EASE,
      })
    );
  }, [isFocused, reducedMotion, focusProgress]);

  const animatedWrapStyle = useAnimatedStyle(() => {
    const scale = pressScale.get();
    const activeProg = focusProgress.get();
    const lift = -1.5 * activeProg;
    return {
      transform: [{ translateY: lift }, { scale }],
    };
  });

  const animatedHaloStyle = useAnimatedStyle(() => {
    const prog = focusProgress.get();
    return {
      opacity: prog * 0.85,
      transform: [{ scale: 0.72 + 0.28 * prog }],
    };
  });

  const handlePressIn = () => {
    if (!reducedMotion) {
      pressScale.set(withTiming(0.94, { duration: 80, easing: PRESS_EASE }));
    }
  };

  const handlePressOut = () => {
    if (!reducedMotion) {
      pressScale.set(
        withSpring(1, {
          duration: 190,
          dampingRatio: 0.84,
          reduceMotion: ReduceMotion.System,
        })
      );
    }
  };

  const badgeText =
    badge !== undefined && badge !== null
      ? typeof badge === 'number' && badge > 99
        ? '99+'
        : String(badge)
      : null;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={isFocused ? { selected: true } : {}}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      style={styles.tabButton}
    >
      <Animated.View style={[styles.tabInner, animatedWrapStyle]} pointerEvents="none">
        <View style={styles.iconWrapper}>
          <Animated.View style={[styles.iconHalo, animatedHaloStyle]} />
          {icon}
          {badgeText !== null && (
            <View style={styles.badgePill}>
              <Text style={styles.badgeText} allowFontScaling={false} numberOfLines={1}>
                {badgeText}
              </Text>
            </View>
          )}
        </View>
        <Text
          style={[
            styles.tabLabel,
            isFocused ? styles.tabLabelActive : styles.tabLabelInactive,
          ]}
          numberOfLines={1}
          ellipsizeMode="tail"
          allowFontScaling={false}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
};

export const GlassFloatingTabBar: React.FC<GlassTabBarProps> = ({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}) => {
  const reducedMotion = useReducedMotion();
  const [barWidth, setBarWidth] = useState(0);
  const prevIndexRef = useRef<number>(-1);

  const visibleRoutes = state.routes.filter((route) => {
    const opts = descriptors[route.key]?.options as { hidden?: boolean } | undefined;
    return !opts?.hidden;
  });

  const activeVisibleIndex = Math.max(
    0,
    visibleRoutes.findIndex((r) => r.key === state.routes[state.index]?.key)
  );

  const pillX = useSharedValue(TAB_BAR_HORIZONTAL_PADDING);
  const pillWidth = useSharedValue(0);

  useEffect(() => {
    if (barWidth <= 0 || visibleRoutes.length === 0) return;
    const innerWidth = barWidth - TAB_BAR_HORIZONTAL_PADDING * 2;
    const slotWidth = innerWidth / visibleRoutes.length;
    const targetX = TAB_BAR_HORIZONTAL_PADDING + activeVisibleIndex * slotWidth;

    pillWidth.set(slotWidth);
    const hasMoved = prevIndexRef.current !== -1 && prevIndexRef.current !== activeVisibleIndex;
    prevIndexRef.current = activeVisibleIndex;

    if (reducedMotion || !hasMoved) {
      pillX.set(targetX);
      return;
    }

    pillX.set(
      withSpring(targetX, {
        duration: 240,
        dampingRatio: 0.86,
        overshootClamping: true,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [barWidth, activeVisibleIndex, visibleRoutes.length, reducedMotion, pillX, pillWidth]);

  const animatedPillStyle = useAnimatedStyle(() => ({
    width: pillWidth.get(),
    transform: [{ translateX: pillX.get() }],
    opacity: pillWidth.get() > 0 ? 1 : 0,
  }));

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - barWidth) > 0.5) {
      setBarWidth(w);
    }
  };

  const bottomOffset = Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 12);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.dockWrapper, { bottom: bottomOffset }]}
    >
      <View style={styles.glassCapsule} pointerEvents="auto" onLayout={handleLayout}>
        {/* Native Frosted Blur Backdrop (iOS hardware BlurView; crisp translucent surface on Android for 60/120fps) */}
        {Platform.OS === 'ios' && (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <BlurView
              tint="systemChromeMaterialLight"
              intensity={84}
              style={StyleSheet.absoluteFill}
            />
          </View>
        )}

        {/* Subtle Specular Translucent Overlay */}
        <LinearGradient
          colors={
            Platform.OS === 'android'
              ? ['#FFFFFF', '#F8FAFC']
              : ['rgba(255, 255, 255, 0.55)', 'rgba(241, 245, 249, 0.25)']
          }
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.glassTintLayer}
          pointerEvents="none"
        />

        {/* Liquid-Glass Active Indicator Pill */}
        {barWidth > 0 && (
          <Animated.View style={[styles.activeGlassPill, animatedPillStyle]} pointerEvents="none">
            <LinearGradient
              colors={['rgba(0, 122, 255, 0.16)', 'rgba(56, 189, 248, 0.08)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.activeGlassHighlight} />
          </Animated.View>
        )}

        {/* Interactive Tab Slots */}
        <View style={styles.tabsRow} pointerEvents="box-none">
          {visibleRoutes.map((route) => {
            const descriptor = descriptors[route.key];
            const options = descriptor?.options || {};
            const isFocused = state.routes[state.index]?.key === route.key;
            const color = isFocused ? '#007AFF' : '#64748B';
            const label =
              typeof options.tabBarLabel === 'string'
                ? options.tabBarLabel
                : options.title || route.name;

            const iconNode = options.tabBarIcon
              ? options.tabBarIcon({ focused: isFocused, color, size: 22 })
              : null;

            const onPress = () => {
              playTaptic('selection');
              const event = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!isFocused && !event.defaultPrevented) {
                navigateToTab(route.key);
              }
            };

            const onLongPress = () => {
              emitter.emit({
                type: 'tabLongPress',
                target: route.key,
              });
            };

            return (
              <GlassTabItem
                key={route.key}
                routeKey={route.key}
                label={label}
                isFocused={isFocused}
                badge={options.tabBarBadge}
                icon={iconNode}
                onPress={onPress}
                onLongPress={onLongPress}
                reducedMotion={reducedMotion}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  dockWrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    alignItems: 'center',
    zIndex: 50,
  },
  glassCapsule: {
    width: '100%',
    maxWidth: 468,
    height: 66,
    borderRadius: 30,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(203, 213, 225, 0.78)' : 'rgba(255, 255, 255, 0.94)',
    backgroundColor: Platform.select({
      ios: 'rgba(255, 255, 255, 0.45)',
      android: '#FFFFFF',
      web: 'rgba(255, 255, 255, 0.68)',
    }),
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.12,
        shadowRadius: 26,
      },
      android: {
        elevation: 6,
      },
      web: {
        backdropFilter: 'blur(26px) saturate(190%)',
        boxShadow: '0 12px 32px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.96)',
      },
    }),
  },
  glassTintLayer: {
    ...StyleSheet.absoluteFill,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.98)',
  },
  activeGlassPill: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(0, 122, 255, 0.24)',
    overflow: 'hidden',
    ...Platform.select({
      web: {
        boxShadow: '0 2px 10px rgba(0, 122, 255, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
      },
    }),
  },
  activeGlassHighlight: {
    position: 'absolute',
    top: 0,
    left: 10,
    right: 10,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  tabsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: TAB_BAR_HORIZONTAL_PADDING,
    zIndex: 3,
  },
  tabButton: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
      },
    }),
  },
  tabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    minWidth: 0,
    maxWidth: '100%',
  },
  iconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
    width: 30,
    height: 24,
  },
  iconHalo: {
    position: 'absolute',
    width: 32,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 122, 255, 0.10)',
  },
  badgePill: {
    position: 'absolute',
    top: -4,
    right: -8,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 8.5,
    backgroundColor: '#E11D48',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontFamily: Fonts.bold,
    fontSize: 9.5,
    includeFontPadding: false,
  },
  tabLabel: {
    fontSize: 11,
    letterSpacing: -0.15,
    includeFontPadding: false,
    textAlign: 'center',
  },
  tabLabelActive: {
    fontFamily: Fonts.bold,
    color: '#007AFF',
  },
  tabLabelInactive: {
    fontFamily: Fonts.semiBold,
    color: '#64748B',
  },
});
