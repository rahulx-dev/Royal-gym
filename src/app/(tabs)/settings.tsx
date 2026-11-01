import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Switch,
  Modal,
  Pressable,
  TouchableOpacity,
  Share,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Tag,
  Banknote,
  Calendar,
  Moon,
  MessageSquare,
  Bell,
  Clock,
  Cloud,
  Package,
  ChevronRight,
  X,
  RotateCcw,
  Check,
  Plus,
  Trash2,
  Lock,
  Download,
  FileText,
  RefreshCw,
  LogOut,
  CloudDownload,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { GymPlanConfig, GoogleAuthUser } from '../../types';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { GoogleAuthModal } from '../../components/GoogleAuthModal';
import { playTaptic } from '../../utils/haptics';
import {
  setSecureItem,
  getSecureItem,
  deleteSecureItem,
  resetFailedAttempts,
  hashPin,
  verifyOwnerPin,
} from '../../utils/secureStorage';
import { generateAndShareGymReportPdf } from '../../services/pdfService';
import { useRoyalAlert } from '../../context/AlertContext';
import { formatDate, formatTime } from '../../utils/format';

export default function SettingsScreen() {
  const {
    settings,
    updateSettings,
    members,
    payments,
    stats,
    syncState,
    loginWithGoogle,
    logoutGoogle,
    triggerManualSync,
    restoreFromCloud,
    resetToSampleData,
    restoreBackup,
  } = useGym();
  const { showAlert } = useRoyalAlert();

  // Modal visibility states
  const [activeModal, setActiveModal] = useState<
    | null
    | 'profile'
    | 'membership'
    | 'admission'
    | 'dueDate'
    | 'whatsApp'
    | 'summaryTime'
    | 'passcode'
    | 'restore'
  >(null);

  const [isGoogleModalVisible, setIsGoogleModalVisible] = useState(false);
  const [isRestoringCloud, setIsRestoringCloud] = useState(false);

  // Profile form state (Only Gym Name & Location)
  const [gymNameInput, setGymNameInput] = useState(settings.gymName);
  const [locationInput, setLocationInput] = useState(settings.location);
  const [currentPasscodeInput, setCurrentPasscodeInput] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [hasExistingPin, setHasExistingPin] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [restoreJsonInput, setRestoreJsonInput] = useState('');

  // Plans & Admission form state
  const [editablePlans, setEditablePlans] = useState<GymPlanConfig[]>(settings.plans || []);
  const [admissionFeeInput, setAdmissionFeeInput] = useState(settings.admissionFee.toString());

  // WhatsApp template state
  const [whatsAppTemplateInput, setWhatsAppTemplateInput] = useState(settings.whatsAppTemplate);

  // Derive initials for avatar
  const avatarInitials =
    (settings.gymName || 'Royal Gym')
      .split(' ')
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'RG';

  // Handlers
  const handleOpenProfileModal = () => {
    playTaptic('selection');
    setGymNameInput(settings.gymName);
    setLocationInput(settings.location);
    setActiveModal('profile');
  };

  const handleSaveProfile = () => {
    const trimmedName = gymNameInput.trim();
    if (!trimmedName) {
      showAlert({ title: 'Required', message: 'Gym Name cannot be empty.', type: 'warning' });
      return;
    }

    playTaptic('success');
    updateSettings({
      gymName: trimmedName,
      location: locationInput.trim() || 'Chandankiyari, Bokaro, Jharkhand',
    });
    setActiveModal(null);
  };

  const handleOpenMembershipModal = () => {
    playTaptic('selection');
    setEditablePlans(JSON.parse(JSON.stringify(settings.plans || [])));
    setActiveModal('membership');
  };

  const handleUpdatePlanField = (index: number, field: keyof GymPlanConfig, value: any) => {
    setEditablePlans((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleAddNewPlan = () => {
    playTaptic('light');
    const newId = `plan_${Date.now()}`;
    const nextMonths = (editablePlans[editablePlans.length - 1]?.durationMonths || 3) + 3;
    setEditablePlans((prev) => [
      ...prev,
      {
        id: newId,
        name: `${nextMonths} Months Plan`,
        durationMonths: nextMonths,
        fee: 2500,
        badge: 'Popular',
        subtitle: `Valid for ${nextMonths} months`,
      },
    ]);
  };

  const handleRemovePlan = (index: number) => {
    if (editablePlans.length <= 1) {
      showAlert({ title: 'Cannot Remove', message: 'You must have at least one membership plan.', type: 'warning' });
      return;
    }
    playTaptic('warning');
    setEditablePlans((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveMembership = () => {
    if (editablePlans.length === 0) {
      showAlert({ title: 'Required', message: 'You must have at least one membership plan.', type: 'warning' });
      return;
    }
    for (const p of editablePlans) {
      if (!p.name.trim()) {
        showAlert({ title: 'Required', message: 'Plan name cannot be empty.', type: 'warning' });
        return;
      }
      if (p.durationMonths <= 0) {
        showAlert({ title: 'Invalid Duration', message: 'Duration in months must be at least 1.', type: 'warning' });
        return;
      }
      if (typeof p.fee !== 'number' || isNaN(p.fee) || p.fee <= 0) {
        showAlert({ title: 'Invalid Fee', message: `Fee for "${p.name.trim()}" must be greater than 0.`, type: 'warning' });
        return;
      }
    }

    playTaptic('success');
    updateSettings({
      plans: editablePlans,
    });
    setActiveModal(null);
  };

  const handleOpenAdmissionModal = () => {
    playTaptic('selection');
    setAdmissionFeeInput(settings.admissionFee.toString());
    setActiveModal('admission');
  };

  const handleSaveAdmission = () => {
    const admission = Math.max(0, Math.floor(Number(admissionFeeInput) || 0));
    playTaptic('success');
    updateSettings({
      admissionFee: admission,
    });
    setActiveModal(null);
  };

  const handleSelectDueDatePolicy = (policy: string) => {
    playTaptic('success');
    updateSettings({ dueDatePolicy: policy });
    setActiveModal(null);
  };

  const handleSelectSummaryTime = (timeStr: string) => {
    playTaptic('success');
    updateSettings({ dailySummaryTime: timeStr });
    setActiveModal(null);
  };

  const handleSaveWhatsAppTemplate = () => {
    playTaptic('success');
    updateSettings({ whatsAppTemplate: whatsAppTemplateInput.trim() });
    setActiveModal(null);
  };

  const handleToggleAbsentPolicy = (val: boolean) => {
    playTaptic('light');
    updateSettings({ absentMonthPolicy: val });
  };

  const handleToggleNotificationReminders = (val: boolean) => {
    playTaptic('light');
    updateSettings({ notificationReminders: val });
  };

  const handleDownloadPdfReport = async () => {
    playTaptic('medium');
    setIsGeneratingPdf(true);
    try {
      await generateAndShareGymReportPdf({
        settings,
        members,
        stats,
      });
      playTaptic('success');
    } catch {
      playTaptic('warning');
      showAlert({
        title: 'PDF Report Error',
        message: 'Could not generate the gym PDF report. Please try again.',
        type: 'warning',
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleFirebaseSyncNow = async () => {
    playTaptic('medium');
    const ok = await triggerManualSync();
    if (ok) {
      playTaptic('success');
    } else {
      playTaptic('warning');
      showAlert({
        title: 'Offline Queue Saved',
        message: 'Your records and photos are safely saved on this device and will upload automatically when internet is available.',
        type: 'info',
      });
    }
  };

  const handleSignOutGoogle = () => {
    playTaptic('warning');
    showAlert({
      title: 'Sign Out of Google?',
      message: 'Cloud Sync will be turned off and the app will switch to 100% Offline Mode. All your existing members, photos, and payments on this phone will remain completely safe.',
      confirmText: 'Sign Out',
      cancelText: 'Cancel',
      destructive: true,
      onConfirm: async () => {
        await logoutGoogle();
        playTaptic('success');
      },
    });
  };

  const handleRestoreFromCloudPress = async () => {
    playTaptic('medium');
    setIsRestoringCloud(true);
    try {
      const restored = await restoreFromCloud();
      if (!restored) {
        playTaptic('warning');
        showAlert({
          title: 'No Cloud Backup Found',
          message: 'No cloud records were found in Firebase Firestore yet, or Firebase credentials are not configured.',
          type: 'warning',
        });
      } else {
        playTaptic('success');
        showAlert({
          title: 'Cloud Recovery Complete',
          message: `Restored ${restored.membersCount} members (with inline photos) and ${restored.paymentsCount} payment transactions from Firebase.`,
          type: 'success',
        });
      }
    } catch {
      playTaptic('warning');
      showAlert({
        title: 'Cloud Restore Error',
        message: 'Could not pull backup from Firebase. Check your connection.',
        type: 'error',
      });
    } finally {
      setIsRestoringCloud(false);
    }
  };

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
      showAlert({
        title: 'Restore Failed',
        message: msg,
        type: 'error',
      });
    }
  };

  const handleSavePasscode = async () => {
    try {
      const existingHash = await getSecureItem('owner_pin_hash');
      if (existingHash) {
        const isCurrentValid = await verifyOwnerPin(currentPasscodeInput);
        if (!isCurrentValid) {
          playTaptic('warning');
          showAlert({
            title: 'Incorrect Current PIN',
            message: 'Please enter your current 4-digit Owner PIN to authorize this change.',
            type: 'warning',
          });
          return;
        }
      }
      const cleanPin = passcodeInput.trim().replace(/[^0-9]/g, '');
      if (cleanPin.length !== 4) {
        showAlert({
          title: 'Invalid New PIN',
          message: 'Please enter a new 4-digit numeric passcode.',
          type: 'warning',
        });
        return;
      }
      await setSecureItem('owner_pin_hash', hashPin(cleanPin));
      updateSettings({ isPasscodeEnabled: true });
      playTaptic('success');
      setCurrentPasscodeInput('');
      setPasscodeInput('');
      setActiveModal(null);
      showAlert({
        title: 'Passcode Updated',
        message: 'Your owner passcode has been securely hashed and updated.',
        type: 'success',
      });
    } catch {
      showAlert({
        title: 'Security Error',
        message: 'Failed to update passcode in secure storage.',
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
        await Share.share({
          message: csvContent,
          title: 'Royal Gym Ledger Export',
        });
      }
    } catch {
      showAlert({ title: 'Export', message: 'Ledger ready for export.', type: 'info' });
    }
  };

  const handleResetData = () => {
    showAlert({
      title: 'Reset Gym Records',
      message: 'This will reset all members and payment transactions back to an empty zero-data state. This cannot be undone.',
      confirmText: 'Reset Records',
      cancelText: 'Cancel',
      destructive: true,
      onConfirm: () => {
        playTaptic('warning');
        resetToSampleData();
        showAlert({ title: 'Reset Complete', message: 'Gym data has been cleared.', type: 'success' });
      },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Centered Large Header */}
      <View style={styles.topHeader}>
        <Text style={styles.titleText}>Settings</Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.container}>
          {/* =====================================
              TOP GYM PROFILE CARD
              ===================================== */}
          <ScalePressable
            style={styles.profileCard}
            onPress={handleOpenProfileModal}
            haptic="light"
          >
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{avatarInitials}</Text>
            </View>

            <View style={styles.profileInfo}>
              <Text style={styles.gymName} numberOfLines={1}>
                {settings.gymName || 'Royal Gym'}
              </Text>
              <Text style={styles.gymSubtitle} numberOfLines={1}>
                {settings.location || 'Main Road, Bokaro'}
              </Text>
            </View>

            <ChevronRight size={18} color="#C7C7CC" strokeWidth={2.4} />
          </ScalePressable>

          {/* =====================================
              SECTION 1: GYM PREFERENCES
              ===================================== */}
          <Text style={styles.sectionHeader}>GYM PREFERENCES</Text>
          <View style={styles.groupedCard}>
            {/* Membership Plans */}
            <ScalePressable
              style={styles.cellRow}
              onPress={handleOpenMembershipModal}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#FF3B30' }]}>
                <Tag size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <Text style={styles.cellTitle} numberOfLines={1}>
                  Membership Plans
                </Text>
                <View style={styles.cellRight}>
                  <Text style={styles.cellValue} numberOfLines={1}>
                    {settings.plans && settings.plans.length > 0
                      ? settings.plans.map((p) => `${p.durationMonths} Mo: ₹${p.fee}`).join(' • ')
                      : `₹${settings.monthlyFee}/mo`}
                  </Text>
                  <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
                </View>
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Admission Fee */}
            <ScalePressable
              style={styles.cellRow}
              onPress={handleOpenAdmissionModal}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#34C759' }]}>
                <Banknote size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <Text style={styles.cellTitle}>Admission Fee</Text>
                <View style={styles.cellRight}>
                  <Text style={styles.cellValue}>₹{settings.admissionFee} Standard</Text>
                  <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
                </View>
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Due Date Policy */}
            <ScalePressable
              style={styles.cellRow}
              onPress={() => {
                playTaptic('selection');
                setActiveModal('dueDate');
              }}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#007AFF' }]}>
                <Calendar size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View>
                  <Text style={styles.cellTitle}>Due Date Policy</Text>
                  <Text style={styles.cellSub}>{settings.dueDatePolicy || '5th of month'}</Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Absent Month Policy */}
            <View style={styles.cellRow}>
              <View style={[styles.iconBox, { backgroundColor: '#0A84FF' }]}>
                <Moon size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View>
                  <Text style={styles.cellTitle}>Absent Month Policy</Text>
                  <Text style={styles.cellSub}>
                    {settings.absentMonthPolicy
                      ? 'Waive regular fee enabled'
                      : 'Standard monthly fee applies'}
                  </Text>
                </View>
                <Switch
                  value={settings.absentMonthPolicy}
                  onValueChange={handleToggleAbsentPolicy}
                  trackColor={{ false: '#E2E8F0', true: '#007AFF' }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </View>
          </View>

          {/* =====================================
              SECTION 2: NOTIFICATIONS & WHATSAPP
              ===================================== */}
          <Text style={styles.sectionHeader}>NOTIFICATIONS &amp; WHATSAPP</Text>
          <View style={styles.groupedCard}>
            {/* WhatsApp Reminder */}
            <ScalePressable
              style={styles.cellRow}
              onPress={() => {
                playTaptic('selection');
                setWhatsAppTemplateInput(settings.whatsAppTemplate);
                setActiveModal('whatsApp');
              }}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#25D366' }]}>
                <MessageSquare size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View>
                  <Text style={styles.cellTitle}>WhatsApp Reminder</Text>
                  <Text style={[styles.cellSub, { color: '#16A34A' }]}>
                    Auto-draft template
                  </Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Overdue Alert Badges */}
            <View style={styles.cellRow}>
              <View style={[styles.iconBox, { backgroundColor: '#FF3B30' }]}>
                <Bell size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <Text style={styles.cellTitle}>Overdue Alert Badges</Text>
                <Switch
                  value={settings.notificationReminders}
                  onValueChange={handleToggleNotificationReminders}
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
                playTaptic('selection');
                setActiveModal('summaryTime');
              }}
              haptic="light"
            >
              <View style={[styles.iconBox, { backgroundColor: '#A0C4FF' }]}>
                <Clock size={18} color="#0050D8" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View>
                  <Text style={styles.cellTitle}>Daily Summary Time</Text>
                  <Text style={styles.cellSub}>{settings.dailySummaryTime || '08:00 AM'}</Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>
          </View>

          {/* =====================================
              SECTION 3: CLOUD SYNC & REPORTS
              ===================================== */}
          <Text style={styles.sectionHeader}>CLOUD SYNC &amp; REPORTS</Text>

          {syncState.isAuthenticated && syncState.user ? (
            /* CASE A: LOGGED IN WITH GOOGLE */
            <View style={styles.syncDashboardCard}>
              <View style={styles.connectedBadgeRow}>
                <Text style={styles.connectedBadgeText} numberOfLines={1}>
                  🟢 Connected as {syncState.user.email}
                </Text>
              </View>

              <View style={styles.syncDashboardTop}>
                <View style={styles.syncStatusRow}>
                  <View
                    style={[
                      styles.syncIndicatorDot,
                      syncState.pendingCount === 0
                        ? { backgroundColor: '#10B981' }
                        : { backgroundColor: '#F59E0B' },
                    ]}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.syncDashboardTitle}>
                      {syncState.pendingCount === 0
                        ? 'All data & photos backed up to Firebase'
                        : `${syncState.pendingCount} item${
                            syncState.pendingCount === 1 ? '' : 's'
                          } pending background upload`}
                    </Text>
                    <Text style={styles.syncDashboardSub}>
                      {syncState.lastSyncedAt
                        ? `Last synced: ${formatDate(new Date(syncState.lastSyncedAt))} • ${formatTime(
                            new Date(syncState.lastSyncedAt)
                          )}`
                        : 'Cloud Firestore Spark • Syncs automatically in background'}
                    </Text>
                  </View>
                </View>

                <ScalePressable
                  style={styles.syncNowBtn}
                  onPress={handleFirebaseSyncNow}
                  disabled={syncState.isSyncing}
                  haptic="medium"
                >
                  {syncState.isSyncing ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <RefreshCw size={14} color="#FFFFFF" strokeWidth={2.4} />
                      <Text style={styles.syncNowBtnText}>Sync Now</Text>
                    </>
                  )}
                </ScalePressable>
              </View>

              <View style={styles.cloudActionsFooter}>
                <TouchableOpacity
                  style={styles.cloudRestoreInlineBtn}
                  onPress={handleRestoreFromCloudPress}
                  disabled={isRestoringCloud}
                  activeOpacity={0.75}
                >
                  {isRestoringCloud ? (
                    <ActivityIndicator size="small" color="#C5A059" />
                  ) : (
                    <>
                      <CloudDownload size={14} color="#C5A059" strokeWidth={2.2} />
                      <Text style={styles.cloudRestoreInlineText}>1-Tap Cloud Recovery</Text>
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.signOutGoogleBtn}
                  onPress={handleSignOutGoogle}
                  activeOpacity={0.75}
                >
                  <LogOut size={14} color="#DC2626" strokeWidth={2.2} />
                  <Text style={styles.signOutGoogleText}>Sign Out of Google</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            /* CASE B: NOT LOGGED IN (100% OFFLINE MODE) */
            <View style={styles.offlineSyncCard}>
              <Text style={styles.offlineSyncTitle}>
                ⚪ Cloud Sync: Disconnected (Offline Mode)
              </Text>
              <Text style={styles.offlineSyncSub}>
                All data saved locally on this phone. Connect Google account for cloud backup.
              </Text>

              <ScalePressable
                style={styles.connectGoogleBtn}
                onPress={() => {
                  playTaptic('medium');
                  setIsGoogleModalVisible(true);
                }}
                haptic="medium"
              >
                <Cloud size={16} color="#FFFFFF" strokeWidth={2.3} />
                <Text style={styles.connectGoogleBtnText}>Connect Google Account</Text>
              </ScalePressable>
            </View>
          )}

          <View style={styles.groupedCard}>
            {/* Primary Button: Download Full Gym Report (PDF) */}
            <ScalePressable
              style={styles.cellRow}
              onPress={handleDownloadPdfReport}
              disabled={isGeneratingPdf}
              haptic="medium"
            >
              <View style={[styles.iconBox, { backgroundColor: '#C5A059' }]}>
                <FileText size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>Download Full Gym Report (PDF)</Text>
                  <Text style={[styles.cellSub, { color: '#C5A059', fontWeight: '600' }]}>
                    Branded A4 Directory, Collections &amp; Dues Report
                  </Text>
                </View>
                {isGeneratingPdf ? (
                  <ActivityIndicator size="small" color="#C5A059" />
                ) : (
                  <Download size={18} color="#C5A059" strokeWidth={2.4} />
                )}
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
                <Package size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View>
                  <Text style={styles.cellTitle}>Export Payment Ledger (CSV)</Text>
                  <Text style={styles.cellSub}>Spreadsheet ({payments.length} transactions)</Text>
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
                <Cloud size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <View>
                  <Text style={styles.cellTitle}>Restore from Backup JSON</Text>
                  <Text style={styles.cellSub}>Import previously saved backup</Text>
                </View>
                <ChevronRight size={16} color="#C7C7CC" strokeWidth={2.2} />
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* App Passcode Lock */}
            <View style={styles.cellRow}>
              <View style={[styles.iconBox, { backgroundColor: '#5856D6' }]}>
                <Lock size={18} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <View style={styles.cellContent}>
                <TouchableOpacity
                  style={{ flex: 1 }}
                  onPress={async () => {
                    playTaptic('light');
                    const existing = await getSecureItem('owner_pin_hash');
                    setHasExistingPin(Boolean(existing));
                    setCurrentPasscodeInput('');
                    setPasscodeInput('');
                    setActiveModal('passcode');
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={styles.cellTitle}>Owner Passcode PIN</Text>
                  <Text style={[styles.cellSub, { color: '#007AFF' }]}>
                    Secure Store Active • Tap to change PIN
                  </Text>
                </TouchableOpacity>
                <Switch
                  value={settings.isPasscodeEnabled ?? false}
                  onValueChange={async (val) => {
                    playTaptic('light');
                    const existing = await getSecureItem('owner_pin_hash');
                    setHasExistingPin(Boolean(existing));
                    if (!val) {
                      if (!existing) {
                        updateSettings({ isPasscodeEnabled: false });
                        return;
                      }
                      setCurrentPasscodeInput('');
                      setPasscodeInput('');
                      setActiveModal('passcode');
                      showAlert({
                        title: 'Verification Required',
                        message: 'To disable passcode lock, enter your current PIN in the security sheet.',
                        type: 'info',
                      });
                      return;
                    }
                    // Enabling passcode: Always require setting or confirming PIN in modal
                    setCurrentPasscodeInput('');
                    setPasscodeInput('');
                    setActiveModal('passcode');
                  }}
                  trackColor={{ false: '#E2E8F0', true: '#007AFF' }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </View>
          </View>

          {/* Reset Action */}
          <TouchableOpacity
            style={styles.resetButton}
            onPress={handleResetData}
            activeOpacity={0.8}
          >
            <RotateCcw size={15} color="#DC2626" strokeWidth={2} />
            <Text style={styles.resetButtonText}>Reset to Sample Records</Text>
          </TouchableOpacity>

          <Text style={styles.versionFootnote}>
            Royal Gym iOS • v1.0.0 • 100% Offline-First
          </Text>
        </View>
      </ScrollView>

      {/* ========================================================
          GOOGLE AUTH MODAL (Reusable Bottom Sheet from Settings)
          ======================================================== */}
      <GoogleAuthModal
        mode="modal"
        visible={isGoogleModalVisible}
        onClose={() => setIsGoogleModalVisible(false)}
        onGoogleLogin={async (user: GoogleAuthUser) => {
          await loginWithGoogle(user);
          setIsGoogleModalVisible(false);
        }}
        onSkipOffline={async () => {
          setIsGoogleModalVisible(false);
        }}
        defaultGymName={settings.gymName || 'Royal Gym'}
      />

      {/* ========================================================
          MODAL 1: EDIT PROFILE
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
                <Text style={styles.modalTitle}>Edit Gym Profile</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.inputLabel}>GYM NAME</Text>
                <TextInput
                  style={styles.textInput}
                  value={gymNameInput}
                  onChangeText={setGymNameInput}
                  placeholder="e.g. Royal Gym"
                  placeholderTextColor="#94A3B8"
                />

                <Text style={styles.inputLabel}>LOCATION / ADDRESS</Text>
                <TextInput
                  style={styles.textInput}
                  value={locationInput}
                  onChangeText={setLocationInput}
                  placeholder="e.g. Main Road, Bokaro"
                  placeholderTextColor="#94A3B8"
                />

                <ScalePressable style={styles.saveActionBtn} onPress={handleSaveProfile} haptic="success">
                  <Text style={styles.saveActionText}>Save Changes</Text>
                </ScalePressable>
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================
          MODAL 2: EDIT MEMBERSHIP FEES & DURATION
          ======================================================== */}
      <Modal
        visible={activeModal === 'membership'}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalOverlay} onPress={() => setActiveModal(null)}>
            <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Membership Plans &amp; Durations</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.modalSubHeader}>
                  Set duration in months and fee. These will appear in Add Member and across the app.
                </Text>

                {editablePlans.map((plan, index) => (
                  <View key={plan.id || index} style={styles.planEditCard}>
                    <View style={styles.planEditHeader}>
                      <Text style={styles.planEditNumber}>PLAN #{index + 1}</Text>
                      {editablePlans.length > 1 && (
                        <TouchableOpacity
                          onPress={() => handleRemovePlan(index)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Trash2 size={16} color="#EF4444" />
                        </TouchableOpacity>
                      )}
                    </View>

                    <Text style={styles.inputLabel}>PLAN NAME</Text>
                    <TextInput
                      style={styles.textInput}
                      value={plan.name}
                      onChangeText={(val) => handleUpdatePlanField(index, 'name', val)}
                      placeholder="e.g. 1 Month Plan"
                      placeholderTextColor="#94A3B8"
                    />

                    <View style={styles.planInlineRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.inputLabel}>DURATION (MONTHS)</Text>
                        <TextInput
                          style={styles.textInput}
                          value={plan.durationMonths.toString()}
                          onChangeText={(val) =>
                            handleUpdatePlanField(
                              index,
                              'durationMonths',
                              Math.max(1, parseInt(val, 10) || 1)
                            )
                          }
                          placeholder="1"
                          placeholderTextColor="#94A3B8"
                          keyboardType="numeric"
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.inputLabel}>PLAN FEE (₹)</Text>
                        <TextInput
                          style={styles.textInput}
                          value={plan.fee.toString()}
                          onChangeText={(val) =>
                            handleUpdatePlanField(
                              index,
                              'fee',
                              Math.max(0, parseInt(val, 10) || 0)
                            )
                          }
                          placeholder="500"
                          placeholderTextColor="#94A3B8"
                          keyboardType="numeric"
                        />
                      </View>
                    </View>
                  </View>
                ))}

                <TouchableOpacity
                  style={styles.addPlanBtn}
                  onPress={handleAddNewPlan}
                  activeOpacity={0.8}
                >
                  <Plus size={16} color="#007AFF" strokeWidth={2.5} />
                  <Text style={styles.addPlanBtnText}>Add Another Plan</Text>
                </TouchableOpacity>

                <ScalePressable style={styles.saveActionBtn} onPress={handleSaveMembership} haptic="success">
                  <Text style={styles.saveActionText}>Save Plans</Text>
                </ScalePressable>
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================
          MODAL 3: EDIT ADMISSION FEE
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
                placeholder="800"
                placeholderTextColor="#94A3B8"
                keyboardType="numeric"
              />

              <ScalePressable style={styles.saveActionBtn} onPress={handleSaveAdmission} haptic="success">
                <Text style={styles.saveActionText}>Save Admission Fee</Text>
              </ScalePressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================
          MODAL 4: DUE DATE POLICY
          ======================================================== */}
      <Modal
        visible={activeModal === 'dueDate'}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalOverlay} onPress={() => setActiveModal(null)}>
            <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Due Date Policy</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              {[
                'Same day as joining date',
                '1st of every month',
                '5th of month',
                '10th of month',
                '15th of month',
              ].map((policy) => {
                const isSelected = settings.dueDatePolicy === policy;
                return (
                  <TouchableOpacity
                    key={policy}
                    style={[styles.optionRow, isSelected && styles.optionRowSelected]}
                    onPress={() => handleSelectDueDatePolicy(policy)}
                  >
                    <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>
                      {policy}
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
          MODAL 5: WHATSAPP TEMPLATE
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
                <Text style={styles.modalTitle}>WhatsApp Reminder Template</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>MESSAGE TEMPLATE</Text>
              <TextInput
                style={[styles.textInput, { height: 110, textAlignVertical: 'top' }]}
                value={whatsAppTemplateInput}
                onChangeText={setWhatsAppTemplateInput}
                placeholder="Use {name}, {amount}, {gym} tags"
                placeholderTextColor="#94A3B8"
                multiline
              />
              <Text style={styles.templateHelpText}>
                Available tags: <Text style={{ fontWeight: '600' }}>{'{name}'}</Text>,{' '}
                <Text style={{ fontWeight: '600' }}>{'{amount}'}</Text>,{' '}
                <Text style={{ fontWeight: '600' }}>{'{gym}'}</Text>
              </Text>

              <ScalePressable style={styles.saveActionBtn} onPress={handleSaveWhatsAppTemplate} haptic="success">
                <Text style={styles.saveActionText}>Save Template</Text>
              </ScalePressable>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================
          MODAL 6: DAILY SUMMARY TIME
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
                <Text style={styles.modalTitle}>Daily Summary Time</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              {['08:00 AM', '10:00 AM', '06:00 PM', '08:00 PM', '09:00 PM'].map((timeStr) => {
                const isSelected = settings.dailySummaryTime === timeStr;
                return (
                  <TouchableOpacity
                    key={timeStr}
                    style={[styles.optionRow, isSelected && styles.optionRowSelected]}
                    onPress={() => handleSelectSummaryTime(timeStr)}
                  >
                    <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>
                      {timeStr}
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
          MODAL 7: OWNER PASSCODE PIN
          ======================================================== */}
      <Modal
        visible={activeModal === 'passcode'}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={styles.modalOverlay} onPress={() => setActiveModal(null)}>
            <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Owner Passcode PIN</Text>
                <TouchableOpacity onPress={() => setActiveModal(null)}>
                  <X size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalSubHeader}>
                Verify your current 4-digit PIN to update or disable your gym security passcode.
              </Text>

              {hasExistingPin && (
                <>
                  <Text style={styles.inputLabel}>CURRENT 4-DIGIT PIN</Text>
                  <TextInput
                    style={[
                      styles.textInput,
                      {
                        fontSize: 22,
                        fontWeight: '700',
                        textAlign: 'center',
                        letterSpacing: 8,
                        paddingVertical: 12,
                      },
                    ]}
                    value={currentPasscodeInput}
                    onChangeText={(text) =>
                      setCurrentPasscodeInput(text.replace(/[^0-9]/g, '').slice(0, 4))
                    }
                    placeholder="••••"
                    placeholderTextColor="#94A3B8"
                    keyboardType="number-pad"
                    maxLength={4}
                    secureTextEntry
                  />
                </>
              )}

              <Text style={styles.inputLabel}>NEW 4-DIGIT PASSCODE</Text>
              <TextInput
                style={[
                  styles.textInput,
                  {
                    fontSize: 22,
                    fontWeight: '700',
                    textAlign: 'center',
                    letterSpacing: 8,
                    paddingVertical: 12,
                  },
                ]}
                value={passcodeInput}
                onChangeText={(text) => setPasscodeInput(text.replace(/[^0-9]/g, '').slice(0, 4))}
                placeholder="••••"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                maxLength={4}
                secureTextEntry
              />

              <ScalePressable
                style={styles.saveActionBtn}
                onPress={handleSavePasscode}
                haptic="success"
              >
                <Text style={styles.saveActionText}>Verify &amp; Save New Passcode</Text>
              </ScalePressable>

              {Boolean(settings.isPasscodeEnabled) && (
                <TouchableOpacity
                  style={{ marginTop: 12, paddingVertical: 10, alignItems: 'center' }}
                  onPress={async () => {
                    const isValid = await verifyOwnerPin(currentPasscodeInput);
                    if (!isValid) {
                      playTaptic('warning');
                      showAlert({
                        title: 'Current PIN Required',
                        message: 'Enter your current 4-digit PIN above to disable the passcode lock.',
                        type: 'warning',
                      });
                      return;
                    }
                    playTaptic('selection');
                    await deleteSecureItem('owner_pin_hash');
                    await resetFailedAttempts();
                    setHasExistingPin(false);
                    updateSettings({ isPasscodeEnabled: false });
                    setCurrentPasscodeInput('');
                    setPasscodeInput('');
                    setActiveModal(null);
                    showAlert({
                      title: 'Passcode Disabled',
                      message: 'Owner passcode lock has been removed.',
                      type: 'success',
                    });
                  }}
                >
                  <Text style={{ color: '#DC2626', fontSize: 13.5, fontWeight: '600' }}>
                    Disable Passcode Lock
                  </Text>
                </TouchableOpacity>
              )}
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================
          MODAL 8: RESTORE DATABASE BACKUP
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
                Paste your exported JSON database backup text below. This safely restores your member directory and payment records.
              </Text>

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
                placeholder='{"version": 1, "members": [...], "payments": [...] }'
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

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  topHeader: {
    paddingTop: 12,
    paddingBottom: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0, 0, 0, 0.05)',
    backgroundColor: '#F8F9FA',
  },
  titleText: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: '#000000',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 120,
  },
  container: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },

  /* Top Gym Profile Card */
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 26,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  avatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  profileInfo: {
    flex: 1,
    paddingRight: 8,
  },
  gymName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 3,
    letterSpacing: -0.3,
  },
  gymSubtitle: {
    fontSize: 14,
    fontWeight: '400',
    color: '#64748B',
  },

  /* Section Header */
  sectionHeader: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#64748B',
    marginBottom: 10,
    paddingLeft: 4,
    textTransform: 'uppercase',
  },

  /* Cloud Sync Dashboard Card (Case A: Logged In) */
  syncDashboardCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  connectedBadgeRow: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 12,
    alignSelf: 'flex-start',
  },
  connectedBadgeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#065F46',
  },
  syncDashboardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  syncStatusRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  syncIndicatorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  syncDashboardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111827',
  },
  syncDashboardSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  syncNowBtn: {
    backgroundColor: '#111827',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  syncNowBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  cloudActionsFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    gap: 10,
  },
  cloudRestoreInlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: 'rgba(197, 160, 89, 0.4)',
  },
  cloudRestoreInlineText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#B48A3E',
  },
  signOutGoogleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 11,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  signOutGoogleText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#DC2626',
  },

  /* Offline Mode Card (Case B: Not Logged In) */
  offlineSyncCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  offlineSyncTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 4,
  },
  offlineSyncSub: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 14,
  },
  connectGoogleBtn: {
    backgroundColor: '#111827',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  connectGoogleBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },

  /* Grouped Card */
  groupedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    overflow: 'hidden',
    marginBottom: 26,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.04)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  cellRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  cellContent: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cellTitle: {
    fontSize: 16.5,
    fontWeight: '600',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  cellSub: {
    fontSize: 13,
    fontWeight: '400',
    color: '#64748B',
    marginTop: 2,
  },
  cellRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cellValue: {
    fontSize: 14.5,
    fontWeight: '400',
    color: '#64748B',
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E5EA',
    marginLeft: 68,
  },

  /* Reset Button */
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    backgroundColor: '#FEF2F2',
    borderRadius: 16,
    marginTop: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  resetButtonText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#DC2626',
  },
  versionFootnote: {
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '400',
    color: '#94A3B8',
    marginBottom: 16,
  },

  /* Modals */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 34,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: '#0F172A',
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.6,
    color: '#64748B',
    marginBottom: 6,
    marginTop: 10,
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    color: '#0F172A',
    marginBottom: 6,
  },
  templateHelpText: {
    fontSize: 11.5,
    color: '#94A3B8',
    marginBottom: 12,
  },
  modalSubHeader: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 12,
    lineHeight: 18,
  },
  planEditCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  planEditHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  planEditNumber: {
    fontSize: 11,
    fontWeight: '700',
    color: '#007AFF',
    letterSpacing: 0.8,
  },
  planInlineRow: {
    flexDirection: 'row',
    gap: 10,
  },
  addPlanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginVertical: 8,
  },
  addPlanBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#007AFF',
  },
  saveActionBtn: {
    backgroundColor: '#007AFF',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  saveActionText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  optionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 4,
  },
  optionRowSelected: {
    backgroundColor: '#F0F7FF',
  },
  optionText: {
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '500',
  },
  optionTextSelected: {
    color: '#007AFF',
    fontWeight: '600',
  },
});