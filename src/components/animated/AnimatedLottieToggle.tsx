import React, { useRef, useEffect } from 'react';
import { Pressable, StyleSheet, ViewStyle } from 'react-native';
import LottieView from 'lottie-react-native';
import { ANIMATION_ASSETS } from '../../constants/animations';
import { playTaptic } from '../../utils/haptics';

interface AnimatedLottieToggleProps {
  value: boolean;
  onValueChange: (val: boolean) => void;
  disabled?: boolean;
  style?: ViewStyle;
}

/**
 * Animated toggle switch powered by Lottie animation
 * Frame 0: Off state
 * Frame 16: On state
 * Frame 34: Off return state
 */
export const AnimatedLottieToggle: React.FC<AnimatedLottieToggleProps> = ({
  value,
  onValueChange,
  disabled = false,
  style,
}) => {
  const lottieRef = useRef<LottieView>(null);

  useEffect(() => {
    if (value) {
      lottieRef.current?.play(0, 16);
    } else {
      lottieRef.current?.play(20, 34);
    }
  }, [value]);

  const handlePress = () => {
    if (disabled) return;
    playTaptic('selection');
    onValueChange(!value);
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      style={[styles.container, style, disabled && styles.disabled]}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
    >
      <LottieView
        ref={lottieRef}
        source={ANIMATION_ASSETS.toggle}
        autoPlay={false}
        loop={false}
        style={styles.lottie}
      />
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {
    width: 52,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  lottie: {
    width: 60,
    height: 60,
  },
  disabled: {
    opacity: 0.45,
  },
});
