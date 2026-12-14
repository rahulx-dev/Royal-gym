import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle2, RotateCcw } from 'lucide-react-native';
import { ScalePressable } from './ScalePressable';
import { Fonts } from '../../constants/typography';

interface ChromeUndoSnackbarProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  durationMs?: number;
  onUndo: () => void;
}

const ENTER_EASE = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * Chrome-download-style floating bottom Undo bar with a 3-second countdown strip.
 */
export const ChromeUndoSnackbar: React.FC<ChromeUndoSnackbarProps> = ({
  visible,
  title,
  subtitle,
  durationMs = 3000,
  onUndo,
}) => {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [barWidth, setBarWidth] = useState(0);

  const translateY = useSharedValue(48);
  const opacity = useSharedValue(0);
  const progressTranslateX = useSharedValue(0);

  useEffect(() => {
    if (!visible) {
      opacity.set(0);
      translateY.set(48);
      progressTranslateX.set(0);
      return;
    }

    if (reducedMotion) {
      opacity.set(1);
      translateY.set(0);
    } else {
      opacity.set(withTiming(1, { duration: 190, easing: ENTER_EASE }));
      translateY.set(
        withSpring(0, {
          damping: 22,
          stiffness: 290,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        })
      );
    }

    if (barWidth > 0) {
      progressTranslateX.set(0);
      progressTranslateX.set(
        withTiming(-barWidth, {
          duration: durationMs,
          easing: Easing.linear,
        })
      );
    }
  }, [visible, barWidth, durationMs, reducedMotion, opacity, translateY, progressTranslateX]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }],
  }));

  const progressStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progressTranslateX.get() }],
  }));

  if (!visible) return null;

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - barWidth) > 0.5) {
      setBarWidth(w);
    }
  };

  return (
    <Animated.View
      style={[
        styles.wrapper,
        { bottom: Math.max(insets.bottom, 12) + 12 },
        containerStyle,
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.snackbarCard} onLayout={handleLayout}>
        <View style={styles.contentRow}>
          <View style={styles.iconCircle}>
            <CheckCircle2 size={18} color="#34D399" strokeWidth={2.2} />
          </View>

          <View style={styles.textCol}>
            <Text style={styles.titleText} numberOfLines={1} allowFontScaling={false}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={styles.subtitleText} numberOfLines={1} allowFontScaling={false}>
                {subtitle}
              </Text>
            ) : null}
          </View>

          <ScalePressable
            style={styles.undoBtn}
            onPress={onUndo}
            scaleTo={0.94}
            haptic="selection"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <RotateCcw size={13} color="#38BDF8" strokeWidth={2.4} />
            <Text style={styles.undoBtnText} allowFontScaling={false}>
              UNDO
            </Text>
          </ScalePressable>
        </View>

        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressFill, progressStyle]} />
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 999,
    alignItems: 'center',
  },
  snackbarCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#1E293B',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 20,
    elevation: 10,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 11,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  titleText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontFamily: Fonts.semiBold,
    includeFontPadding: false,
  },
  subtitleText: {
    color: '#94A3B8',
    fontSize: 11.5,
    fontFamily: Fonts.regular,
    marginTop: 2,
    includeFontPadding: false,
  },
  undoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 11,
    flexShrink: 0,
  },
  undoBtnText: {
    color: '#38BDF8',
    fontSize: 12.5,
    fontFamily: Fonts.bold,
    letterSpacing: 0.5,
    includeFontPadding: false,
  },
  progressTrack: {
    width: '100%',
    height: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  progressFill: {
    width: '100%',
    height: '100%',
    backgroundColor: '#38BDF8',
  },
});
