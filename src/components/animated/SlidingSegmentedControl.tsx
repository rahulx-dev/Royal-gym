import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  LayoutChangeEvent,
  StyleProp,
  ViewStyle,
  Platform,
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
import { playTaptic } from '../../utils/haptics';
import { Fonts } from '../../constants/typography';

export interface TabItem {
  key: string;
  label: string;
  count?: number;
  dotColor?: string;
}

interface SlidingSegmentedControlProps {
  tabs: TabItem[];
  activeKey: string;
  onChange: (key: string) => void;
  style?: StyleProp<ViewStyle>;
}

const SEG_EASE = Easing.bezier(0.23, 1, 0.32, 1);

interface SegmentedTabButtonProps {
  tab: TabItem;
  isActive: boolean;
  onPress: () => void;
  reducedMotion: boolean;
}

const SegmentedTabButton: React.FC<SegmentedTabButtonProps> = ({
  tab,
  isActive,
  onPress,
  reducedMotion,
}) => {
  const pressScale = useSharedValue(1);

  const animatedContentStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: pressScale.get() }],
    };
  });

  const handlePressIn = () => {
    if (!reducedMotion) {
      pressScale.set(withTiming(0.95, { duration: 80, easing: SEG_EASE }));
    }
  };

  const handlePressOut = () => {
    if (!reducedMotion) {
      pressScale.set(
        withSpring(1, {
          duration: 180,
          dampingRatio: 0.84,
          reduceMotion: ReduceMotion.System,
        })
      );
    }
  };

  return (
    <Pressable
      style={styles.tabButton}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      android_ripple={{ color: 'transparent' }}
      accessibilityRole="tab"
      accessibilityState={isActive ? { selected: true } : {}}
    >
      <Animated.View style={[styles.tabContentRow, animatedContentStyle]} pointerEvents="none">
        {tab.dotColor ? (
          <View
            style={[
              styles.indicatorDot,
              { backgroundColor: tab.dotColor },
              isActive && styles.indicatorDotActive,
            ]}
          />
        ) : null}

        <Text
          style={[
            styles.tabLabel,
            isActive ? styles.tabLabelActive : styles.tabLabelInactive,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
          ellipsizeMode="tail"
          allowFontScaling={false}
        >
          {tab.label}
        </Text>

        {typeof tab.count === 'number' && (
          <View
            style={[
              styles.countBadge,
              isActive ? styles.countBadgeActive : styles.countBadgeInactive,
            ]}
          >
            <Text
              style={[
                styles.countText,
                isActive ? styles.countTextActive : styles.countTextInactive,
              ]}
              allowFontScaling={false}
            >
              {tab.count}
            </Text>
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
};

export const SlidingSegmentedControl: React.FC<SlidingSegmentedControlProps> = ({
  tabs,
  activeKey,
  onChange,
  style,
}) => {
  const reducedMotion = useReducedMotion();
  const [containerWidth, setContainerWidth] = useState(0);
  const pillTranslateX = useSharedValue(4);
  const pillWidth = useSharedValue(0);
  const prevIndexRef = useRef(-1);

  const rawMatchIndex = tabs.findIndex((t) => t.key === activeKey);
  const hasMatchedTab = rawMatchIndex >= 0;
  const activeIndex = Math.max(0, rawMatchIndex);

  const handleContainerLayout = (e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    if (width > 0 && Math.abs(width - containerWidth) > 0.5) {
      setContainerWidth(width);
    }
  };

  useEffect(() => {
    if (containerWidth > 0 && tabs.length > 0) {
      const horizontalPadding = 4;
      const availableWidth = containerWidth - horizontalPadding * 2;
      const tabWidth = availableWidth / tabs.length;

      const targetX = horizontalPadding + activeIndex * tabWidth;
      pillWidth.set(tabWidth);
      const hasMoved = prevIndexRef.current !== -1 && prevIndexRef.current !== activeIndex;
      prevIndexRef.current = activeIndex;

      if (reducedMotion || !hasMoved) {
        pillTranslateX.set(targetX);
        return;
      }

      pillTranslateX.set(
        withSpring(targetX, {
          duration: 230,
          dampingRatio: 0.85,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        })
      );
    }
  }, [activeIndex, containerWidth, tabs.length, reducedMotion, pillTranslateX, pillWidth]);

  const animatedPillStyle = useAnimatedStyle(() => {
    return {
      width: pillWidth.get(),
      transform: [{ translateX: pillTranslateX.get() }],
    };
  });

  return (
    <View style={[styles.container, style]} onLayout={handleContainerLayout}>
      {/* Frosted Glass Track Backdrop (iOS hardware BlurView; fast clean track on Android) */}
      {Platform.OS === 'ios' && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <BlurView
            tint="systemChromeMaterialLight"
            intensity={76}
            style={StyleSheet.absoluteFill}
          />
        </View>
      )}
      {Platform.OS !== 'android' && (
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.56)', 'rgba(241, 245, 249, 0.28)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      )}

      {/* Animated Liquid-Glass Sliding Pill */}
      {containerWidth > 0 && hasMatchedTab && (
        <Animated.View style={[styles.slidingPill, animatedPillStyle]} pointerEvents="none">
          {Platform.OS !== 'android' && (
            <>
              <LinearGradient
                colors={['rgba(255, 255, 255, 0.98)', 'rgba(248, 250, 252, 0.92)']}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.pillTopHighlight} />
            </>
          )}
        </Animated.View>
      )}

      {/* Tab Buttons */}
      <View style={styles.tabsRow} pointerEvents="box-none">
        {tabs.map((tab) => {
          const isActive = tab.key === activeKey;
          return (
            <SegmentedTabButton
              key={tab.key}
              tab={tab}
              isActive={isActive}
              reducedMotion={reducedMotion}
              onPress={() => {
                if (!isActive) {
                  playTaptic('selection');
                  onChange(tab.key);
                }
              }}
            />
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Platform.select({
      ios: 'rgba(255, 255, 255, 0.44)',
      android: '#E5ECF6',
      web: 'rgba(255, 255, 255, 0.60)',
    }),
    borderRadius: 18,
    padding: 4,
    position: 'relative',
    height: 46,
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.9)' : 'rgba(255, 255, 255, 0.94)',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
      },
      android: {
        elevation: 0,
      },
      web: {
        backdropFilter: 'blur(20px) saturate(180%)',
        boxShadow: '0 4px 14px rgba(15, 23, 42, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.94)',
      },
    }),
  },
  slidingPill: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Platform.OS === 'android' ? 'rgba(226, 232, 240, 0.8)' : 'rgba(255, 255, 255, 0.98)',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
      },
      android: {
        elevation: 1,
      },
      web: {
        boxShadow: '0 3px 12px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 1)',
      },
    }),
  },
  pillTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 10,
    right: 10,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 1)',
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    height: '100%',
    zIndex: 2,
  },
  tabButton: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    ...Platform.select({
      web: {
        cursor: 'pointer',
      },
    }),
  },
  tabContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    maxWidth: '100%',
    gap: 2,
  },
  indicatorDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    opacity: 0.75,
    flexShrink: 0,
  },
  indicatorDotActive: {
    opacity: 1,
    transform: [{ scale: 1.15 }],
  },
  tabLabel: {
    fontSize: 12,
    letterSpacing: -0.25,
    flexShrink: 1,
  },
  tabLabelActive: {
    fontFamily: Fonts.bold,
    color: '#0F172A',
  },
  tabLabelInactive: {
    fontFamily: Fonts.semiBold,
    color: '#64748B',
  },
  countBadge: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 9,
    minWidth: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  countBadgeActive: {
    backgroundColor: 'rgba(0, 122, 255, 0.12)',
  },
  countBadgeInactive: {
    backgroundColor: 'rgba(15, 23, 42, 0.05)',
  },
  countText: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
    fontVariant: ['tabular-nums'],
  },
  countTextActive: {
    color: '#007AFF',
  },
  countTextInactive: {
    color: '#64748B',
  },
});
