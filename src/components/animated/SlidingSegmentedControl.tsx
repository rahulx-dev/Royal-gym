import React, { useEffect, useState } from 'react';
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
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { playTaptic } from '../../utils/haptics';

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

export const SlidingSegmentedControl: React.FC<SlidingSegmentedControlProps> = ({
  tabs,
  activeKey,
  onChange,
  style,
}) => {
  const [containerWidth, setContainerWidth] = useState(0);
  const pillTranslateX = useSharedValue(0);
  const pillWidth = useSharedValue(0);

  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.key === activeKey)
  );

  const handleContainerLayout = (e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    if (width > 0) {
      setContainerWidth(width);
    }
  };

  useEffect(() => {
    if (containerWidth > 0 && tabs.length > 0) {
      const horizontalPadding = 4;
      const availableWidth = containerWidth - horizontalPadding * 2;
      const tabWidth = availableWidth / tabs.length;

      const targetX = horizontalPadding + activeIndex * tabWidth;
      pillWidth.value = tabWidth;

      pillTranslateX.value = withSpring(targetX, {
        damping: 24,
        stiffness: 280,
        mass: 0.7,
      });
    }
  }, [activeIndex, containerWidth, tabs.length, pillTranslateX, pillWidth]);

  const animatedPillStyle = useAnimatedStyle(() => {
    return {
      width: pillWidth.value,
      transform: [{ translateX: pillTranslateX.value }],
    };
  });

  return (
    <View style={[styles.container, style]} onLayout={handleContainerLayout}>
      {/* Animated Sliding Pill */}
      {containerWidth > 0 && (
        <Animated.View style={[styles.slidingPill, animatedPillStyle]} />
      )}

      {/* Tab Buttons */}
      <View style={styles.tabsRow}>
        {tabs.map((tab) => {
          const isActive = tab.key === activeKey;
          return (
            <Pressable
              key={tab.key}
              style={styles.tabButton}
              onPress={() => {
                if (!isActive) {
                  playTaptic('selection');
                  onChange(tab.key);
                }
              }}
              android_ripple={{ color: 'transparent' }}
            >
              <View style={styles.tabContentRow}>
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
                  adjustsFontSizeToFit={true}
                  minimumFontScale={0.85}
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
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#EDEDF2',
    borderRadius: 14,
    padding: 4,
    position: 'relative',
    height: 44,
    justifyContent: 'center',
  },
  slidingPill: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.08)',
      },
    }),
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
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  tabContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  indicatorDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    opacity: 0.7,
  },
  indicatorDotActive: {
    opacity: 1,
    transform: [{ scale: 1.15 }],
  },
  tabLabel: {
    fontSize: 13,
    letterSpacing: -0.2,
  },
  tabLabelActive: {
    fontWeight: '700',
    color: '#111827',
  },
  tabLabelInactive: {
    fontWeight: '500',
    color: '#6B7280',
  },
  countBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 10,
    minWidth: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeActive: {
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
  },
  countBadgeInactive: {
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
  },
  countText: {
    fontSize: 11,
    fontWeight: '600',
  },
  countTextActive: {
    color: '#111827',
  },
  countTextInactive: {
    color: '#8E8E93',
  },
});
