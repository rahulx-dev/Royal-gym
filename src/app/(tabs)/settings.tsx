import React, { useState, useEffect, useRef } from 'react';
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
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Gem,
  Wallet,
  CalendarOff,
  Send,
  BellRing,
  AlarmClock,
  Check,
  ChevronRight,
  X,
  Plus,
  Trash2,
  FileSpreadsheet,
  HardDriveDownload,
  UploadCloud,
  ShieldCheck,
  FolderDown,
  Share2,
  AlertTriangle,
} from 'lucide-react-native';
import { useGym } from '../../context/GymContext';
import { GymPlanConfig } from '../../types';
import { ScalePressable } from '../../components/animated/ScalePressable';
import { GlassScreenBackdrop } from '../../components/GlassScreenBackdrop';
import {
  GlassIconBadge,
  RoyalCrestLogo,
  TONE_ICON_COLOR,
} from '../../components/GlassIconBadge';
import { Fonts } from '../../constants/typography';
import { APP_VERSION } from '../../constants/appInfo';
import { playTaptic } from '../../utils/haptics';
import { styles } from '../../styles/tabs/settings.styles';
import { requestNotificationPermission, syncDueNotifications } from '../../services/notificationService';
import { useRoyalAlert } from '../../context/AlertContext';
import { RoyalActionSheet } from '../../components/RoyalActionSheet';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { toLocalISODate, parseMoneyInput, sanitizeMoneyInputText, MAX_MONEY_AMOUNT } from '../../utils/format';
import { resolveEffectivePlanFee } from '../../utils/billing';
import { buildLedgerCsvContent } from '../../utils/stats';
import { formatBytesLabel, MAX_BACKUP_FILE_BYTES, parseBackupJsonSafely } from '../../utils/backup';
import {
  streamCopyFileToSafUri,
  writeLargeUtf8FileChunked,
  StreamingBackupProgress,
} from '../../utils/streamingBackup';

const getErrorMessage = (err: unknown, fallback: string) =>
  err instanceof Error && err.message.trim() ? err.message : fallback;

interface EditablePlanDraft extends GymPlanConfig {
  durationDraft?: string;
  feeDraft?: string;
}

const ModalCloseButton: React.FC<{ onPress: () => void }> = ({ onPress }) => (
  <TouchableOpacity
    onPress={onPress}
    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
    accessibilityRole="button"
    accessibilityLabel="Close modal"
    activeOpacity={0.7}
    style={localStyles.modalCloseBtn}
  >
    <X size={17} color="#475569" strokeWidth={2.2} />
  </TouchableOpacity>
);

const localStyles = StyleSheet.create({
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(241, 245, 249, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  pickedFileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  pickedFileName: {
    fontSize: 14,
    fontFamily: Fonts.semiBold,
    color: '#0F172A',
  },
  pickedFileMeta: {
    fontSize: 12,
    fontFamily: Fonts.medium,
    color: '#0066FF',
    marginTop: 2,
  },
  pickedFileClearBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  modalErrorText: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: Fonts.medium,
    color: '#DC2626',
  },
  inlineConfirmBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  inlineConfirmTitle: {
    fontSize: 14,
    fontFamily: Fonts.semiBold,
    color: '#92400E',
    marginBottom: 4,
  },
  inlineConfirmText: {
    fontSize: 12.5,
    fontFamily: Fonts.regular,
    color: '#78350F',
    lineHeight: 18,
    marginBottom: 12,
  },
  inlineConfirmRow: {
    flexDirection: 'row',
    gap: 10,
  },
  inlineConfirmCancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  inlineConfirmCancelText: {
    fontSize: 13.5,
    fontFamily: Fonts.semiBold,
    color: '#334155',
  },
  inlineConfirmDestructiveBtn: {
    flex: 1.25,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    alignItems: 'center',
  },
  inlineConfirmDestructiveText: {
    fontSize: 13.5,
    fontFamily: Fonts.semiBold,
    color: '#FFFFFF',
  },
});

export default function SettingsScreen() {
  const {
    settings,
    updateSettings,
    members,
    payments,
    exportBackup,
    exportBackupToFile,
    restoreBackup,
    restoreBackupFromFile,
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
  const [pickedBackupFile, setPickedBackupFile] = useState<{
    uri: string;
    name: string;
    sizeBytes: number;
  } | null>(null);
  const pickedBackupUriRef = useRef<string | null>(null);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [isExportingReport, setIsExportingReport] = useState(false);
  const exportReportInFlightRef = useRef(false);
  const deferredCleanupTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [backupProgressText, setBackupProgressText] = useState('');
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [modalError, setModalError] = useState('');
  const [backupExportSheetOpen, setBackupExportSheetOpen] = useState(false);
  const [ledgerExportSheetOpen, setLedgerExportSheetOpen] = useState(false);

  const scheduleDeferredCacheDelete = (uri: string) => {
    if (!uri || Platform.OS === 'web') return;
    const timer = setTimeout(() => {
      deferredCleanupTimersRef.current.delete(timer);
      FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }, 60_000);
    deferredCleanupTimersRef.current.add(timer);
  };

  useEffect(() => {
    pickedBackupUriRef.current = pickedBackupFile?.uri ?? null;
  }, [pickedBackupFile]);

  useEffect(() => {
    const timers = deferredCleanupTimersRef.current;
    return () => {
      if (pickedBackupUriRef.current) {
        FileSystem.deleteAsync(pickedBackupUriRef.current, { idempotent: true }).catch(() => {});
      }
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  // Plans & Admission form state
  const [editablePlans, setEditablePlans] = useState<EditablePlanDraft[]>(settings.plans || []);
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
    setModalError('');
    setActiveModal('profile');
  };

  const handleSaveProfile = async () => {
    if (!gymNameInput.trim()) {
      setModalError('Please provide a valid gym name.');
      playTaptic('warning');
      return;
    }
    setModalError('');
    if (!await updateSettings({
      gymName: gymNameInput.trim(),
      location: locationInput.trim(),
      gymAddress: locationInput.trim(),
    })) return;
    playTaptic('success');
    setActiveModal(null);
    showAlert({
      title: 'Profile Updated',
      message: 'Gym details have been updated.',
      type: 'success',
    });
  };

  const handleOpenPlansModal = () => {
    const cloned: EditablePlanDraft[] = (settings.plans || []).map((p) => ({
      ...p,
      durationDraft: String(p.durationMonths ?? 1),
      feeDraft: String(p.fee ?? 0),
    }));
    setEditablePlans(cloned);
    setModalError('');
    setActiveModal('membership');
  };

  const sanitizePlansList = (plansList: EditablePlanDraft[]): GymPlanConfig[] =>
    plansList.map(({ durationDraft: _d, feeDraft: _f, ...p }) => {
      const duration = Math.max(1, p.durationMonths || 1);
      const nextSubtitle =
        !p.subtitle || /^(?:Valid for \d+ months?|Billed every)/i.test(p.subtitle.trim())
          ? duration === 1
            ? 'Billed every 1 month (30 days)'
            : `Valid for ${duration} months`
          : p.subtitle;
      return {
        ...p,
        name: p.name.trim() || `${duration} ${duration === 1 ? 'Month' : 'Months'} Plan`,
        durationMonths: duration,
        fee: Math.max(0, p.fee || 0),
        subtitle: nextSubtitle,
      };
    });

  const handleSavePlans = async () => {
    if (editablePlans.length === 0) {
      setModalError('You must have at least one membership plan.');
      playTaptic('warning');
      return;
    }
    const normalizedNames = new Set<string>();
    for (const p of editablePlans) {
      const cleanName = (p.name || '').trim();
      if (!cleanName) {
        setModalError('Every plan must have a name.');
        playTaptic('warning');
        return;
      }
      const key = cleanName.toLowerCase();
      if (normalizedNames.has(key)) {
        setModalError(`Duplicate plan name "${cleanName}" is not allowed.`);
        playTaptic('warning');
        return;
      }
      normalizedNames.add(key);
      if (!Number.isFinite(p.durationMonths) || p.durationMonths < 1 || p.durationMonths > 60) {
        setModalError(`"${cleanName}" duration must be between 1 and 60 months.`);
        playTaptic('warning');
        return;
      }
      if (!Number.isFinite(p.fee) || p.fee < 0 || p.fee > MAX_MONEY_AMOUNT) {
        setModalError(`"${cleanName}" fee must be between ₹0 and ₹1,00,00,000.`);
        playTaptic('warning');
        return;
      }
    }
    setModalError('');
    const sanitizedPlans = sanitizePlansList(editablePlans);
    if (!await updateSettings({ plans: sanitizedPlans })) return;
    playTaptic('success');
    setActiveModal(null);
    showAlert({
      title: 'Plans Updated',
      message: `${sanitizedPlans.length} ${sanitizedPlans.length === 1 ? 'plan' : 'plans'} successfully saved.`,
      type: 'success',
    });
  };

  const handleAddPlan = () => {
    setModalError('');
    const nextIdx = editablePlans.length + 1;
    const baseMonthly = resolveEffectivePlanFee(settings.monthlyFee, 500);
    const fee = Math.min(MAX_MONEY_AMOUNT, nextIdx * baseMonthly);
    const durationMonths = nextIdx * 2;
    const newPlan: EditablePlanDraft = {
      id: `plan_custom_${Date.now()}`,
      name: `${durationMonths} Months Plan`,
      durationMonths,
      fee,
      durationDraft: String(durationMonths),
      feeDraft: String(fee),
      badge: 'Custom',
      subtitle: `Valid for ${durationMonths} months`,
    };
    setEditablePlans([...editablePlans, newPlan]);
  };

  const handleRemovePlan = (id: string) => {
    if (editablePlans.length <= 1) {
      setModalError('Keep at least one plan active.');
      playTaptic('warning');
      return;
    }
    setModalError('');
    setEditablePlans(editablePlans.filter((p) => p.id !== id));
    playTaptic('light');
  };

  const handleOpenAdmissionModal = () => {
    setAdmissionFeeInput(settings.admissionFee.toString());
    setModalError('');
    setActiveModal('admission');
  };

  const handleSaveAdmission = async () => {
    const feeNum = parseMoneyInput(admissionFeeInput, { allowZero: true });
    if (feeNum === null) {
      setModalError('Please enter a valid admission fee between ₹0 and ₹1,00,00,000.');
      playTaptic('warning');
      return;
    }
    setModalError('');
    if (!await updateSettings({ admissionFee: feeNum })) return;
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
    setModalError('');
    setActiveModal('whatsApp');
  };

  const handleSaveWhatsApp = async () => {
    if (!whatsAppTemplateInput.trim()) {
      setModalError('Please provide a reminder message template.');
      playTaptic('warning');
      return;
    }
    const requiredTags = ['{name}', '{amount}', '{gym}'];
    const missingTags = requiredTags.filter((tag) => !whatsAppTemplateInput.includes(tag));
    if (missingTags.length > 0) {
      setModalError(`Keep these variables in the message: ${missingTags.join(', ')}`);
      playTaptic('warning');
      return;
    }
    setModalError('');
    if (!await updateSettings({ whatsAppTemplate: whatsAppTemplateInput.trim() })) return;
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
      if (!await updateSettings({ notificationReminders: true })) return;
    } else {
      await syncDueNotifications([], false);
      if (!await updateSettings({ notificationReminders: false })) return;
    }
  };

  const handleToggleAbsentPolicy = async (val: boolean) => {
    playTaptic('light');
    if (!await updateSettings({ absentMonthPolicy: val })) return;
  };

  const formatProgressLabel = (prefix: string, p: StreamingBackupProgress) => {
    const pct =
      p.totalBytes > 0
        ? ` (${Math.min(99, Math.round((p.processedBytes / p.totalBytes) * 100))}%)`
        : '';
    return `${prefix}${pct} • ${p.membersProcessed} members`;
  };

  const executeSaveBackupToDevice = async () => {
    if (isExportingBackup) return;
    setIsExportingBackup(true);
    setBackupProgressText('Preparing backup...');
    const baseFileName = `Royal_Gym_Backup_${toLocalISODate(new Date())}`;
    const cacheFileUri = `${FileSystem.cacheDirectory}${baseFileName}.json`;
    let createdDestUri: string | null = null;
    try {
      let initialDirUri: string | undefined;
      try {
        initialDirUri = FileSystem.StorageAccessFramework.getUriForDirectoryInRoot('Download');
      } catch {
        // Fallback to default picker root on OEMs where 'Download' root isn't resolved
      }

      const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(
        initialDirUri
      );
      if (!permissions.granted) return;

      await exportBackupToFile(cacheFileUri, (p) => {
        setBackupProgressText(formatProgressLabel('Writing', p));
      });

      const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
        permissions.directoryUri,
        baseFileName,
        'application/json'
      );
      createdDestUri = destUri;

      setBackupProgressText('Saving to device folder...');
      await streamCopyFileToSafUri(cacheFileUri, destUri);

      playTaptic('success');
      showAlert({
        title: 'Backup Saved to Device',
        message: `${baseFileName}.json saved to your selected folder.`,
        type: 'success',
      });
    } catch (err: unknown) {
      if (createdDestUri) {
        await FileSystem.StorageAccessFramework.deleteAsync(createdDestUri, {
          idempotent: true,
        }).catch(() => {});
      }
      showAlert({
        title: 'Save Failed',
        message: getErrorMessage(err, 'Could not save backup file to the selected folder.'),
        type: 'error',
      });
    } finally {
      await FileSystem.deleteAsync(cacheFileUri, { idempotent: true }).catch(() => {});
      setIsExportingBackup(false);
      setBackupProgressText('');
    }
  };

  const executeShareBackup = async () => {
    if (isExportingBackup) return;
    setIsExportingBackup(true);
    setBackupProgressText('Preparing backup...');
    try {
      if (Platform.OS === 'web') {
        const backup = await exportBackup();
        const jsonContent = JSON.stringify(backup);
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
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showAlert({
          title: 'Backup Exported',
          message: 'Full gym database backup downloaded as JSON.',
          type: 'success',
        });
      } else {
        const fileName = `Royal_Gym_Backup_${toLocalISODate(new Date())}.json`;
        const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
        let sharedViaSheet = false;
        try {
          await exportBackupToFile(fileUri, (p) => {
            setBackupProgressText(formatProgressLabel('Preparing', p));
          });

          const canShare = await Sharing.isAvailableAsync().catch(() => false);
          if (canShare) {
            sharedViaSheet = true;
            await Sharing.shareAsync(fileUri, {
              mimeType: 'application/json',
              dialogTitle: 'Save Royal Gym Full Backup File',
              UTI: 'public.json',
            });
          } else {
            const info = await FileSystem.getInfoAsync(fileUri);
            if (info.exists && (info.size ?? 0) > 1_000_000) {
              throw new Error('Sharing is unavailable for large backup files on this device.');
            }
            const fallbackStr = await FileSystem.readAsStringAsync(fileUri);
            await Share.share({
              message: fallbackStr,
              title: 'Royal Gym Full Backup',
            });
          }
        } finally {
          if (sharedViaSheet) {
            scheduleDeferredCacheDelete(fileUri);
          } else {
            await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
          }
        }
      }
    } catch (err: unknown) {
      showAlert({
        title: 'Export Failed',
        message: getErrorMessage(err, 'Could not export backup data.'),
        type: 'error',
      });
    } finally {
      setIsExportingBackup(false);
      setBackupProgressText('');
    }
  };

  // Full Database Backup Export (Zero Server)
  const handleExportFullBackup = async () => {
    if (isExportingBackup) return;
    playTaptic('medium');
    if (Platform.OS === 'android') {
      setBackupExportSheetOpen(true);
      return;
    }
    await executeShareBackup();
  };

  const clearPickedBackupFile = async () => {
    const uriToRemove = pickedBackupFile?.uri;
    setPickedBackupFile(null);
    setRestoreConfirmOpen(false);
    setModalError('');
    if (uriToRemove) {
      await FileSystem.deleteAsync(uriToRemove, { idempotent: true }).catch(() => {});
    }
  };

  const closeRestoreModal = () => {
    if (isRestoringBackup) return;
    setActiveModal(null);
    setRestoreConfirmOpen(false);
    setModalError('');
    clearPickedBackupFile();
    setRestoreJsonInput('');
  };

  // Safe Database Restore (Zero Server)
  const handlePerformRestore = async () => {
    if (isRestoringBackup) return;
    setModalError('');

    if (pickedBackupFile) {
      setRestoreConfirmOpen(true);
      return;
    }

    if (!restoreJsonInput.trim()) {
      playTaptic('warning');
      setModalError('Pick a .json backup file or paste your Royal Gym backup JSON.');
      return;
    }

    try {
      parseBackupJsonSafely(restoreJsonInput);
      setRestoreConfirmOpen(true);
    } catch (err: unknown) {
      playTaptic('warning');
      const msg = err instanceof Error ? err.message : 'Invalid Royal Gym backup JSON.';
      setModalError(msg);
    }
  };

  const confirmRestore = async () => {
    if (isRestoringBackup) return;
    setRestoreConfirmOpen(false);
    setModalError('');
    setIsRestoringBackup(true);
    setBackupProgressText('Reading backup...');
    try {
      let restoredMembers = 0;
      let restoredPayments = 0;

      if (pickedBackupFile) {
        const uri = pickedBackupFile.uri;
        try {
          const res = await restoreBackupFromFile(uri, (p) => {
            setBackupProgressText(formatProgressLabel('Restoring', p));
          });
          restoredMembers = res.membersCount;
          restoredPayments = res.paymentsCount;
        } finally {
          setPickedBackupFile(null);
          await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
        }
      } else {
        const parsed = parseBackupJsonSafely(restoreJsonInput);
        await restoreBackup(parsed);
        restoredMembers = parsed.members.length;
        restoredPayments = parsed.payments.length;
      }

      playTaptic('success');
      setActiveModal(null);
      setRestoreJsonInput('');
      showAlert({
        title: 'Restore Complete',
        message: `Successfully restored ${restoredMembers} members and ${restoredPayments} payment records.`,
        type: 'success',
      });
    } catch (err: unknown) {
      playTaptic('warning');
      const msg = err instanceof Error ? err.message : 'Invalid Royal Gym backup JSON.';
      setModalError(msg);
    } finally {
      setIsRestoringBackup(false);
      setBackupProgressText('');
    }
  };

  const handlePickBackupFile = async () => {
    if (isRestoringBackup) return;
    setModalError('');
    setRestoreConfirmOpen(false);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', 'application/octet-stream', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;
      const file = result.assets[0];
      if (!file || !file.uri) return;

      // Clean up any previously picked cached file before storing the new selection
      if (pickedBackupFile?.uri && pickedBackupFile.uri !== file.uri) {
        await FileSystem.deleteAsync(pickedBackupFile.uri, { idempotent: true }).catch(() => {});
      }

      let sizeBytes = typeof file.size === 'number' ? file.size : 0;
      if (sizeBytes <= 0 && file.uri) {
        const info = await FileSystem.getInfoAsync(file.uri).catch(() => null);
        if (info && info.exists && 'size' in info && typeof info.size === 'number') {
          sizeBytes = info.size;
        }
      }

      if (sizeBytes > MAX_BACKUP_FILE_BYTES) {
        await FileSystem.deleteAsync(file.uri, { idempotent: true }).catch(() => {});
        playTaptic('warning');
        setModalError(
          `Selected file (${formatBytesLabel(sizeBytes)}) exceeds the 150 MB safe restore limit.`
        );
        return;
      }

      setPickedBackupFile({
        uri: file.uri,
        name: file.name || 'Royal_Gym_Backup.json',
        sizeBytes,
      });
      setRestoreJsonInput('');
      playTaptic('selection');
    } catch (error) {
      setModalError(
        error instanceof Error ? error.message : 'Could not select the JSON backup file.'
      );
    }
  };

  const buildLedgerCsv = () => buildLedgerCsvContent(payments);

  const executeSaveReportToDevice = async () => {
    if (exportReportInFlightRef.current) return;
    exportReportInFlightRef.current = true;
    setIsExportingReport(true);
    const baseFileName = `Royal_Gym_Ledger_${toLocalISODate(new Date())}`;
    const cacheCsvUri = `${FileSystem.cacheDirectory}${baseFileName}.csv`;
    try {
      let initialDirUri: string | undefined;
      try {
        initialDirUri = FileSystem.StorageAccessFramework.getUriForDirectoryInRoot('Download');
      } catch {
        // Fallback to default picker root
      }

      const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(
        initialDirUri
      );
      if (!permissions.granted) return;

      const csvContent = buildLedgerCsv();
      await writeLargeUtf8FileChunked(cacheCsvUri, csvContent);

      const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
        permissions.directoryUri,
        baseFileName,
        'text/csv'
      );
      try {
        await streamCopyFileToSafUri(cacheCsvUri, destUri);
      } catch (copyErr) {
        await FileSystem.StorageAccessFramework.deleteAsync(destUri, { idempotent: true }).catch(
          () => {}
        );
        throw copyErr;
      }

      playTaptic('success');
      showAlert({
        title: 'Ledger Saved to Device',
        message: `${baseFileName}.csv saved to your selected folder.`,
        type: 'success',
      });
    } catch (err: unknown) {
      showAlert({
        title: 'Save Failed',
        message: getErrorMessage(err, 'Could not save ledger CSV to the selected folder.'),
        type: 'error',
      });
    } finally {
      await FileSystem.deleteAsync(cacheCsvUri, { idempotent: true }).catch(() => {});
      exportReportInFlightRef.current = false;
      setIsExportingReport(false);
    }
  };

  const executeShareReport = async () => {
    if (exportReportInFlightRef.current) return;
    exportReportInFlightRef.current = true;
    setIsExportingReport(true);
    const csvContent = buildLedgerCsv();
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
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showAlert({ title: 'Export Complete', message: 'Ledger report downloaded as CSV.', type: 'success' });
      } else {
        const fileName = `Royal_Gym_Ledger_${toLocalISODate(new Date())}.csv`;
        const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
        let sharedViaSheet = false;
        try {
          await FileSystem.writeAsStringAsync(fileUri, csvContent, {
            encoding: FileSystem.EncodingType.UTF8,
          });

          const canShare = await Sharing.isAvailableAsync().catch(() => false);
          if (canShare) {
            sharedViaSheet = true;
            await Sharing.shareAsync(fileUri, {
              mimeType: 'text/csv',
              dialogTitle: 'Share Royal Gym Ledger CSV',
              UTI: 'public.comma-separated-values-text',
            });
          } else {
            await Share.share({
              message: csvContent,
              title: 'Royal Gym Ledger Export',
            });
          }
        } finally {
          if (sharedViaSheet) {
            scheduleDeferredCacheDelete(fileUri);
          } else {
            await FileSystem.deleteAsync(fileUri, { idempotent: true }).catch(() => {});
          }
        }
      }
    } catch (err: unknown) {
      showAlert({
        title: 'Export Failed',
        message: getErrorMessage(err, 'Could not export ledger report.'),
        type: 'error',
      });
    } finally {
      exportReportInFlightRef.current = false;
      setIsExportingReport(false);
    }
  };

  const handleExportReport = async () => {
    if (exportReportInFlightRef.current) return;
    playTaptic('medium');
    if (Platform.OS === 'android') {
      setLedgerExportSheetOpen(true);
      return;
    }
    await executeShareReport();
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <GlassScreenBackdrop />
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
            <RoyalCrestLogo initials={initials} size={58} />
            <View style={styles.profileInfo}>
              <Text style={styles.gymName} numberOfLines={1}>
                {settings.gymName}
              </Text>
              <Text style={styles.gymSubtitle} numberOfLines={1}>
                {settings.location}
              </Text>
            </View>
            <View style={styles.chevronGlassPill}>
              <ChevronRight size={16} color="#64748B" strokeWidth={2.4} />
            </View>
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
              <GlassIconBadge tone="indigo" style={styles.iconBoxSlot}>
                <Gem size={18} color={TONE_ICON_COLOR.indigo} strokeWidth={1.9} />
              </GlassIconBadge>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle} numberOfLines={1}>Membership Plans</Text>
                  <Text style={styles.cellSub} numberOfLines={1}>
                    {settings.plans?.length || 3} {(settings.plans?.length || 3) === 1 ? 'Plan' : 'Plans'} Active (
                    {(settings.plans && settings.plans.length > 0
                      ? settings.plans.map((p) => `${p.durationMonths}M`)
                      : ['1M', '3M', '12M']
                    ).join(', ')}
                    )
                  </Text>
                </View>
                <View style={styles.chevronGlassPill}>
                  <ChevronRight size={15} color="#64748B" strokeWidth={2.4} />
                </View>
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Admission Fee Setup */}
            <ScalePressable
              style={styles.cellRow}
              onPress={handleOpenAdmissionModal}
              haptic="light"
            >
              <GlassIconBadge tone="emerald" style={styles.iconBoxSlot}>
                <Wallet size={18} color={TONE_ICON_COLOR.emerald} strokeWidth={1.9} />
              </GlassIconBadge>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle} numberOfLines={1}>Admission Fee</Text>
                  <Text style={styles.cellSub} numberOfLines={1}>₹{settings.admissionFee} one-time charge</Text>
                </View>
                <View style={styles.chevronGlassPill}>
                  <ChevronRight size={15} color="#64748B" strokeWidth={2.4} />
                </View>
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
              <GlassIconBadge tone="purple" style={styles.iconBoxSlot}>
                <CalendarOff size={18} color={TONE_ICON_COLOR.purple} strokeWidth={1.9} />
              </GlassIconBadge>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>Absent Month Policy</Text>
                  <Text style={styles.cellSub}>Skip billing for members marked absent</Text>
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
              <GlassIconBadge tone="jade" style={styles.iconBoxSlot}>
                <Send size={17} color={TONE_ICON_COLOR.jade} strokeWidth={1.9} />
              </GlassIconBadge>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>WhatsApp Reminder Template</Text>
                  <Text style={styles.cellSub} numberOfLines={1}>
                    {settings.whatsAppTemplate}
                  </Text>
                </View>
                <View style={styles.chevronGlassPill}>
                  <ChevronRight size={15} color="#64748B" strokeWidth={2.4} />
                </View>
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Due Notifications */}
            <View style={styles.cellRow}>
              <GlassIconBadge tone="coral" style={styles.iconBoxSlot}>
                <BellRing size={18} color={TONE_ICON_COLOR.coral} strokeWidth={1.9} />
              </GlassIconBadge>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>Notification Reminders</Text>
                  <Text style={styles.cellSub}>Daily overdue fee alerts</Text>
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
              <GlassIconBadge tone="crimson" style={styles.iconBoxSlot}>
                <AlarmClock size={18} color={TONE_ICON_COLOR.crimson} strokeWidth={1.9} />
              </GlassIconBadge>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>Daily Summary Alert Time</Text>
                  <Text style={styles.cellSub}>{settings.dailySummaryTime || '08:00 AM'}</Text>
                </View>
                <View style={styles.chevronGlassPill}>
                  <ChevronRight size={15} color="#64748B" strokeWidth={2.4} />
                </View>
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
              <GlassIconBadge tone="emerald" style={{ marginRight: 14 }}>
                <ShieldCheck size={19} color={TONE_ICON_COLOR.emerald} strokeWidth={1.9} />
              </GlassIconBadge>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.offlineTitleRow}>
                  <Text style={{ fontSize: 16, fontFamily: Fonts.bold, color: '#0F172A', letterSpacing: -0.3 }}>
                    Local Storage
                  </Text>
                  <View style={styles.offlineBadgePill}>
                    <Text style={styles.offlineBadgeText}>OFFLINE</Text>
                  </View>
                </View>
                <Text style={{ fontSize: 13, fontFamily: Fonts.regular, color: '#64748B', marginTop: 3 }}>
                  {members.length} {members.length === 1 ? 'member' : 'members'} • {payments.length}{' '}
                  {payments.length === 1 ? 'receipt' : 'receipts'}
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
              <GlassIconBadge tone="slate" style={styles.iconBoxSlot}>
                <HardDriveDownload size={18} color={TONE_ICON_COLOR.slate} strokeWidth={1.9} />
              </GlassIconBadge>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>Export Full Backup (JSON)</Text>
                  <Text style={styles.cellSub} numberOfLines={1}>
                    {isExportingBackup && backupProgressText
                      ? backupProgressText
                      : 'Save to phone or share (streaming)'}
                  </Text>
                </View>
                {isExportingBackup ? (
                  <ActivityIndicator size="small" color="#0066FF" />
                ) : (
                  <View style={styles.chevronGlassPill}>
                    <ChevronRight size={15} color="#64748B" strokeWidth={2.4} />
                  </View>
                )}
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Export Ledger Report (CSV / Excel) */}
            <ScalePressable
              style={[styles.cellRow, isExportingReport && { opacity: 0.6 }]}
              onPress={handleExportReport}
              disabled={isExportingReport}
              haptic="light"
            >
              <GlassIconBadge tone="emerald" style={styles.iconBoxSlot}>
                <FileSpreadsheet size={18} color={TONE_ICON_COLOR.emerald} strokeWidth={1.9} />
              </GlassIconBadge>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>Export Payment Ledger (CSV)</Text>
                  <Text style={styles.cellSub}>
                    {payments.length} {payments.length === 1 ? 'txn' : 'txns'} • Open in Excel or share
                  </Text>
                </View>
                <View style={styles.chevronGlassPill}>
                  <ChevronRight size={15} color="#64748B" strokeWidth={2.4} />
                </View>
              </View>
            </ScalePressable>

            <View style={styles.rowDivider} />

            {/* Restore Database Backup */}
            <ScalePressable
              style={styles.cellRow}
              onPress={() => {
                playTaptic('light');
                setModalError('');
                setRestoreConfirmOpen(false);
                setActiveModal('restore');
              }}
              haptic="light"
            >
              <GlassIconBadge tone="sapphire" style={styles.iconBoxSlot}>
                <UploadCloud size={18} color={TONE_ICON_COLOR.sapphire} strokeWidth={1.9} />
              </GlassIconBadge>
              <View style={styles.cellContent}>
                <View style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
                  <Text style={styles.cellTitle}>Restore from Backup</Text>
                  <Text style={styles.cellSub}>Import backup JSON</Text>
                </View>
                <View style={styles.chevronGlassPill}>
                  <ChevronRight size={15} color="#64748B" strokeWidth={2.4} />
                </View>
              </View>
            </ScalePressable>
          </View>

          {/* App Info Footer */}
          <View style={{ alignItems: 'center', marginTop: 28, marginBottom: 16 }}>
            <Text style={{ fontSize: 12.5, fontFamily: Fonts.bold, color: '#9CA3AF', letterSpacing: 0.6 }}>
              ROYAL GYM • OFFLINE
            </Text>
            <Text style={{ fontSize: 11.5, fontFamily: Fonts.regular, color: '#94A3B8', marginTop: 3 }}>
              Version {APP_VERSION}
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
          <View style={styles.modalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setActiveModal(null)} />
            <View style={styles.modalSheet}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderLeft}>
                  <RoyalCrestLogo initials={initials} size={34} showCrownSeal={false} />
                  <Text style={styles.modalTitle} numberOfLines={1}>Gym Profile</Text>
                </View>
                <ModalCloseButton onPress={() => setActiveModal(null)} />
              </View>

              <Text style={styles.inputLabel}>GYM NAME</Text>
              <TextInput
                style={styles.textInput}
                value={gymNameInput}
                onChangeText={(text) => {
                  setModalError('');
                  setGymNameInput(text);
                }}
                placeholder="Enter gym name"
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.inputLabel}>LOCATION / CITY</Text>
              <TextInput
                style={styles.textInput}
                value={locationInput}
                onChangeText={(text) => {
                  setModalError('');
                  setLocationInput(text);
                }}
                placeholder="Enter gym address or city"
                placeholderTextColor="#94A3B8"
              />

              {modalError ? (
                <View style={localStyles.modalErrorBanner}>
                  <AlertTriangle size={15} color="#DC2626" strokeWidth={2.2} />
                  <Text style={localStyles.modalErrorText}>{modalError}</Text>
                </View>
              ) : null}

              <ScalePressable
                style={styles.saveActionBtn}
                onPress={handleSaveProfile}
                haptic="success"
              >
                <Text style={styles.saveActionText}>Save Changes</Text>
              </ScalePressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <RoyalActionSheet
        visible={backupExportSheetOpen}
        title="Export Full Backup (JSON)"
        subtitle="Save directly to a folder on this device or share the backup file."
        options={[
          {
            id: 'save-device',
            title: 'Save to Device (Downloads / Folder)',
            subtitle: 'Pick a phone folder to save .json backup locally',
            icon: <FolderDown size={20} color="#FFFFFF" strokeWidth={2.2} />,
            iconBgColor: '#0F172A',
            onPress: () => {
              setBackupExportSheetOpen(false);
              setTimeout(() => {
                executeSaveBackupToDevice();
              }, 120);
            },
          },
          {
            id: 'share-backup',
            title: 'Share Backup File',
            subtitle: 'Send via WhatsApp, Google Drive, or Email',
            icon: <Share2 size={20} color="#FFFFFF" strokeWidth={2.2} />,
            iconBgColor: '#007AFF',
            onPress: () => {
              setBackupExportSheetOpen(false);
              setTimeout(() => {
                executeShareBackup();
              }, 120);
            },
          },
        ]}
        onCancel={() => setBackupExportSheetOpen(false)}
      />

      <RoyalActionSheet
        visible={ledgerExportSheetOpen}
        title="Export Payment Ledger (CSV)"
        subtitle="Save directly to a folder on this device or share via Excel/WhatsApp."
        options={[
          {
            id: 'save-csv-device',
            title: 'Save CSV to Device (Downloads / Folder)',
            subtitle: 'Pick a phone folder to save .csv report locally',
            icon: <FolderDown size={20} color="#FFFFFF" strokeWidth={2.2} />,
            iconBgColor: '#10B981',
            onPress: () => {
              setLedgerExportSheetOpen(false);
              setTimeout(() => {
                executeSaveReportToDevice();
              }, 120);
            },
          },
          {
            id: 'share-csv',
            title: 'Share CSV File',
            subtitle: 'Send via WhatsApp, Sheets, Excel, or Drive',
            icon: <Share2 size={20} color="#FFFFFF" strokeWidth={2.2} />,
            iconBgColor: '#007AFF',
            onPress: () => {
              setLedgerExportSheetOpen(false);
              setTimeout(() => {
                executeShareReport();
              }, 120);
            },
          },
        ]}
        onCancel={() => setLedgerExportSheetOpen(false)}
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
          <View style={styles.modalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setActiveModal(null)} />
            <View style={[styles.modalSheet, { maxHeight: '86%' }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderLeft}>
                  <GlassIconBadge tone="indigo" size={34}>
                    <Gem size={16} color={TONE_ICON_COLOR.indigo} strokeWidth={2} />
                  </GlassIconBadge>
                  <Text style={styles.modalTitle} numberOfLines={1}>Membership Plans</Text>
                </View>
                <ModalCloseButton onPress={() => setActiveModal(null)} />
              </View>

              <ScrollView
                style={{ flexShrink: 1 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {editablePlans.map((plan, index) => (
                  <View key={plan.id} style={styles.planEditCard}>
                    <View style={styles.planEditHeader}>
                      <Text style={styles.planEditNumber}>PLAN {index + 1}</Text>
                      {editablePlans.length > 1 && (
                        <TouchableOpacity
                          onPress={() => handleRemovePlan(plan.id)}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 8,
                            backgroundColor: '#FEE2E2',
                          }}
                        >
                          <Trash2 size={14} color="#DC2626" />
                          <Text style={{ fontSize: 11.5, fontFamily: Fonts.semiBold, color: '#DC2626' }}>
                            Remove
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    <Text style={styles.inputLabel}>PLAN NAME</Text>
                    <TextInput
                      style={styles.textInput}
                      value={plan.name}
                      onChangeText={(text) => {
                        setEditablePlans((prev) =>
                          prev.map((item, idx) => (idx === index ? { ...item, name: text } : item))
                        );
                      }}
                      placeholder="Enter plan name"
                      placeholderTextColor="#94A3B8"
                    />

                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.inputLabel}>MONTHS</Text>
                        <TextInput
                          style={styles.textInput}
                          value={plan.durationDraft ?? String(plan.durationMonths)}
                          onChangeText={(text) => {
                            const cleaned = text.replace(/[^0-9]/g, '').slice(0, 3);
                            const nextVal = cleaned === '' ? NaN : parseInt(cleaned, 10);
                            setEditablePlans((prev) =>
                              prev.map((item, idx) =>
                                idx === index
                                  ? { ...item, durationMonths: nextVal, durationDraft: cleaned }
                                  : item
                              )
                            );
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
                          value={plan.feeDraft ?? String(plan.fee)}
                          onChangeText={(text) => {
                            const sanitized = sanitizeMoneyInputText(text);
                            const parsed = sanitized ? parseMoneyInput(sanitized, { allowZero: true }) : NaN;
                            const nextVal = parsed === null ? Number.MAX_SAFE_INTEGER : parsed;
                            setEditablePlans((prev) =>
                              prev.map((item, idx) =>
                                idx === index ? { ...item, fee: nextVal, feeDraft: sanitized } : item
                              )
                            );
                          }}
                          keyboardType="decimal-pad"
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

              {modalError ? (
                <View style={localStyles.modalErrorBanner}>
                  <AlertTriangle size={15} color="#DC2626" strokeWidth={2.2} />
                  <Text style={localStyles.modalErrorText}>{modalError}</Text>
                </View>
              ) : null}

              <ScalePressable
                style={styles.saveActionBtn}
                onPress={handleSavePlans}
                haptic="success"
              >
                <Text style={styles.saveActionText}>
                  Save {editablePlans.length} {editablePlans.length === 1 ? 'Plan' : 'Plans'}
                </Text>
              </ScalePressable>
            </View>
          </View>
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
          <View style={styles.modalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setActiveModal(null)} />
            <View style={styles.modalSheet}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderLeft}>
                  <GlassIconBadge tone="emerald" size={34}>
                    <Wallet size={16} color={TONE_ICON_COLOR.emerald} strokeWidth={2} />
                  </GlassIconBadge>
                  <Text style={styles.modalTitle} numberOfLines={1}>Admission Fee</Text>
                </View>
                <ModalCloseButton onPress={() => setActiveModal(null)} />
              </View>

              <Text style={styles.modalSubHeader}>
                Set a one-time registration charge for new members (enter 0 for free admission).
              </Text>

              <Text style={styles.inputLabel}>ONE-TIME ADMISSION CHARGE (₹)</Text>
              <TextInput
                style={styles.textInput}
                value={admissionFeeInput}
                onChangeText={(text) => setAdmissionFeeInput(sanitizeMoneyInputText(text))}
                keyboardType="decimal-pad"
                placeholder="Enter admission fee in ₹"
                placeholderTextColor="#94A3B8"
              />

              {modalError ? (
                <View style={localStyles.modalErrorBanner}>
                  <AlertTriangle size={15} color="#DC2626" strokeWidth={2.2} />
                  <Text style={localStyles.modalErrorText}>{modalError}</Text>
                </View>
              ) : null}

              <ScalePressable
                style={styles.saveActionBtn}
                onPress={handleSaveAdmission}
                haptic="success"
              >
                <Text style={styles.saveActionText}>Save Fee</Text>
              </ScalePressable>
            </View>
          </View>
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
          <View style={styles.modalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setActiveModal(null)} />
            <View style={[styles.modalSheet, { maxHeight: '88%' }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderLeft}>
                  <GlassIconBadge tone="jade" size={34}>
                    <Send size={16} color={TONE_ICON_COLOR.jade} strokeWidth={2} />
                  </GlassIconBadge>
                  <Text style={styles.modalTitle} numberOfLines={1}>WhatsApp Reminder</Text>
                </View>
                <ModalCloseButton onPress={() => setActiveModal(null)} />
              </View>

              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={styles.inputLabel}>MESSAGE TEMPLATE</Text>
                <TextInput
                  style={[styles.textInput, { height: 110, textAlignVertical: 'top' }]}
                  value={whatsAppTemplateInput}
                  onChangeText={setWhatsAppTemplateInput}
                  placeholder="Enter message template: Hello {name}, your fee of {amount} is due for {gym}"
                  placeholderTextColor="#94A3B8"
                  multiline
                />

                <Text style={styles.templateHelpText}>
                  Tap a variable below to insert it into your reminder message:
                </Text>
                <View style={styles.tagChipRow}>
                  {['{name}', '{amount}', '{gym}'].map((tag) => (
                    <TouchableOpacity
                      key={tag}
                      style={styles.tagChip}
                      onPress={() => {
                        playTaptic('selection');
                        setWhatsAppTemplateInput((prev) =>
                          prev.endsWith(' ') || prev.length === 0 ? `${prev}${tag}` : `${prev} ${tag}`
                        );
                      }}
                    >
                      <Text style={styles.tagChipText}>+ {tag}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              {modalError ? (
                <View style={localStyles.modalErrorBanner}>
                  <AlertTriangle size={15} color="#DC2626" strokeWidth={2.2} />
                  <Text style={localStyles.modalErrorText}>{modalError}</Text>
                </View>
              ) : null}

              <ScalePressable
                style={styles.saveActionBtn}
                onPress={handleSaveWhatsApp}
                haptic="success"
              >
                <Text style={styles.saveActionText}>Save Template</Text>
              </ScalePressable>
            </View>
          </View>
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
          <View style={styles.modalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setActiveModal(null)} />
            <View style={styles.modalSheet}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderLeft}>
                  <GlassIconBadge tone="crimson" size={34}>
                    <AlarmClock size={16} color={TONE_ICON_COLOR.crimson} strokeWidth={2} />
                  </GlassIconBadge>
                  <Text style={styles.modalTitle} numberOfLines={1}>Daily Alert Time</Text>
                </View>
                <ModalCloseButton onPress={() => setActiveModal(null)} />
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
                    onPress={async () => {
                      playTaptic('selection');
                      if (!await updateSettings({ dailySummaryTime: t })) return;
                      setActiveModal(null);
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 16,
                        fontFamily: isSelected ? Fonts.bold : Fonts.medium,
                        color: isSelected ? '#007AFF' : '#111827',
                      }}
                    >
                      {t}
                    </Text>
                    {isSelected && <Check size={18} color="#007AFF" strokeWidth={2.5} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ========================================================
          MODAL 6: RESTORE DATABASE BACKUP
          ======================================================== */}
      <Modal
        visible={activeModal === 'restore'}
        animationType="slide"
        transparent
        onRequestClose={closeRestoreModal}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={closeRestoreModal} />
            <View style={[styles.modalSheet, { maxHeight: '88%' }]}>
              <View style={styles.sheetHandle} />
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderLeft}>
                  <GlassIconBadge tone="sapphire" size={34}>
                    <UploadCloud size={16} color={TONE_ICON_COLOR.sapphire} strokeWidth={2} />
                  </GlassIconBadge>
                  <Text style={styles.modalTitle} numberOfLines={1}>Restore Backup</Text>
                </View>
                <ModalCloseButton onPress={closeRestoreModal} />
              </View>

              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalSubHeader}>
                Pick any exported .json backup file (supports 100 MB+ files via streaming).
              </Text>

              <ScalePressable
                style={[styles.saveActionBtn, { marginBottom: 14, marginTop: 4 }, isRestoringBackup && { opacity: 0.55 }]}
                onPress={handlePickBackupFile}
                disabled={isRestoringBackup}
                haptic="light"
              >
                <Text style={styles.saveActionText}>
                  {pickedBackupFile ? 'Choose Another .json File' : 'Pick Backup File (.json)'}
                </Text>
              </ScalePressable>

              {pickedBackupFile ? (
                <View style={localStyles.pickedFileCard}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={localStyles.pickedFileName} numberOfLines={1}>
                      {pickedBackupFile.name}
                    </Text>
                    <Text style={localStyles.pickedFileMeta}>
                      {pickedBackupFile.sizeBytes > 0
                        ? `${formatBytesLabel(pickedBackupFile.sizeBytes)} • Ready to stream-restore`
                        : 'Selected JSON file • Ready to restore'}
                    </Text>
                  </View>
                  {!isRestoringBackup && (
                    <TouchableOpacity
                      onPress={clearPickedBackupFile}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      style={localStyles.pickedFileClearBtn}
                    >
                      <X size={15} color="#475569" strokeWidth={2.2} />
                    </TouchableOpacity>
                  )}
                </View>
              ) : (
                <>
                  <Text style={styles.inputLabel}>OR PASTE SMALL JSON SNIPPET</Text>
                  <TextInput
                    style={[
                      styles.textInput,
                      {
                        height: 100,
                        textAlignVertical: 'top',
                        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
                        fontSize: 12,
                      },
                    ]}
                    value={restoreJsonInput}
                    onChangeText={(text) => {
                      setModalError('');
                      setRestoreConfirmOpen(false);
                      setRestoreJsonInput(text);
                    }}
                    placeholder='{"app": "RoyalGym", "version": "3.0", "members": [...], "payments": [...] }'
                    placeholderTextColor="#94A3B8"
                    multiline
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </>
              )}
              </ScrollView>

              {modalError ? (
                <View style={localStyles.modalErrorBanner}>
                  <AlertTriangle size={15} color="#DC2626" strokeWidth={2.2} />
                  <Text style={localStyles.modalErrorText}>{modalError}</Text>
                </View>
              ) : null}

              {restoreConfirmOpen ? (
                <View style={localStyles.inlineConfirmBox}>
                  <Text style={localStyles.inlineConfirmTitle}>Replace Current Gym Data?</Text>
                  <Text style={localStyles.inlineConfirmText}>
                    This will replace the members, payments, and settings currently stored on this device.
                  </Text>
                  <View style={localStyles.inlineConfirmRow}>
                    <ScalePressable
                      style={localStyles.inlineConfirmCancelBtn}
                      onPress={() => setRestoreConfirmOpen(false)}
                      haptic="light"
                    >
                      <Text style={localStyles.inlineConfirmCancelText}>Cancel</Text>
                    </ScalePressable>
                    <ScalePressable
                      style={localStyles.inlineConfirmDestructiveBtn}
                      onPress={confirmRestore}
                      haptic="warning"
                    >
                      <Text style={localStyles.inlineConfirmDestructiveText}>Yes, Replace Data</Text>
                    </ScalePressable>
                  </View>
                </View>
              ) : (
                <ScalePressable
                  style={[
                    styles.saveActionBtn,
                    { backgroundColor: '#10B981', borderColor: 'rgba(255,255,255,0.45)', flexDirection: 'row', gap: 8 },
                    isRestoringBackup && { opacity: 0.75 },
                  ]}
                  onPress={handlePerformRestore}
                  disabled={isRestoringBackup}
                  haptic="success"
                >
                  {isRestoringBackup && <ActivityIndicator size="small" color="#FFFFFF" />}
                  <Text style={styles.saveActionText} numberOfLines={1}>
                    {isRestoringBackup
                      ? backupProgressText || 'Restoring...'
                      : 'Restore Records'}
                  </Text>
                </ScalePressable>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

    </SafeAreaView>
  );
}
