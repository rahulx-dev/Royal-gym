import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  Linking,
} from 'react-native';
import { MessageSquare, X, Send } from 'lucide-react-native';
import { Member } from '../types';
import { formatRupees, getWhatsAppPhone, getWhatsAppReminderMessage } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { RoyalAlertDialog } from './RoyalActionSheet';

interface WhatsAppReminderModalProps {
  member: Member | null;
  visible: boolean;
  onClose: () => void;
  gymName?: string;
  template?: string;
}

export const WhatsAppReminderModal: React.FC<WhatsAppReminderModalProps> = ({
  member,
  visible,
  onClose,
  gymName = 'Royal Gym',
  template,
}) => {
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

  const message = getWhatsAppReminderMessage(
    member.fullName,
    member.dueAmount,
    gymName,
    template
  );

  const handleSendWhatsApp = async () => {
    playTaptic('success');
    const phone = getWhatsAppPhone(member.phone);
    if (!phone) {
      setAlertDialog({
        visible: true,
        title: 'No Phone Number',
        message: 'This member does not have a registered phone number.',
      });
      return;
    }

    const url = `whatsapp://send?phone=${phone}&text=${encodeURIComponent(message)}`;
    const webUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

    try {
      const canOpen = await Linking.canOpenURL(url);
      if (canOpen) {
        await Linking.openURL(url);
        onClose();
      } else {
        const canOpenWeb = await Linking.canOpenURL(webUrl);
        if (canOpenWeb) {
          await Linking.openURL(webUrl);
          onClose();
        } else {
          setAlertDialog({
            visible: true,
            title: 'Cannot Open WhatsApp',
            message: 'Unable to open WhatsApp on this device.',
          });
        }
      }
    } catch {
      try {
        await Linking.openURL(webUrl);
        onClose();
      } catch {
        setAlertDialog({
          visible: true,
          title: 'Error',
          message: 'Could not launch WhatsApp or browser.',
        });
      }
    }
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
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={20} color="#64748B" />
            </TouchableOpacity>
          </View>

          {/* Member Due Summary */}
          <View style={styles.summaryCard}>
            <Text style={styles.memberName}>{member.fullName}</Text>
            <Text style={styles.dueAmount}>Pending: {formatRupees(member.dueAmount)}</Text>
            <Text style={styles.memberPhone}>{member.phone || 'No phone number'}</Text>
          </View>

          {/* Message Preview */}
          <View style={styles.previewBox}>
            <Text style={styles.previewLabel}>MESSAGE PREVIEW</Text>
            <Text style={styles.previewText}>{message}</Text>
          </View>

          {/* Action Button */}
          <TouchableOpacity
            style={styles.sendButton}
            onPress={handleSendWhatsApp}
            activeOpacity={0.85}
          >
            <Send size={18} color="#FFFFFF" />
            <Text style={styles.sendButtonText}>Send via WhatsApp</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>

      <RoyalAlertDialog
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
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: 40,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 20,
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
    fontWeight: '600',
    color: '#0F172A',
  },
  closeBtn: {
    padding: 6,
  },
  summaryCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  memberName: {
    fontSize: 17,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 4,
  },
  dueAmount: {
    fontSize: 16,
    fontWeight: '600',
    color: '#EF4444',
    marginBottom: 2,
  },
  memberPhone: {
    fontSize: 14,
    color: '#64748B',
  },
  previewBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 14,
    marginBottom: 24,
  },
  previewLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
    letterSpacing: 1,
    marginBottom: 6,
  },
  previewText: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 19,
  },
  sendButton: {
    backgroundColor: '#10B981',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 56,
    borderRadius: 16,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  sendButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
});
