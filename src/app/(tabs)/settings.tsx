import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Switch,
  Modal,
  Pressable,
  TouchableOpacity,
  Share,
  Platform,
  KeyboardAvoidingView,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Tag,
  Banknote,
  Moon,
  MessageSquare,
  Bell,
  Clock,
  Check,
  ChevronRight,
  X,
  Plus,
  Trash2,
  FileSpreadsheet,
  Download,
  UploadCloud,
  HardDrive,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { GymPlanConfig } from '../../types';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { playTaptic } from '../../utils/haptics';
import { styles } from './settings.styles';
import { requestNotificationPermission, cancelAllDueNotifications } from '../../services/notificationService';
import { useRoyalAlert } from '../../context/AlertContext';
import { RoyalAlertDialog } from '../../components/RoyalActionSheet';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { toLocalISODate } from '../../utils/format';

export default function SettingsScreen() {
  const {
    settings,
    updateSettings,
    members,
    payments,
    exportBackup,
    restoreBackup,
  } = useGym();
  const { showAlert } = useRoyalAlert();

  // Modal visibility states
  const [activeModal, setActiveModal] = useState<
    | null
    | 'profile'
    | 'membership'
    | 'admission'
    | 'whatsApp'
    | 'summaryTime'
    | 'restore'
  >(null);

  // Profile form state (Only Gym Name & Location)
  const [gymNameInput, setGymNameInput] = useState(settings.gymName);
  const [locationInput, setLocationInput] = useState(settings.location);
  const [restoreJsonInput, setRestoreJsonInput] = useState('');
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);

  // Plans & Admission form state
  const [editablePlans, setEditablePlans] = useState<GymPlanConfig[]>(settings.plans || []);
  const [admissionFeeInput, setAdmissionFeeInput] = useState(settings.admissionFee.toString());

  // WhatsApp template state
  const [whatsAppTemplateInput, setWhatsAppTemplateInput] = useState(settings.whatsAppTemplate);

  // Derive initials for avatar
  const initials =
    (settings.gymName || 'Royal Gym')
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => word[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'RG';

  const handleOpenProfileModal = () => {
    setGymNameInput(settings.gymName);
    setLocationInput(settings.location);
    setActiveModal('profile');
  };

  const handleSaveProfile = () => {
    if (!gymNameInput.trim()) {
      showAlert({
        title: 'Gym Name Required',
        message: 'Please provide a valid gym name.',
        type: 'warning',
      });
      return;
    }
    updateSettings({
      gymName: gymNameInput.trim(),
      location: locationInput.trim(),
      gymAddress: locationInput.trim(),
    });
    playTaptic('success');
    setActiveModal(null);
    showAlert({
      title: 'Profile Updated',
      message: 'Gym details have been updated.',
      type: 'success',
    });
  };

  const handleOpenPlansModal = () => {
    setEditablePlans(JSON.parse(JSON.stringify(settings.plans || [])));
    setActiveModal('membership');
  };

  const handleSavePlans = () => {
    if (editablePlans.length === 0) {
      showAlert({
        title: 'Plans Required',
        message: 'You must have at least one membership plan.',
        type: 'warning',
      });
      return;
    }
    const sanitizedPlans = editablePlans.map((p) => {
      const duration = Math.max(1, p.durationMonths || 1);
      return {
        ...p,
        name: p.name.trim() || `${duration} ${duration === 1 ? 'Month' : 'Months'} Plan`,
        durationMonths: duration,
        fee: Math.max(0, p.fee || 0),
      };
    });
    updateSettings({ plans: sanitizedPlans });
    playTaptic('success');
    setActiveModal(null);
    showAlert({
      title: 'Plans Updated',
      message: `${sanitizedPlans.length} plans successfully saved.`,
      type: 'success',
    });
  };

  const handleAddPlan = () => {
    const nextIdx = editablePlans.length + 1;
    const newPlan: GymPlanConfig = {
      id: `plan_custom_${Date.now()}`,
      name: `${nextIdx * 2} Months Plan`,
      durationMonths: nextIdx * 2,
      fee: nextIdx * (settings.monthlyFee || 500),
      badge: 'Custom',
      subtitle: `Valid for ${nextIdx * 2} months`,
    };
    setEditablePlans([...editablePlans, newPlan]);
  };

  const handleRemovePlan = (id: string) => {
    if (editablePlans.length <= 1) {
      showAlert({
        title: 'Cannot Delete',
        message: 'Keep at least one plan active.',
        type: 'warning',
      });
      return;
    }
    setEditablePlans(editablePlans.filter((p) => p.id !== id));
  };

  const handleOpenAdmissionModal = () => {
    setAdmissionFeeInput(settings.admissionFee.toString());
    setActiveModal('admission');
  };

  const handleSaveAdmission = () => {
    const feeNum = parseInt(admissionFeeInput, 10);
    if (isNaN(feeNum) || feeNum < 0) {
      showAlert({
        title: 'Invalid Fee',
        message: 'Please enter a valid numeric admission fee.',
        type: 'warning',
      });
      return;
    }
    updateSettings({ admissionFee: feeNum });
    playTaptic('success');
    setActiveModal(null);
    showAlert({
      title: 'Admission Fee Updated',
      message: `Standard admission fee set to ₹${feeNum}.`,
      type: 'success',
    });
  };

  const handleOpenWhatsAppModal = () => {
    setWhatsAppTemplateInput(settings.whatsAppTemplate);
    setActiveModal('whatsApp');
  };

  const handleSaveWhatsApp = () => {
    if (!whatsAppTemplateInput.trim()) {
      showAlert({
        title: 'Empty Template',
        message: 'Please provide a reminder message template.',
        type: 'warning',
      });
      return;
    }
    const requiredTags = ['{name}', '{amount}', '{gym}'];
    const missingTags = requiredTags.filter((tag) => !whatsAppTemplateInput.includes(tag));
    if (missingTags.length > 0) {
      showAlert({
        title: 'Required Variables Missing',
        message: `Keep these variables in the message: ${missingTags.join(', ')}`,
        type: 'warning',
      });
      return;
    }
    updateSettings({ whatsAppTemplate: whatsAppTemplateInput.trim() });
    playTaptic('success');
    setActiveModal(null);
    showAlert({
      title: 'Template Updated',
      message: 'WhatsApp reminder message template saved.',
      type: 'success',
    });
  };

  const handleToggleNotifications = async (val: boolean) => {
    playTaptic('light');
    if (val) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        showAlert({
          title: 'Permission Denied',
          message: 'Please enable notifications in your phone Settings to receive payment reminders.',
          type: 'warning',
        });
        return;
      }
      updateSettings({ notificationReminders: true });
    } else {
      await cancelAllDueNotifications();
      updateSettings({ notificationReminders: false });
    }
  };

  const handleToggleAbsentPolicy = (val: boolean) => {
    playTaptic('light');
    updateSettings({ absentMonthPolicy: val });
  };

  // Full Database Backup Export (Zero Server)
  const handleExportFullBackup = async () => {
    playTaptic('medium');
    try {
      const backup = await exportBackup();
      const jsonContent = JSON.stringify(backup, null, 2);

      if (Platform.OS === 'web') {
        const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute(
          'download',
          `Royal_Gym_Backup_${new Date().toISOString().slice(0, 10)}.json`
        );
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showAlert({
          title: 'Backup Exported',
          message: 'Full gym database backup downloaded as JSON.',
          type: 'success',
        });
      } else {
        const fileName = `Royal_Gym_Backup_${toLocalISODate(new Date())}.json`;
        const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
        await FileSystem.writeAsStringAsync(fileUri, jsonContent, {
          encoding: FileSystem.EncodingType.UTF8,
        });

        const canShare = await Sharing.isAvailableAsync().catch(() => false);
        if (canShare) {
          await Sharing.shareAsync(fileUri, {
            mimeType: 'application/json',
            dialogTitle: 'Save Royal Gym Full Backup File',
            UTI: 'public.json',
          });
          showAlert({
            title: 'Backup Ready',
            message: 'Full gym database backup exported as JSON file.',
            type: 'success',
          });
        } else {
          await Share.share({
            message: jsonContent,
            title: 'Royal Gym Full Backup',
          });
        }
      }
    } catch {
      showAlert({
        title: 'Export Failed',
        message: 'Could not export backup data.',
        type: 'error',
      });
    }
  };

  // Safe Database Restore (Zero Server)
  const handlePerformRestore = async () => {
    if (!restoreJsonInput.trim()) {
      showAlert({
        title: 'Empty Input',
        message: 'Please paste your Royal Gym backup JSON string.',
        type: 'warning',
      });
      return;
    }

    try {
      JSON.parse(restoreJsonInput.trim());
      setRestoreConfirmOpen(true);
    } catch (err: unknown) {
      playTaptic('warning');
      const msg = err instanceof Error ? err.message : 'Invalid Royal Gym backup JSON.';
      showAlert({
        title: 'Restore Failed',
        message: msg,
        type: 'error',
      });
    }
  };

  const confirmRestore = async () => {
    setRestoreConfirmOpen(false);
    try {
      const parsed = JSON.parse(restoreJsonInput.trim());
      await restoreBackup(parsed);
      playTaptic('success');
      setActiveModal(null);
      setRestoreJsonInput('');
      showAlert({
        title: 'Restore Complete',
        message: `Successfully restored ${parsed.members?.length || 0} members and ${parsed.payments?.length || 0} payment records.`,
        type: 'success',
      });
    } catch (err: unknown) {
      playTaptic('warning');
      const msg = err instanceof Error ? err.message : 'Invalid Royal Gym backup JSON.';
      showAlert({ title: 'Restore Failed', message: msg, type: 'error' });
    }
  };

  const handlePickBackupFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/json',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const file = result.assets[0];
      const content = await FileSystem.readAsStringAsync(file.uri);
      setRestoreJsonInput(content);
      showAlert({ title: 'Backup Selected', message: `${file.name} is ready to restore.`, type: 'success' });
    } catch (error) {
      showAlert({
        title: 'File Selection Failed',
        message: error instanceof Error ? error.message : 'Could not read the selected JSON file.',
        type: 'error',
      });
    }
  };

  const handleExportReport = async () => {
    playTaptic('medium');
    const escapeCsvCell = (val: string | number | undefined): string => {
      const raw = String(val ?? '').replace(/"/g, '""');
      const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
      return `"${safe}"`;
    };
    const header = 'Receipt,Member,Phone,Amount,Mode,Date,Status\n';
    const rows = payments
      .map(
        (p) =>
          `${escapeCsvCell(p.receiptNumber)},${escapeCsvCell(p.memberName)},${escapeCsvCell(p.memberPhone)},${p.amount},${escapeCsvCell(p.mode)},${escapeCsvCell(p.dateStr)},${escapeCsvCell(p.status)}`
      )
      .join('\n');
    const csvContent = header + rows;

    try {
      if (Platform.OS === 'web') {
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute(
          'download',
          `Royal_Gym_Ledger_${new Date().toISOString().slice(0, 10)}.csv`
        );
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showAlert({ title: 'Export Complete', message: 'Ledger report downloaded as CSV.', type: 'success' });
      } else {
        const fileName = `Royal_Gym_Ledger_${toLocalISODate(new Date())}.csv`;
        const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
        await FileSystem.writeAsStringAsync(fileUri, csvContent, {
          encoding: FileSystem.EncodingType.UTF8,
        });

        const canShare = await Sharing.isAvailableAsync().catch(() => false);
        if (canShare) {
          await Sharing.shareAsync(fileUri, {
            mimeType: 'text/csv',
            dialogTitle: 'Share Royal Gym Ledger CSV',
            UTI: 'public.comma-separated-values-text',
          });
          showAlert({
            title: 'Ledger Exported',
            message: 'Ledger CSV file generated and ready to share or view in Excel/Sheets.',
            type: 'success',
          });
        } else {
          await Share.share({
            message: csvContent,
            title: 'Royal Gym Ledger Export',
          });
        }
      }
    } catch {
      showAlert({ title: 'Export', message: 'Ledger ready for export.', type: 'info' });
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Top Header */}
      <View style={styles.topHeader}>
        <Text style={styles.titleText}>Settings</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          {/* Gym Profile Summary Card */}
          <ScalePressable
            style={styles.profileCard}
            onPress={handleOpenProfileModal}
            haptic="light"
          >
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
            <View style={styles.profileInfo}>
              <Text style={styles.gymName} numberOfLines={1}>
                {settings.gymName}
              </Text>
              <Text style={styles.gymSubtitle} numberOfLines={1}>
                {settings.location}
              </Text>
            </View>
            <ChevronRight size={18} color="#C7C7CC" strokeWidth={2.2} />
          </ScalePressable>

          {/* =====================================
              SECTION 1: PLANS & PRICING
              ===================================== */}
          <Text style={styles.sectionHeader}>PLANS &amp; PRICING</Text>

          <View style={styles.groupedCard}>
            {/* Membership Plans Setup */}
            <ScalePressable
              style={styles.cellRow}
              onPress={handleOpenPlansModal}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#C5A059' }]}>
                <Tag size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle} numberOfLines={1}>Membership Plans</Text>
                  <Text style={styles.cellSub} numberOfLines={1}>
                    {settings.plans?.length || 3} Plans Active (1M, 3M, 12M)
                  </Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Admission Fee Setup */}
            <ScalePressable
              style={styles.cellRow}
              onPress={handleOpenAdmissionModal}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#34C759' }]}>
                <Banknote size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle} numberOfLines={1}>Admission Fee</Text>
                  <Text style={styles.cellSub} numberOfLines={1}>₹{settings.admissionFee} one-time charge</Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>
          </View>

          {/* =====================================
              SECTION 2: BILLING & NOTIFICATIONS
              ===================================== */}
          <Text style={styles.sectionHeader}>BILLING &amp; NOTIFICATIONS</Text>

          <View style={styles.groupedCard}>
            {/* Absent Month Policy */}
            <View style={styles.cellRow}>
              <View style={[styles.iconBox, { backgroundColor: '#AF52DE' }]}>
                <Moon size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>Absent Month Policy</Text>
                  <Text style={styles.cellSub}>Skip charging inactive members</Text>
                </View>
                <Switch
                  value={settings.absentMonthPolicy}
                  onValueChange={handleToggleAbsentPolicy}
                  trackColor={{ false: '#E2E8F0', true: '#007AFF' }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </View>

            <View style={styles.rowDivider} />

            {/* WhatsApp Reminder Template */}
            <ScalePressable
              style={styles.cellRow}
              onPress={handleOpenWhatsAppModal}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#25D366' }]}>
                <MessageSquare size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>WhatsApp Reminder Template</Text>
                  <Text style={styles.cellSub} numberOfLines={1}>
                    {settings.whatsAppTemplate}
                  </Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Due Notifications */}
            <View style={styles.cellRow}>
              <View style={[styles.iconBox, { backgroundColor: '#FF9500' }]}>
                <Bell size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>Notification Reminders</Text>
                  <Text style={styles.cellSub}>Daily alerts on phone for overdue fees</Text>
                </View>
                <Switch
                  value={settings.notificationReminders}
                  onValueChange={handleToggleNotifications}
                  trackColor={{ false: '#E2E8F0', true: '#007AFF' }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </View>

            <View style={styles.rowDivider} />

            {/* Daily Summary Time */}
            <ScalePressable
              style={styles.cellRow}
              onPress={() => {
                playTaptic('light');
                setActiveModal('summaryTime');
              }}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#FF3B30' }]}>
                <Clock size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View>
                  <Text style={styles.cellTitle}>Daily Summary Alert Time</Text>
                  <Text style={styles.cellSub}>{settings.dailySummaryTime || '08:00 AM'}</Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>
          </View>

          {/* =====================================
              SECTION 3: LOCAL BACKUP & STORAGE
              ===================================== */}
          <Text style={styles.sectionHeader}>LOCAL DATA &amp; BACKUP</Text>

          {/* Local Status Banner */}
          <View style={[styles.groupedCard, { padding: 16, marginBottom: 14 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={[styles.iconBox, { backgroundColor: '#10B981', marginRight: 12 }]}>
                <HardDrive size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: '#111827', letterSpacing: -0.3 }}>
                  100% Offline Local Storage
                </Text>
                <Text style={{ fontSize: 13, color: '#6B7280', marginTop: 2 }}>
                  {members.length} members &amp; {payments.length} receipts stored securely on device
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.groupedCard}>
            {/* Export Full Backup (JSON) */}
            <ScalePressable
              style={styles.cellRow}
              onPress={handleExportFullBackup}
              haptic="medium"
            >
              <View style={[styles.iconBox, { backgroundColor: '#C5A059' }]}>
                <Download size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View>
                  <Text style={styles.cellTitle}>Export Full Backup (JSON)</Text>
                  <Text style={styles.cellSub}>Share or save complete backup to WhatsApp / Files</Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Export Ledger Report (CSV / Excel) */}
            <ScalePressable
              style={styles.cellRow}
              onPress={handleExportReport}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#10B981' }]}>
                <FileSpreadsheet size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View>
                  <Text style={styles.cellTitle}>Export Payment Ledger (CSV)</Text>
                  <Text style={styles.cellSub}>CSV file ({payments.length} txns) — open in Excel or share via WhatsApp</Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Restore Database Backup */}
            <ScalePressable
              style={styles.cellRow}
              onPress={() => {
                playTaptic('light');
                setActiveModal('restore');
              }}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#007AFF' }]}>
                <UploadCloud size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View>
                  <Text style={styles.cellTitle}>Restore from Backup JSON</Text>
                  <Text style={styles.cellSub}>Import previously exported backup</Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>
          </View>

          {/* App Info Footer */}
          <View style={{ alignItems: 'center', marginTop: 32, marginBottom: 16 }}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#9CA3AF', letterSpacing: 0.5 }}>
              ROYAL GYM • 100% OFFLINE EDITION
            </Text>
            <Text style={{ fontSize: 12, color: '#D1D5DB', marginTop: 4 }}>
              Version 1.0.0 • No Server Dependency
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* ========================================================
          MODAL 1: GYM PROFILE (Name & Location)
          ======================================================== */}
      <Modal
        visible={activeModal === 'profile'}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalOverlay} onPress={() => setActiveModal(null)}>
            <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Gym Profile</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>GYM NAME</Text>
              <TextInput
                style={styles.textInput}
                value={gymNameInput}
                onChangeText={setGymNameInput}
                placeholder="Enter gym name"
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.inputLabel}>LOCATION / CITY</Text>
              <TextInput
                style={styles.textInput}
                value={locationInput}
                onChangeText={setLocationInput}
                placeholder="Enter gym address or city"
                placeholderTextColor="#94A3B8"
              />

              <ScalePressable
                style={styles.saveActionBtn}
                onPress={handleSaveProfile}
                haptic="success"
              >
                <Text style={styles.saveActionText}>Save Changes</Text>
              </ScalePressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      <RoyalAlertDialog
        visible={restoreConfirmOpen}
        title="Replace Current Gym Data?"
        message="This will replace the members, payments, and settings currently stored on this device. Continue only if this backup is the one you want."
        confirmText="Replace Data"
        cancelText="Cancel"
        destructive
        onCancel={() => setRestoreConfirmOpen(false)}
        onConfirm={confirmRestore}
      />

      {/* ========================================================
          MODAL 2: MEMBERSHIP PLANS
          ======================================================== */}
      <Modal
        visible={activeModal === 'membership'}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalOverlay} onPress={() => setActiveModal(null)}>
            <Pressable
              style={[styles.modalSheet, { maxHeight: '85%' }]}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Membership Plans</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                {editablePlans.map((plan, index) => (
                  <View key={plan.id} style={styles.planEditCard}>
                    <View style={styles.planEditHeader}>
                      <Text style={styles.planEditNumber}>PLAN {index + 1}</Text>
                      {editablePlans.length > 1 && (
                        <TouchableOpacity onPress={() => handleRemovePlan(plan.id)}>
                          <Trash2 size={16} color="#DC2626" />
                        </TouchableOpacity>
                      )}
                    </View>

                    <Text style={styles.inputLabel}>PLAN NAME</Text>
                    <TextInput
                      style={styles.textInput}
                      value={plan.name}
                      onChangeText={(text) => {
                        const copy = [...editablePlans];
                        copy[index].name = text;
                        setEditablePlans(copy);
                      }}
                      placeholder="Enter plan name"
                      placeholderTextColor="#94A3B8"
                    />

                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.inputLabel}>MONTHS</Text>
                        <TextInput
                          style={styles.textInput}
                          value={plan.durationMonths === 0 ? '' : plan.durationMonths.toString()}
                          onChangeText={(text) => {
                            const copy = [...editablePlans];
                            const cleaned = text.replace(/[^0-9]/g, '');
                            copy[index].durationMonths = cleaned === '' ? 0 : parseInt(cleaned, 10);
                            setEditablePlans(copy);
                          }}
                          keyboardType="numeric"
                          placeholder="Duration (months)"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.inputLabel}>FEE (₹)</Text>
                        <TextInput
                          style={styles.textInput}
                          value={plan.fee === 0 ? '' : plan.fee.toString()}
                          onChangeText={(text) => {
                            const copy = [...editablePlans];
                            const cleaned = text.replace(/[^0-9]/g, '');
                            copy[index].fee = cleaned === '' ? 0 : parseInt(cleaned, 10);
                            setEditablePlans(copy);
                          }}
                          keyboardType="numeric"
                          placeholder="Plan fee in ₹"
                          placeholderTextColor="#94A3B8"
                        />
                      </View>
                    </View>
                  </View>
                ))}

                <TouchableOpacity style={styles.addPlanBtn} onPress={handleAddPlan}>
                  <Plus size={16} color="#007AFF" />
                  <Text style={styles.addPlanBtnText}>Add Another Plan</Text>
                </TouchableOpacity>
              </ScrollView>

              <ScalePressable
                style={styles.saveActionBtn}
                onPress={handleSavePlans}
                haptic="success"
              >
                <Text style={styles.saveActionText}>Save All Plans</Text>
              </ScalePressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================
          MODAL 3: ADMISSION FEE
          ======================================================== */}
      <Modal
        visible={activeModal === 'admission'}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalOverlay} onPress={() => setActiveModal(null)}>
            <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Admission Fee</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>ONE-TIME ADMISSION CHARGE (₹)</Text>
              <TextInput
                style={styles.textInput}
                value={admissionFeeInput}
                onChangeText={setAdmissionFeeInput}
                keyboardType="numeric"
                placeholder="Enter admission fee in ₹"
                placeholderTextColor="#94A3B8"
              />

              <ScalePressable
                style={styles.saveActionBtn}
                onPress={handleSaveAdmission}
                haptic="success"
              >
                <Text style={styles.saveActionText}>Save Fee</Text>
              </ScalePressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================
          MODAL 4: WHATSAPP TEMPLATE
          ======================================================== */}
      <Modal
        visible={activeModal === 'whatsApp'}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalOverlay} onPress={() => setActiveModal(null)}>
            <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>WhatsApp Reminder</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>MESSAGE TEMPLATE</Text>
              <TextInput
                style={[styles.textInput, { height: 100, textAlignVertical: 'top' }]}
                value={whatsAppTemplateInput}
                onChangeText={setWhatsAppTemplateInput}
                placeholder="Enter message template: Dear {name}, your fee of {amount} is due for {gym}"
                placeholderTextColor="#94A3B8"
                multiline
              />

              <Text style={styles.templateHelpText}>
                Supported tags: {'{name}'}, {'{amount}'}, {'{gym}'}
              </Text>

              <ScalePressable
                style={styles.saveActionBtn}
                onPress={handleSaveWhatsApp}
                haptic="success"
              >
                <Text style={styles.saveActionText}>Save Template</Text>
              </ScalePressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================
          MODAL 5: SUMMARY TIME
          ======================================================== */}
      <Modal
        visible={activeModal === 'summaryTime'}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalOverlay} onPress={() => setActiveModal(null)}>
            <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Daily Alert Time</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              {['07:00 AM', '08:00 AM', '09:00 AM', '10:00 AM', '06:00 PM', '08:00 PM'].map((t) => {
                const isSelected = (settings.dailySummaryTime || '08:00 AM') === t;
                return (
                  <TouchableOpacity
                    key={t}
                    style={[
                      styles.cellRow,
                      {
                        paddingVertical: 14,
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: 'rgba(0,0,0,0.06)',
                      },
                    ]}
                    onPress={() => {
                      playTaptic('selection');
                      updateSettings({ dailySummaryTime: t });
                      setActiveModal(null);
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 16,
                        fontWeight: isSelected ? '700' : '500',
                        color: isSelected ? '#007AFF' : '#111827',
                      }}
                    >
                      {t}
                    </Text>
                    {isSelected && <Check size={18} color="#007AFF" strokeWidth={2.5} />}
                  </TouchableOpacity>
                );
              })}
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================
          MODAL 6: RESTORE DATABASE BACKUP
          ======================================================== */}
      <Modal
        visible={activeModal === 'restore'}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalOverlay} onPress={() => setActiveModal(null)}>
            <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Restore Database Backup</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalSubHeader}>
                Pick the exported .json backup file from your phone. You can paste JSON manually only if needed.
              </Text>

              <ScalePressable style={[styles.saveActionBtn, { backgroundColor: '#007AFF', marginBottom: 14 }]} onPress={handlePickBackupFile} haptic="light">
                <Text style={styles.saveActionText}>Pick Backup File</Text>
              </ScalePressable>

              <Text style={styles.inputLabel}>BACKUP JSON DATA</Text>
              <TextInput
                style={[
                  styles.textInput,
                  {
                    height: 120,
                    textAlignVertical: 'top',
                    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                    fontSize: 12,
                  },
                ]}
                value={restoreJsonInput}
                onChangeText={setRestoreJsonInput}
                placeholder='{"app": "RoyalGym", "version": "3.0", "members": [...], "payments": [...] }'
                placeholderTextColor="#94A3B8"
                multiline
                autoCapitalize="none"
                autoCorrect={false}
              />

              <ScalePressable
                style={[styles.saveActionBtn, { backgroundColor: '#10B981' }]}
                onPress={handlePerformRestore}
                haptic="success"
              >
                <Text style={styles.saveActionText}>Restore Records</Text>
              </ScalePressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

    </SafeAreaView>
  );
}
