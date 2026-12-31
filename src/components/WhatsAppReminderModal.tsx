import React, { useState, useRef, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
} from 'react-native';
import { copyText } from '../utils/clipboard';
import { MessageSquare, X, Copy, Check } from 'lucide-react-native';
import LottieView from 'lottie-react-native';
import { ANIMATION_ASSETS } from '../constants/animations';
import { Member } from '../types';
import { formatRupees, getWhatsAppPhone, getWhatsAppReminderMessage } from '../utils/format';
import { resolveEffectivePlanFee } from '../utils/billing';
import { openWhatsAppChat } from '../utils/whatsapp';
import { playTaptic } from '../utils/haptics';
import { RoyalAlertDialog } from './RoyalActionSheet';
import { Fonts } from '../constants/typography';
import { GlassEmeraldButton, GlassSurface } from '../constants/glass';

interface WhatsAppReminderModalProps {
  member: Member | null;
  visible: boolean;
  onClose: () => void;
  gymName?: string;
  template?: string;
  monthlyFee?: number;
}

export const WhatsAppReminderModal: React.FC<WhatsAppReminderModalProps> = ({
  member,
  visible,
  onClose,
  gymName = 'Royal Gym',
  template,
  monthlyFee,
}) => {
  const [copiedMessage, setCopiedMessage] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);
  const [alertDialog, setAlertDialog] = useState<{
    visible: boolean;
    title: string;
    message: string;
  }>({
    visible: false,
    title: '',
    message: '',
  });

  if (!member) return null;

  const hasPendingDue = member.dueAmount > 0;
  const reminderAmount = hasPendingDue
    ? member.dueAmount
    : Math.max(0, resolveEffectivePlanFee(member.planFee, monthlyFee) - (member.discount || 0));
  const message = getWhatsAppReminderMessage(
    member.fullName,
    reminderAmount,
    gymName,
    template
  );

  const handleCopyMessage = async () => {
    playTaptic('selection');
    const copied = await copyText(message);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    setCopiedMessage(copied ? message : null);
    if (!copied) {
      setAlertDialog({
        visible: true,
        title: 'Copy failed',
        message: 'Select the reminder text to copy it manually.',
      });
      return;
    }
    copiedTimerRef.current = setTimeout(() => setCopiedMessage(null), 2000);
  };

  const trimmedPhone = (member.phone || '').trim();
  const validWaPhone = getWhatsAppPhone(trimmedPhone);

  const handleSendWhatsApp = async () => {
    if (!validWaPhone) {
      playTaptic('warning');
      setAlertDialog({
        visible: true,
        title: 'No Phone Number',
        message: 'This member does not have a valid registered phone number.',
      });
      return;
    }
    playTaptic('success');

    const result = await openWhatsAppChat(validWaPhone, message);
    if (result !== 'failed') {
      onClose();
      return;
    }

    setAlertDialog({
      visible: true,
      title: 'WhatsApp Not Found',
      message: 'WhatsApp does not appear to be installed on this device. You can copy the message below.',
    });
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={styles.iconCircle}>
                <MessageSquare size={18} color="#10B981" />
              </View>
              <Text style={styles.sheetTitle}>WhatsApp Reminder</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={20} color="#64748B" />
            </TouchableOpacity>
          </View>

          {/* Member Due Summary */}
          <View style={styles.summaryCard}>
            <Text style={styles.memberName}>{member.fullName}</Text>
            <Text style={styles.dueAmount}>
              {hasPendingDue ? 'Pending' : 'Next Fee'}: {formatRupees(reminderAmount)}
            </Text>
            <Text style={styles.memberPhone}>{trimmedPhone || 'No phone number'}</Text>
          </View>

          {/* Message Preview */}
          <View style={styles.previewBox}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <Text style={[styles.previewLabel, { marginBottom: 0 }]}>MESSAGE PREVIEW</Text>
              <TouchableOpacity
                onPress={handleCopyMessage}
                accessibilityRole="button"
                accessibilityLabel="Copy reminder"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2, paddingHorizontal: 6 }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                {copiedMessage === message ? (
                  <>
                    <Check size={13} color="#15803D" strokeWidth={2.5} />
                    <Text style={{ fontSize: 11.5, fontFamily: Fonts.semiBold, color: '#15803D' }}>Copied</Text>
                  </>
                ) : (
                  <>
                    <Copy size={13} color="#64748B" strokeWidth={2.2} />
                    <Text style={{ fontSize: 11.5, fontFamily: Fonts.semiBold, color: '#64748B' }}>Copy</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
            <Text selectable style={styles.previewText}>{message}</Text>
          </View>

          {/* Action Button */}
          <TouchableOpacity
            onPress={handleSendWhatsApp}
            disabled={!validWaPhone}
            style={[styles.sendButton, !validWaPhone && { opacity: 0.45 }]}
            activeOpacity={0.85}
          >
            <LottieView
              source={ANIMATION_ASSETS.plane}
              autoPlay
              loop
              style={styles.planeLottie}
            />
            <Text style={styles.sendButtonText}>Send via WhatsApp</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>

      <RoyalAlertDialog
        inline
        visible={alertDialog.visible}
        title={alertDialog.title}
        message={alertDialog.message}
        onConfirm={() => setAlertDialog((prev) => ({ ...prev, visible: false }))}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    ...GlassSurface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetTitle: {
    fontSize: 19,
    fontFamily: Fonts.bold,
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  closeBtn: {
    padding: 6,
  },
  summaryCard: {
    backgroundColor: 'rgba(248, 250, 252, 0.88)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  memberName: {
    fontSize: 17,
    fontFamily: Fonts.bold,
    color: '#0F172A',
    marginBottom: 4,
  },
  dueAmount: {
    fontSize: 16,
    fontFamily: Fonts.bold,
    color: '#EF4444',
    marginBottom: 2,
  },
  memberPhone: {
    fontSize: 14,
    fontFamily: Fonts.medium,
    color: '#64748B',
  },
  previewBox: {
    backgroundColor: 'rgba(241, 245, 249, 0.85)',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.9)',
    marginBottom: 24,
  },
  previewLabel: {
    fontSize: 10,
    fontFamily: Fonts.bold,
    color: '#64748B',
    letterSpacing: 1,
    marginBottom: 6,
  },
  previewText: {
    fontSize: 13,
    fontFamily: Fonts.regular,
    color: '#334155',
    lineHeight: 19,
  },
  sendButton: {
    ...GlassEmeraldButton,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 56,
    borderRadius: 18,
  },
  sendButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontFamily: Fonts.bold,
  },
  planeLottie: {
    width: 26,
    height: 26,
  },
});
