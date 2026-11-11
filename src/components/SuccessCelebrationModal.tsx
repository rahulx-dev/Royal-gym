import React, { useEffect, useRef } from 'react';
import { Modal, View, Text, StyleSheet, Pressable } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import LottieView from 'lottie-react-native';
import { ANIMATION_ASSETS, ANIMATION_CONFIG } from '../constants/animations';
import { formatRupees } from '../utils/format';
import { playTaptic } from '../utils/haptics';

interface SuccessCelebrationModalProps {
  visible: boolean;
  amount?: number;
  memberName: string;
  receiptNumber?: string;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

export const SuccessCelebrationModal: React.FC<SuccessCelebrationModalProps> = ({
  visible,
  amount,
  memberName,
  receiptNumber,
  title,
  subtitle,
  onClose,
}) => {
  const scale = useSharedValue(0.4);
  const opacity = useSharedValue(0);
  const confettiRef = useRef<LottieView>(null);
  const successRef = useRef<LottieView>(null);

  useEffect(() => {
    if (visible) {
      playTaptic('celebration');
      scale.value = withSpring(1, {
        damping: 14,
        stiffness: 220,
        mass: 0.8,
      });
      opacity.value = withTiming(1, { duration: 180 });

      confettiRef.current?.play();
      successRef.current?.play();

      const timer = setTimeout(() => {
        scale.value = withTiming(0.8, { duration: 150 });
        opacity.value = withTiming(0, { duration: 150 }, (finished) => {
          if (finished) {
            runOnJS(onClose)();
          }
        });
      }, 2000);

      return () => clearTimeout(timer);
    } else {
      scale.value = 0.4;
      opacity.value = 0;
    }
  }, [visible, onClose, scale, opacity]);

  const animatedCardStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scale.value }],
      opacity: opacity.value,
    };
  });

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        {/* Full-screen celebratory Confetti */}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <LottieView
            ref={confettiRef}
            source={ANIMATION_ASSETS.confetti}
            autoPlay={ANIMATION_CONFIG.confetti.autoPlay}
            loop={ANIMATION_CONFIG.confetti.loop}
            style={styles.confetti}
          />
        </View>

        <Animated.View style={[styles.card, animatedCardStyle]}>
          <View style={styles.lottieContainer}>
            <LottieView
              ref={successRef}
              source={ANIMATION_ASSETS.success}
              autoPlay={ANIMATION_CONFIG.success.autoPlay}
              loop={ANIMATION_CONFIG.success.loop}
              style={styles.successLottie}
            />
          </View>

          <Text style={styles.title}>{title || 'Payment Cleared'}</Text>

          {typeof amount === 'number' && amount > 0 ? (
            <Text style={styles.amount}>{formatRupees(amount)}</Text>
          ) : subtitle ? (
            <Text style={styles.subtitleText}>{subtitle}</Text>
          ) : null}

          <Text style={styles.memberName} numberOfLines={1}>
            {memberName}
          </Text>

          {receiptNumber ? (
            <View style={styles.receiptTag}>
              <Text style={styles.receiptText}>{receiptNumber}</Text>
            </View>
          ) : null}
        </Animated.View>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  confetti: {
    width: '100%',
    height: '100%',
  },
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 8,
    zIndex: 2,
  },
  lottieContainer: {
    width: 80,
    height: 80,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  successLottie: {
    width: 80,
    height: 80,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#0F172A',
    marginBottom: 4,
  },
  amount: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: '#10B981',
    marginBottom: 4,
  },
  subtitleText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#007AFF',
    marginBottom: 4,
  },
  memberName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 12,
  },
  receiptTag: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  receiptText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
});