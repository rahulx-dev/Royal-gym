import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  TouchableOpacity,
  Platform,
} from 'react-native';
import LottieView from 'lottie-react-native';
import { ANIMATION_ASSETS } from '../constants/animations';
import { playTaptic } from '../utils/haptics';

export interface RoyalActionSheetOption {
  id: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  iconBgColor?: string;
  destructive?: boolean;
  onPress: () => void;
}

export interface RoyalActionSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: RoyalActionSheetOption[];
  onCancel: () => void;
  cancelText?: string;
  inline?: boolean;
}

export const RoyalActionSheet: React.FC<RoyalActionSheetProps> = ({
  visible,
  title,
  subtitle,
  options,
  onCancel,
  cancelText = 'Cancel',
  inline = false,
}) => {
  if (!visible) return null;

  const content = (
    <Pressable style={styles.backdrop} onPress={onCancel}>
      <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
        {/* Subtle Top iOS Drag Indicator Handle */}
        <View style={styles.dragHandle} />

        {/* Sheet Header Title */}
        <Text style={styles.title}>{title}</Text>
        {Boolean(subtitle) && <Text style={styles.headerSubtitle}>{subtitle}</Text>}

        {/* Action Options List */}
        <View style={styles.optionsList}>
          {options.map((opt) => (
            <TouchableOpacity
              key={opt.id}
              style={styles.optionRow}
              activeOpacity={0.7}
              onPress={() => {
                if (opt.destructive) {
                  playTaptic('warning');
                } else {
                  playTaptic('selection');
                }
                opt.onPress();
              }}
            >
              {/* Circle Icon Badge */}
              <View
                style={[
                  styles.iconCircle,
                  { backgroundColor: opt.iconBgColor || (opt.destructive ? '#FF3B30' : '#007AFF') },
                ]}
              >
                {opt.icon}
              </View>

              {/* Text Content */}
              <View style={styles.textCol}>
                <Text style={[styles.optionTitle, opt.destructive && styles.destructiveTitle]}>
                  {opt.title}
                </Text>
                {Boolean(opt.subtitle) && (
                  <Text style={styles.optionSubtitle}>{opt.subtitle}</Text>
                )}
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* Centered iOS Cancel Button */}
        <TouchableOpacity
          style={styles.cancelBtn}
          activeOpacity={0.7}
          onPress={() => {
            playTaptic('light');
            onCancel();
          }}
        >
          <Text style={styles.cancelText}>{cancelText}</Text>
        </TouchableOpacity>
      </Pressable>
    </Pressable>
  );

  if (inline) {
    return <View style={styles.inlineOverlay}>{content}</View>;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      {content}
    </Modal>
  );
};

export interface RoyalAlertDialogProps {
  visible: boolean;
  title: string;
  message: string;
  icon?: React.ReactNode;
  iconBgColor?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel?: () => void;
  destructive?: boolean;
  inline?: boolean;
}

export const RoyalAlertDialog: React.FC<RoyalAlertDialogProps> = ({
  visible,
  title,
  message,
  icon,
  iconBgColor = '#007AFF',
  confirmText = 'OK',
  cancelText,
  onConfirm,
  onCancel,
  destructive = false,
  inline = false,
}) => {
  if (!visible) return null;

  const content = (
    <Pressable style={styles.backdrop} onPress={onCancel || onConfirm}>
      <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
        <View style={styles.dragHandle} />

        {destructive ? (
          <View style={styles.deleteLottieContainer}>
            <LottieView
              source={ANIMATION_ASSETS.delete}
              autoPlay
              loop={false}
              style={styles.deleteLottie}
            />
          </View>
        ) : Boolean(icon) ? (
          <View style={[styles.iconCircle, { backgroundColor: iconBgColor, alignSelf: 'center', marginBottom: 14 }]}>
            {icon}
          </View>
        ) : null}

        <Text style={styles.title}>{title}</Text>
        <Text style={styles.headerSubtitle}>{message}</Text>

        <View style={styles.dialogButtonsContainer}>
          <TouchableOpacity
            style={[
              styles.dialogPrimaryBtn,
              destructive ? styles.destructiveBtn : styles.primaryBtn,
            ]}
            activeOpacity={0.8}
            onPress={() => {
              if (destructive) playTaptic('warning');
              else playTaptic('selection');
              onConfirm();
            }}
          >
            <Text style={styles.dialogPrimaryBtnText}>{confirmText}</Text>
          </TouchableOpacity>

          {Boolean(cancelText && onCancel) && (
            <TouchableOpacity
              style={styles.cancelBtn}
              activeOpacity={0.7}
              onPress={() => {
                playTaptic('light');
                onCancel?.();
              }}
            >
              <Text style={styles.cancelText}>{cancelText}</Text>
            </TouchableOpacity>
          )}
        </View>
      </Pressable>
    </Pressable>
  );

  if (inline) {
    return <View style={styles.inlineOverlay}>{content}</View>;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel || onConfirm}
      statusBarTranslucent
    >
      {content}
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 16,
  },
  inlineOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 9999,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 25,
    elevation: 10,
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    alignSelf: 'center',
    marginBottom: 18,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111827',
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#6B7280',
    textAlign: 'center',
    marginBottom: 16,
    paddingHorizontal: 10,
    lineHeight: 18,
  },
  optionsList: {
    marginTop: 10,
    marginBottom: 8,
    gap: 16,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 4,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  textCol: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    letterSpacing: -0.2,
  },
  destructiveTitle: {
    color: '#111827',
  },
  optionSubtitle: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 2,
    lineHeight: 18,
  },
  cancelBtn: {
    marginTop: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#007AFF',
  },
  dialogButtonsContainer: {
    marginTop: 20,
    gap: 4,
  },
  dialogPrimaryBtn: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 2,
  },
  primaryBtn: {
    backgroundColor: '#007AFF',
  },
  destructiveBtn: {
    backgroundColor: '#FF3B30',
  },
  dialogPrimaryBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  deleteLottieContainer: {
    width: 68,
    height: 68,
    alignSelf: 'center',
    marginBottom: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteLottie: {
    width: 68,
    height: 68,
  },
});
