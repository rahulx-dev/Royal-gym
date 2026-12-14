import React, { useEffect, useRef } from 'react';
import { Modal, View, Text, StyleSheet, Pressable } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  Easing,
  ReduceMotion,
  useReducedMotion,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import LottieView from 'lottie-react-native';
import { ANIMATION_ASSETS, ANIMATION_CONFIG } from '../constants/animations';
import { formatRupees } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { Fonts } from '../constants/typography';
import { GlassSurface } from '../constants/glass';

const CELEBRATION_EASE = Easing.bezier(0.23, 1, 0.32, 1);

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
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(0.92);
  const opacity = useSharedValue(0);
  const confettiRef = useRef<LottieView>(null);
  const successRef = useRef<LottieView>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (visible) {
      playTaptic('celebration');
      if (reducedMotion) {
        scale.set(1);
        opacity.set(1);
      } else {
        scale.set(
          withSpring(1, {
            duration: 300,
            dampingRatio: 0.78,
            reduceMotion: ReduceMotion.System,
          })
        );
        opacity.set(withTiming(1, { duration: 180, easing: CELEBRATION_EASE }));
      }

      confettiRef.current?.play();
      successRef.current?.play();

      const closeModal = () => onCloseRef.current();
      const timer = setTimeout(() => {
        if (reducedMotion) {
          closeModal();
          return;
        }
        scale.set(withTiming(0.94, { duration: 160, easing: CELEBRATION_EASE }));
        opacity.set(
          withTiming(0, { duration: 160, easing: CELEBRATION_EASE }, (finished) => {
            if (finished) {
              scheduleOnRN(closeModal);
            }
          })
        );
      }, 2000);

      return () => clearTimeout(timer);
    } else {
      scale.set(0.92);
      opacity.set(0);
    }
  }, [visible, reducedMotion, scale, opacity]);

  const animatedCardStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scale.get() }],
      opacity: opacity.get(),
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
    ...GlassSurface,
    borderRadius: 28,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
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
    fontFamily: Fonts.bold,
    letterSpacing: -0.3,
    color: '#0F172A',
    marginBottom: 4,
  },
  amount: {
    fontSize: 28,
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.5,
    color: '#10B981',
    marginBottom: 4,
  },
  subtitleText: {
    fontSize: 15,
    fontFamily: Fonts.semiBold,
    color: '#007AFF',
    marginBottom: 4,
  },
  memberName: {
    fontSize: 15,
    fontFamily: Fonts.semiBold,
    color: '#475569',
    marginBottom: 12,
  },
  receiptTag: {
    backgroundColor: 'rgba(241, 245, 249, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.9)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  receiptText: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: '#475569',
  },
});