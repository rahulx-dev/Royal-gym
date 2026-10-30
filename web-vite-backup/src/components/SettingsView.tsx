import React, { useState } from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { formatRupees } from '../utils/format';
import {
  PlanIcon,
  CashIcon,
  CalendarIcon,
  AbsentIcon,
  BellIcon,
  ClockIcon,
  CloudIcon,
  LedgerIcon,
  ResetIcon,
  ChevronRightIcon,
  CheckIcon,
  WhatsAppIcon,
  LogOutIcon,
} from './Icons';

type ModalType =
  | null
  | 'profile'
  | 'plans'
  | 'admission'
  | 'dueDate'
  | 'whatsapp'
  | 'summaryTime';

export const SettingsView: React.FC = () => {
  const {
    settings,
    members,
    updateSettings,
    syncData,
    resetAllData,
    exportFullBackup,
    importFullBackup,
    logout,
  } = useGym();

  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncToast, setSyncToast] = useState(false);
  const [exportNotice, setExportNotice] = useState(false);
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Form states for modals
  const [gymName, setGymName] = useState(settings.gymName);
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [location, setLocation] = useState(settings.location);
  const [phone, setPhone] = useState(settings.phone);

  const [monthlyFee, setMonthlyFee] = useState(settings.monthlyFee);
  const [quarterlyFee, setQuarterlyFee] = useState(settings.quarterlyFee);
  const [admissionFee, setAdmissionFee] = useState(settings.admissionFee);
  const [dueDatePolicy, setDueDatePolicy] = useState(settings.dueDatePolicy);
  const [dailySummaryTime, setDailySummaryTime] = useState(settings.dailySummaryTime);
  const [whatsAppTemplate, setWhatsAppTemplate] = useState(settings.whatsAppTemplate);

  const initials =
    settings.gymName
      .split(' ')
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || 'RG';

  // Toggle Absent Month Policy
  const handleToggleAbsentPolicy = () => {
    playTaptic('light');
    const newVal = !settings.absentMonthPolicy;
    updateSettings({ absentMonthPolicy: newVal });
  };

  // Toggle Overdue Alert Badges
  const handleToggleOverdueAlerts = () => {
    playTaptic('light');
    const newVal = !settings.notificationReminders;
    updateSettings({ notificationReminders: newVal });
  };

  // Cloud Sync Handler
  const handleCloudSync = async () => {
    playTaptic('medium');
    setIsSyncing(true);
    await syncData();
    setIsSyncing(false);
    playTaptic('success');
    setSyncToast(true);
    setTimeout(() => setSyncToast(false), 3000);
  };

  // Export CSV Ledger Report (Excel Compatible)
  const handleExportCSV = () => {
    playTaptic('success');
    const headers = [
      'Member ID',
      'Full Name',
      'Phone',
      'Plan',
      'Plan Fee',
      'Total Paid',
      'Due Amount',
      'Status',
      'Joined Date',
      'Admission Fee',
    ];

    const rows = members.map((m) => [
      `"${m.id}"`,
      `"${m.fullName}"`,
      `"${m.phone}"`,
      `"${m.plan}"`,
      m.planFee,
      m.totalPaid,
      m.dueAmount,
      `"${m.status}"`,
      `"${m.joinedDate}"`,
      m.admissionFee || 800,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `${settings.gymName.toLowerCase().replace(/\s+/g, '_')}_ledger_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    link.remove();

    setExportNotice(true);
    setTimeout(() => setExportNotice(false), 3000);
  };

  // Full JSON Backup Download
  const handleDownloadBackup = () => {
    playTaptic('success');
    exportFullBackup();
    setSyncToast(true);
    setTimeout(() => setSyncToast(false), 3000);
  };

  // Full JSON Backup Restore from File
  const handleFileRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    playTaptic('medium');
    const result = await importFullBackup(file);
    if (result.success) {
      playTaptic('success');
      setRestoreFeedback(result.message);
    } else {
      playTaptic('light');
      alert(result.message);
    }
    setTimeout(() => setRestoreFeedback(null), 4000);
    if (e.target) e.target.value = '';
  };

  // Save Modal Handlers
  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    playTaptic('success');
    updateSettings({ gymName, ownerName, location, phone });
    setActiveModal(null);
  };

  const handleSavePlans = (e: React.FormEvent) => {
    e.preventDefault();
    playTaptic('success');
    updateSettings({
      monthlyFee: Number(monthlyFee),
      quarterlyFee: Number(quarterlyFee),
    });
    setActiveModal(null);
  };

  const handleSaveAdmission = (e: React.FormEvent) => {
    e.preventDefault();
    playTaptic('success');
    updateSettings({ admissionFee: Number(admissionFee) });
    setActiveModal(null);
  };

  const handleSaveDueDate = (choice: string) => {
    playTaptic('success');
    setDueDatePolicy(choice);
    updateSettings({ dueDatePolicy: choice });
    setActiveModal(null);
  };

  const handleSaveSummaryTime = (time: string) => {
    playTaptic('success');
    setDailySummaryTime(time);
    updateSettings({ dailySummaryTime: time });
    setActiveModal(null);
  };

  const handleSaveWhatsAppTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    playTaptic('success');
    updateSettings({ whatsAppTemplate });
    setActiveModal(null);
  };

  const handleResetData = () => {
    if (
      window.confirm(
        'Are you sure you want to restore the initial sample members, transactions, and settings?'
      )
    ) {
      playTaptic('medium');
      resetAllData();
      alert('Data reset to default demo dataset successfully.');
    }
  };

  return (
    <main
      className="w-full min-h-screen px-5 sm:px-7 pt-3 pb-24 flex flex-col font-sans select-none"
      data-purpose="settings-screen"
    >
      {/* Page Header */}
      <header className="pt-2 pb-5 text-center" data-purpose="page-header">
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-slate-900">
          Settings
        </h1>
      </header>

      {/* Profile Card (Full text, no truncation) */}
      <section className="mb-6" data-purpose="user-profile-overview">
        <div
          onClick={() => {
            playTaptic('light');
            setGymName(settings.gymName);
            setOwnerName(settings.ownerName);
            setLocation(settings.location);
            setPhone(settings.phone);
            setActiveModal('profile');
          }}
          className="bg-white rounded-3xl px-4 py-4 flex items-center shadow-xs cursor-pointer active:bg-gray-50 transition-colors tap-bounce border border-black/[0.03]"
        >
          {/* Avatar Circle */}
          <div className="w-[56px] h-[56px] rounded-full bg-[#007AFF] flex items-center justify-center text-white font-bold text-[20px] tracking-wide shrink-0 shadow-xs">
            {initials}
          </div>

          {/* Profile Details (Full lines) */}
          <div className="ml-4 flex-1 min-w-0 pr-2">
            <h2 className="text-[18px] font-bold text-[#1C1C1E] tracking-tight leading-snug">
              {settings.gymName}
            </h2>
            <p className="text-[14px] text-[#6E6E73] mt-0.5 font-normal">
              {settings.location}
            </p>
          </div>

          {/* Right Arrow Chevron */}
          <div className="text-[#8E8E93] shrink-0">
            <ChevronRightIcon size={18} strokeWidth={2.4} />
          </div>
        </div>
      </section>

      {/* GYM PREFERENCES */}
      <section className="mb-6" data-purpose="gym-preferences-group">
        <h3 className="text-[12px] font-bold text-[#6E6E73] uppercase tracking-wider px-2 mb-2">
          GYM PREFERENCES
        </h3>

        <div className="bg-white rounded-[24px] shadow-xs divide-y divide-[#E5E5EA] overflow-hidden border border-black/[0.03]">
          {/* Row: Membership Plans (No Truncation) */}
          <div
            onClick={() => {
              playTaptic('light');
              setMonthlyFee(settings.monthlyFee);
              setQuarterlyFee(settings.quarterlyFee);
              setActiveModal('plans');
            }}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <div className="w-9 h-9 rounded-xl bg-[#FF3B30] flex items-center justify-center shrink-0 text-white shadow-xs">
              <PlanIcon size={18} strokeWidth={2.2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <span className="text-[15px] font-semibold text-[#1C1C1E]">
                Membership Plans
              </span>
              <div className="flex items-center text-right shrink-0 ml-2">
                <span className="text-[14px] text-[#1C1C1E] font-medium">
                  {formatRupees(settings.monthlyFee)}/mo, {formatRupees(settings.quarterlyFee)}/qtr
                </span>
                <ChevronRightIcon size={16} strokeWidth={2.4} className="ml-1 text-[#8E8E93]" />
              </div>
            </div>
          </div>

          {/* Row: Admission Fee (No Truncation) */}
          <div
            onClick={() => {
              playTaptic('light');
              setAdmissionFee(settings.admissionFee);
              setActiveModal('admission');
            }}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <div className="w-9 h-9 rounded-xl bg-[#008744] flex items-center justify-center shrink-0 text-white shadow-xs">
              <CashIcon size={18} strokeWidth={2.2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <span className="text-[15px] font-semibold text-[#1C1C1E]">Admission Fee</span>
              <div className="flex items-center text-right shrink-0">
                <span className="text-[14px] text-[#1C1C1E] font-medium">
                  {formatRupees(settings.admissionFee)} Standard
                </span>
                <ChevronRightIcon size={16} strokeWidth={2.4} className="ml-1 text-[#8E8E93]" />
              </div>
            </div>
          </div>

          {/* Row: Due Date Policy */}
          <div
            onClick={() => {
              playTaptic('light');
              setActiveModal('dueDate');
            }}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <div className="w-9 h-9 rounded-xl bg-[#007AFF] flex items-center justify-center shrink-0 text-white shadow-xs">
              <CalendarIcon size={18} strokeWidth={2.2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <div>
                <div className="text-[15px] font-semibold text-[#1C1C1E] leading-tight">
                  Due Date Policy
                </div>
                <div className="text-[13px] text-[#6E6E73] font-normal leading-tight mt-0.5">
                  {settings.dueDatePolicy}
                </div>
              </div>
              <ChevronRightIcon size={16} strokeWidth={2.4} className="text-[#8E8E93]" />
            </div>
          </div>

          {/* Row: Absent Month Policy (With iOS Toggle Switch) */}
          <div className="flex items-center px-4 py-3.5">
            <div className="w-9 h-9 rounded-xl bg-[#007AFF] flex items-center justify-center shrink-0 text-white shadow-xs">
              <AbsentIcon size={18} strokeWidth={2.2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0 pr-0.5">
              <div>
                <div className="text-[15px] font-semibold text-[#1C1C1E] leading-tight">
                  Absent Month Policy
                </div>
                <div className="text-[13px] text-[#6E6E73] font-normal leading-tight mt-0.5">
                  {settings.absentMonthPolicy
                    ? 'Waive regular fee enabled'
                    : 'Waive fee disabled'}
                </div>
              </div>

              {/* iOS Toggle Switch */}
              <button
                type="button"
                onClick={handleToggleAbsentPolicy}
                aria-label="Toggle Absent Month Policy"
                className={`w-[48px] h-[28px] rounded-full transition-colors relative p-0.5 shrink-0 ${
                  settings.absentMonthPolicy ? 'bg-[#007AFF]' : 'bg-[#E5E5EA]'
                }`}
              >
                <div
                  className={`w-[24px] h-[24px] rounded-full bg-white shadow-md transition-transform ${
                    settings.absentMonthPolicy ? 'translate-x-[20px]' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* NOTIFICATIONS & WHATSAPP */}
      <section className="mb-6" data-purpose="notifications-group">
        <h3 className="text-[12px] font-bold text-[#6E6E73] uppercase tracking-wider px-2 mb-2">
          NOTIFICATIONS &amp; WHATSAPP
        </h3>

        <div className="bg-white rounded-[24px] shadow-xs divide-y divide-[#E5E5EA] overflow-hidden border border-black/[0.03]">
          {/* Row: WhatsApp Reminder Template */}
          <div
            onClick={() => {
              playTaptic('light');
              setWhatsAppTemplate(settings.whatsAppTemplate);
              setActiveModal('whatsapp');
            }}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <div className="w-9 h-9 rounded-xl bg-[#008744] flex items-center justify-center shrink-0 text-white shadow-xs">
              <WhatsAppIcon size={18} color="#FFFFFF" />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <div>
                <div className="text-[15px] font-semibold text-[#1C1C1E] leading-tight">
                  WhatsApp Reminder
                </div>
                <div className="text-[13px] text-[#1F7A38] font-normal leading-tight mt-0.5">
                  Auto-draft template
                </div>
              </div>
              <ChevronRightIcon size={16} strokeWidth={2.4} className="text-[#8E8E93]" />
            </div>
          </div>

          {/* Row: Overdue Alert Badges (With Switch) */}
          <div className="flex items-center px-4 py-3.5">
            <div className="w-9 h-9 rounded-xl bg-[#FF3B30] flex items-center justify-center shrink-0 text-white shadow-xs">
              <BellIcon size={18} strokeWidth={2.2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0 pr-0.5">
              <span className="text-[15px] font-semibold text-[#1C1C1E]">
                Overdue Alert Badges
              </span>

              {/* iOS Toggle Switch */}
              <button
                type="button"
                onClick={handleToggleOverdueAlerts}
                aria-label="Toggle Overdue Alert Badges"
                className={`w-[48px] h-[28px] rounded-full transition-colors relative p-0.5 shrink-0 ${
                  settings.notificationReminders ? 'bg-[#007AFF]' : 'bg-[#E5E5EA]'
                }`}
              >
                <div
                  className={`w-[24px] h-[24px] rounded-full bg-white shadow-md transition-transform ${
                    settings.notificationReminders ? 'translate-x-[20px]' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Row: Daily Summary Time */}
          <div
            onClick={() => {
              playTaptic('light');
              setActiveModal('summaryTime');
            }}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <div className="w-9 h-9 rounded-xl bg-[#007AFF] flex items-center justify-center shrink-0 text-white shadow-xs">
              <ClockIcon size={18} strokeWidth={2.2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <div>
                <div className="text-[15px] font-semibold text-[#1C1C1E] leading-tight">
                  Daily Summary Time
                </div>
                <div className="text-[13px] text-[#6E6E73] font-normal leading-tight mt-0.5">
                  {settings.dailySummaryTime}
                </div>
              </div>
              <ChevronRightIcon size={16} strokeWidth={2.4} className="text-[#8E8E93]" />
            </div>
          </div>
        </div>
      </section>

      {/* BACKUP & DATA */}
      <section className="mb-4" data-purpose="backup-data-group">
        <h3 className="text-[12px] font-bold text-[#6E6E73] uppercase tracking-wider px-2 mb-2">
          BACKUP &amp; DATA
        </h3>

        <div className="bg-white rounded-[24px] shadow-xs divide-y divide-[#E5E5EA] overflow-hidden border border-black/[0.03]">
          {/* Row: Cloud Sync & Backup */}
          <div
            onClick={handleCloudSync}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <div className="w-9 h-9 rounded-xl bg-[#007AFF] flex items-center justify-center shrink-0 text-white shadow-xs">
              <CloudIcon size={18} strokeWidth={2.2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <div>
                <div className="text-[15px] font-semibold text-[#1C1C1E] leading-tight">
                  Cloud Sync &amp; Backup
                </div>
                <div className="text-[13px] text-[#1F7A38] font-normal leading-tight mt-0.5">
                  {isSyncing ? 'Syncing data now...' : settings.lastSynced}
                </div>
              </div>

              {/* Green checkmark circle or Spinner */}
              <div className="w-[22px] h-[22px] rounded-full bg-[#008744] flex items-center justify-center text-white shrink-0 shadow-xs mr-0.5">
                {isSyncing ? (
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <CheckIcon size={13} strokeWidth={3} />
                )}
              </div>
            </div>
          </div>

          {/* Row: Download Full JSON Backup */}
          <div
            onClick={handleDownloadBackup}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center shrink-0 text-white shadow-xs">
              <CloudIcon size={18} strokeWidth={2.2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <div>
                <div className="text-[15px] font-semibold text-[#1C1C1E] leading-tight">
                  Download Full JSON Backup
                </div>
                <div className="text-[13px] text-[#6E6E73] font-normal leading-tight mt-0.5">
                  Save all members &amp; payment receipts to file
                </div>
              </div>
              <ChevronRightIcon size={16} strokeWidth={2.4} className="text-[#8E8E93]" />
            </div>
          </div>

          {/* Row: Restore Backup from File */}
          <div
            onClick={() => {
              playTaptic('light');
              fileInputRef.current?.click();
            }}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileRestore}
              accept=".json"
              className="hidden"
            />
            <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0 text-white shadow-xs">
              <CheckIcon size={18} strokeWidth={2.4} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <div>
                <div className="text-[15px] font-semibold text-[#1C1C1E] leading-tight">
                  Restore Data from File
                </div>
                <div className="text-[13px] text-[#1F7A38] font-normal leading-tight mt-0.5">
                  {restoreFeedback || 'Import JSON backup to this device'}
                </div>
              </div>
              <ChevronRightIcon size={16} strokeWidth={2.4} className="text-[#8E8E93]" />
            </div>
          </div>

          {/* Row: Export Ledger Report (CSV / Excel) */}
          <div
            onClick={handleExportCSV}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <div className="w-9 h-9 rounded-xl bg-[#007AFF] flex items-center justify-center shrink-0 text-white shadow-xs">
              <LedgerIcon size={18} strokeWidth={2.2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <div>
                <div className="text-[15px] font-semibold text-[#1C1C1E] leading-tight">
                  Export Ledger Report
                </div>
                <div className="text-[13px] text-[#6E6E73] font-normal leading-tight mt-0.5">
                  {exportNotice ? 'Excel CSV downloaded' : 'Excel / PDF'}
                </div>
              </div>
              <ChevronRightIcon size={16} strokeWidth={2.4} className="text-[#8E8E93]" />
            </div>
          </div>

          {/* Reset Demo Records */}
          <div
            onClick={handleResetData}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-[#B3261E] flex items-center justify-center shrink-0 border border-rose-100">
              <ResetIcon size={18} strokeWidth={2.2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <span className="text-[15px] font-semibold text-[#B3261E]">
                Reset Demo Records
              </span>
              <span className="text-xs text-[#6E6E73] font-medium">Reset</span>
            </div>
          </div>

          {/* Lock App / Sign Out */}
          <div
            onClick={() => {
              playTaptic('light');
              logout();
            }}
            className="flex items-center px-4 py-3.5 cursor-pointer active:bg-gray-50 transition-colors tap-bounce"
          >
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 border border-slate-200">
              <LogOutIcon size={18} strokeWidth={2} />
            </div>
            <div className="ml-3.5 flex-1 flex items-center justify-between min-w-0">
              <span className="text-[15px] font-semibold text-slate-800">
                Lock App / Sign Out
              </span>
              <span className="text-xs text-slate-400 font-medium">Lock</span>
            </div>
          </div>
        </div>
      </section>

      {/* Sync Toast Feedback */}
      {syncToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[#1C1C1E] text-white text-xs font-semibold px-4 py-2.5 rounded-full shadow-2xl flex items-center space-x-2 animate-in fade-in zoom-in duration-150 border border-white/10">
          <span className="w-2 h-2 rounded-full bg-[#34C759]" />
          <span>Gym data backed up and synced</span>
        </div>
      )}

      {/* MODAL 1: Edit Profile Sheet */}
      {activeModal === 'profile' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl ios-sheet-enter">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E5EA]">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-sm font-semibold text-[#6E6E73] min-h-[44px] flex items-center"
              >
                Cancel
              </button>
              <h3 className="text-base font-bold text-[#1C1C1E]">Gym Profile</h3>
              <button
                type="button"
                onClick={handleSaveProfile}
                className="text-sm font-bold text-[#007AFF] min-h-[44px] flex items-center"
              >
                Save
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3.5 pt-4">
              <div>
                <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                  Gym / Club Name
                </label>
                <input
                  type="text"
                  required
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-sm font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                  Center Location / Branch
                </label>
                <input
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-sm font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                  Owner / Desk In-Charge Name
                </label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-sm font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                  Desk Contact Phone
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-sm font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-xl bg-[#007AFF] text-white font-bold text-[15px] shadow-xs active:scale-[0.98] transition-transform tap-bounce mt-2"
              >
                Save Profile Changes
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Membership Plans Sheet */}
      {activeModal === 'plans' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl ios-sheet-enter">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E5EA]">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-sm font-semibold text-[#6E6E73] min-h-[44px] flex items-center"
              >
                Cancel
              </button>
              <h3 className="text-base font-bold text-[#1C1C1E]">Membership Rates</h3>
              <button
                type="button"
                onClick={handleSavePlans}
                className="text-sm font-bold text-[#007AFF] min-h-[44px] flex items-center"
              >
                Save
              </button>
            </div>

            <form onSubmit={handleSavePlans} className="space-y-4 pt-4">
              <div>
                <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                  Monthly Plan Fee (₹ / mo)
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={monthlyFee}
                  onChange={(e) => setMonthlyFee(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-base font-bold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                  Quarterly Plan Fee (₹ / 3 mo)
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={quarterlyFee}
                  onChange={(e) => setQuarterlyFee(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-base font-bold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-xl bg-[#007AFF] text-white font-bold text-[15px] shadow-xs active:scale-[0.98] transition-transform tap-bounce mt-2"
              >
                Update Membership Rates
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Admission Fee Sheet */}
      {activeModal === 'admission' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl ios-sheet-enter">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E5EA]">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-sm font-semibold text-[#6E6E73] min-h-[44px] flex items-center"
              >
                Cancel
              </button>
              <h3 className="text-base font-bold text-[#1C1C1E]">Admission Fee</h3>
              <button
                type="button"
                onClick={handleSaveAdmission}
                className="text-sm font-bold text-[#007AFF] min-h-[44px] flex items-center"
              >
                Save
              </button>
            </div>

            <form onSubmit={handleSaveAdmission} className="space-y-4 pt-4">
              <div>
                <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                  Standard Admission / Joining Fee (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={admissionFee}
                  onChange={(e) => setAdmissionFee(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-base font-bold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-xl bg-[#007AFF] text-white font-bold text-[15px] shadow-xs active:scale-[0.98] transition-transform tap-bounce mt-2"
              >
                Save Admission Fee
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Due Date Policy Sheet */}
      {activeModal === 'dueDate' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl ios-sheet-enter">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E5EA]">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-sm font-semibold text-[#6E6E73] min-h-[44px] flex items-center"
              >
                Cancel
              </button>
              <h3 className="text-base font-bold text-[#1C1C1E]">Due Date Policy</h3>
              <div className="w-10" />
            </div>

            <div className="space-y-2 pt-4">
              {[
                '1st of month',
                '5th of month',
                '10th of month',
                '15th of month',
                'Member joining date',
              ].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => handleSaveDueDate(opt)}
                  className={`w-full py-3.5 px-4 rounded-xl text-left text-sm font-semibold flex items-center justify-between transition-colors min-h-[44px] ${
                    settings.dueDatePolicy === opt
                      ? 'bg-blue-50 text-[#007AFF] font-bold border border-blue-200'
                      : 'bg-[#F2F2F7] text-[#1C1C1E] hover:bg-gray-200'
                  }`}
                >
                  <span>{opt}</span>
                  {settings.dueDatePolicy === opt && (
                    <CheckIcon size={16} strokeWidth={2.8} />
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: WhatsApp Template Sheet */}
      {activeModal === 'whatsapp' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl ios-sheet-enter">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E5EA]">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-sm font-semibold text-[#6E6E73] min-h-[44px] flex items-center"
              >
                Cancel
              </button>
              <h3 className="text-base font-bold text-[#1C1C1E]">WhatsApp Reminder</h3>
              <button
                type="button"
                onClick={handleSaveWhatsAppTemplate}
                className="text-sm font-bold text-[#007AFF] min-h-[44px] flex items-center"
              >
                Save
              </button>
            </div>

            <form onSubmit={handleSaveWhatsAppTemplate} className="space-y-3 pt-4">
              <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block">
                Reminder Message Template
              </label>
              <p className="text-[11px] text-[#6E6E73]">
                Placeholders: <span className="text-[#007AFF] font-mono">{'\{name\}'}</span>,{' '}
                <span className="text-[#007AFF] font-mono">{'\{gym\}'}</span>,{' '}
                <span className="text-[#007AFF] font-mono">{'\{due\}'}</span>
              </p>
              <textarea
                rows={5}
                required
                value={whatsAppTemplate}
                onChange={(e) => setWhatsAppTemplate(e.target.value)}
                className="w-full p-3 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-xs font-medium text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              />

              <div className="p-3 bg-[#EAF5ED] rounded-xl border border-[#CEEAD6]">
                <span className="text-[10px] font-bold uppercase text-[#1F7A38] block mb-1">
                  Preview:
                </span>
                <p className="text-xs text-[#1C1C1E] whitespace-pre-line">
                  {whatsAppTemplate
                    .replace(/{name}/g, 'Vikram Verma')
                    .replace(/{gym}/g, settings.gymName)
                    .replace(/{due}/g, '₹200')}
                </p>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-xl bg-[#007AFF] text-white font-bold text-[15px] shadow-xs active:scale-[0.98] transition-transform tap-bounce"
              >
                Save Template
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 6: Daily Summary Time Sheet */}
      {activeModal === 'summaryTime' && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl ios-sheet-enter">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E5EA]">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="text-sm font-semibold text-[#6E6E73] min-h-[44px] flex items-center"
              >
                Cancel
              </button>
              <h3 className="text-base font-bold text-[#1C1C1E]">Daily Summary Time</h3>
              <div className="w-10" />
            </div>

            <div className="space-y-2 pt-4">
              {['07:00 AM', '08:00 AM', '09:00 AM', '07:00 PM', '08:00 PM', '09:00 PM'].map(
                (time) => (
                  <button
                    key={time}
                    type="button"
                    onClick={() => handleSaveSummaryTime(time)}
                    className={`w-full py-3.5 px-4 rounded-xl text-left text-sm font-semibold flex items-center justify-between transition-colors min-h-[44px] ${
                      settings.dailySummaryTime === time
                        ? 'bg-blue-50 text-[#007AFF] font-bold border border-blue-200'
                        : 'bg-[#F2F2F7] text-[#1C1C1E] hover:bg-gray-200'
                    }`}
                  >
                    <span>{time}</span>
                    {settings.dailySummaryTime === time && (
                      <CheckIcon size={16} strokeWidth={2.8} />
                    )}
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
