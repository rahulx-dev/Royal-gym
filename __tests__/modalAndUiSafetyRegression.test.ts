import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { clampDateSelectionToMax } from '../src/utils/migrations';
import { formatCycleValidityPeriod, computeEffectiveReceiptTotalFee } from '../src/utils/billing';
import { escapeCsvCell, sanitizeAvatarUri } from '../src/utils/format';
import { styles as paymentStyles } from '../src/components/RecordPaymentModal.styles';

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(__dirname, '../src', relPath), 'utf-8');
}

describe('Modal & Date Clamping Regression Guards', () => {
  it('reserves height for the payment member list and lets the picker shrink above the keyboard', () => {
    // FlashList fills remaining height. A maxHeight alone leaves no room for rows.
    const picker = paymentStyles.pickerInlineContainer;
    expect(picker.height).toBeGreaterThan(0);
    expect(picker.flexShrink).toBe(1);
  });

  it('FirstRunSetupModal passes inline prop to RoyalAlertDialog inside its Modal to prevent iOS nested-modal freeze', () => {
    const src = readSrc('components/FirstRunSetupModal.tsx');
    const dialogMatch = src.match(/<RoyalAlertDialog[\s\S]*?\/>/);
    expect(dialogMatch).not.toBeNull();
    expect(dialogMatch![0]).toMatch(/\binline\b/);
  });

  it('AddMemberModal passes inline prop to RoyalAlertDialog inside its Modal to prevent iOS nested-modal freeze', () => {
    const src = readSrc('components/AddMemberModal.tsx');
    const dialogMatch = src.match(/<RoyalAlertDialog[\s\S]*?\/>/);
    expect(dialogMatch).not.toBeNull();
    expect(dialogMatch![0]).toMatch(/\binline\b/);
  });

  it('WhatsAppReminderModal passes inline prop to RoyalAlertDialog inside its Modal to prevent iOS nested-modal freeze', () => {
    const src = readSrc('components/WhatsAppReminderModal.tsx');
    const dialogMatch = src.match(/<RoyalAlertDialog[\s\S]*?\/>/);
    expect(dialogMatch).not.toBeNull();
    expect(dialogMatch![0]).toMatch(/\binline\b/);
  });

  it('RecordPaymentModal passes inline prop to RoyalAlertDialog inside its Modal to prevent iOS nested-modal freeze', () => {
    const src = readSrc('components/RecordPaymentModal.tsx');
    const dialogMatch = src.match(/<RoyalAlertDialog[\s\S]*?\/>/);
    expect(dialogMatch).not.toBeNull();
    expect(dialogMatch![0]).toMatch(/\binline\b/);
  });

  it('clampDateSelectionToMax prevents future year/month/day selection when switching year or month in DatePickerSheet', () => {
    const today = new Date(2026, 5, 15); // 15 Jun 2026
    // Switching from Nov 20, 2025 -> year 2026 must clamp to 15 Jun 2026 (not future 20 Nov 2026)
    expect(clampDateSelectionToMax(2026, 10, 20, today)).toEqual({ year: 2026, month: 5, day: 15 });

    // Switching from May 25, 2026 -> Jun 2026 must clamp day to 15 (not future 25 Jun 2026)
    expect(clampDateSelectionToMax(2026, 5, 25, today)).toEqual({ year: 2026, month: 5, day: 15 });

    // Switching to Feb 2024 (leap year) with day 31 clamps to Feb 29
    expect(clampDateSelectionToMax(2024, 1, 31, today)).toEqual({ year: 2024, month: 1, day: 29 });

    // Switching to Feb 2025 (non-leap year) with day 31 clamps to Feb 28
    expect(clampDateSelectionToMax(2025, 1, 31, today)).toEqual({ year: 2025, month: 1, day: 28 });
  });

  it('AddMemberModal passes inline prop to DatePickerSheet inside its Modal to prevent iOS nested-modal freeze', () => {
    const src = readSrc('components/AddMemberModal.tsx');
    const pickerMatch = src.match(/<DatePickerSheet[\s\S]*?\/>/);
    expect(pickerMatch).not.toBeNull();
    expect(pickerMatch![0]).toMatch(/\binline\b/);
  });

  it('formatCycleValidityPeriod computes the current settled cycle start rather than showing original joining date months later', () => {
    // Member joined 01 Jan 2026, renewed 1-Month Plan in Dec 2026 -> nextDueDate 2027-01-01
    expect(formatCycleValidityPeriod('2027-01-01', 1, '2026-01-01')).toBe('01 Dec 2026 to 01 Jan 2027');

    // Member on 3-Month Plan renewing up to 2026-07-05
    expect(formatCycleValidityPeriod('2026-07-05', 3, '2026-01-05')).toBe('05 Apr 2026 to 05 Jul 2026');

    // Month-end clamping: 31 Jan -> 28 Feb non-leap year (or 29 Feb leap)
    expect(formatCycleValidityPeriod('2026-03-31', 1, '2026-01-31')).toBe('28 Feb 2026 to 31 Mar 2026');
  });

  it('GymContext, member detail, and payments resolve receipt cycles through the shared validity helper', () => {
    expect(readSrc('context/GymContext.tsx')).toContain('formatCycleValidityPeriod(');
    expect(readSrc('app/member/[id].tsx')).toContain('buildReceiptFromHistoryItem(');
    expect(readSrc('app/(tabs)/payments.tsx')).toContain('resolveReceiptValidityPeriod(');
    expect(readSrc('utils/billing.ts')).toContain('formatCycleValidityPeriod(');
  });

  it('computeEffectiveReceiptTotalFee uses netPlanCharge (after discount) when settling un-accrued due-today cycle', () => {
    // Member has planFee 500, discount 100 -> netPlanCharge 400, storedDue 0, due today -> computedDue 400, pays 400
    expect(computeEffectiveReceiptTotalFee(0, 400, 400, 400)).toBe(400);
    // When storedDue is present, uses storedDue
    expect(computeEffectiveReceiptTotalFee(500, 500, 400, 500)).toBe(500);
    // When advance payment (no due), uses amountPaid
    expect(computeEffectiveReceiptTotalFee(0, 0, 400, 1200)).toBe(1200);
  });
});

describe('Security & Mobile Responsive Layout Regression Guards', () => {
  it('escapeCsvCell neutralizes spreadsheet formula injection including tabs, whitespace-prefixed formulas, and quotes', () => {
    expect(escapeCsvCell('=CMD|"/C calc"!A0')).toBe(`"'=CMD|""/C calc""!A0"`);
    expect(escapeCsvCell('+SUM(1,2)')).toBe(`"'+SUM(1,2)"`);
    expect(escapeCsvCell('-1+1')).toBe(`"'-1+1"`);
    expect(escapeCsvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
    expect(escapeCsvCell('\t=1+1')).toBe(`"'\t=1+1"`);
    expect(escapeCsvCell('  =HYPERLINK("https://evil.test")')).toBe(`"'  =HYPERLINK(""https://evil.test"")"`);
    expect(escapeCsvCell('Aarav "Champ" Sharma')).toBe(`"Aarav ""Champ"" Sharma"`);
  });

  it('sanitizeAvatarUri allows raster base64 and device URIs while rejecting SVG/script data URIs', () => {
    expect(sanitizeAvatarUri('data:image/jpeg;base64,/9j/4AAQ')).toBe('data:image/jpeg;base64,/9j/4AAQ');
    expect(sanitizeAvatarUri('data:image/png;base64,iVBORw0K')).toBe('data:image/png;base64,iVBORw0K');
    expect(sanitizeAvatarUri('file:///data/user/0/com.royal.gym/files/avatars/a.jpg')).toBe(
      'file:///data/user/0/com.royal.gym/files/avatars/a.jpg'
    );
    expect(sanitizeAvatarUri('data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIj4=')).toBeUndefined();
    expect(sanitizeAvatarUri('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeAvatarUri('   ')).toBeUndefined();
  });

  it('mobile screens apply responsive shrink and prevent redundant double-padding or clipped controls', () => {
    const indexSrc = readSrc('app/(tabs)/index.tsx');
    const membersSrc = readSrc('app/(tabs)/members.tsx');
    const paymentsSrc = readSrc('app/(tabs)/payments.tsx');
    const paymentsStylesSrc = readSrc('styles/tabs/payments.styles.ts');
    const settingsSrc = readSrc('app/(tabs)/settings.tsx');
    const memberDetailSrc = readSrc('app/member/[id].tsx');
    const segmentedSrc = readSrc('components/animated/SlidingSegmentedControl.tsx');

    expect(indexSrc).toContain('useWindowDimensions');
    expect(indexSrc).toContain('minWidth: 0');
    expect(membersSrc).not.toContain('marginHorizontal: 16, marginBottom: 14');
    expect(paymentsSrc).toContain('useWindowDimensions');
    expect(paymentsStylesSrc).toContain('minWidth: 0');
    expect(settingsSrc).not.toMatch(/styles\.cellContent\}>\s*<View>/);
    expect(settingsSrc).toContain('StorageAccessFramework.requestDirectoryPermissionsAsync');
    expect(settingsSrc).toContain('Save to Device (Downloads / Folder)');
    expect(memberDetailSrc).not.toContain('maxWidth: 180');
    expect(segmentedSrc).toContain('flexShrink: 1');
  });

  it('floating glass tab bar, smooth transitions, and deep-debug lifecycle fixes are wired cleanly', () => {
    const tabsLayoutSrc = readSrc('app/(tabs)/_layout.tsx');
    const rootLayoutSrc = readSrc('app/_layout.tsx');
    const rootIndexSrc = readSrc('app/index.tsx');
    const quickPaySrc = readSrc('components/QuickPaySheet.tsx');
    const celebrationSrc = readSrc('components/SuccessCelebrationModal.tsx');
    const paymentsSrc = readSrc('app/(tabs)/payments.tsx');
    const glassTabBarSrc = readSrc('components/GlassFloatingTabBar.tsx');

    expect(tabsLayoutSrc).toContain('GlassFloatingTabBar');
    expect(tabsLayoutSrc).toContain("animation: 'none'");
    expect(glassTabBarSrc).toContain('BlurView');
    expect(glassTabBarSrc).toContain('activeGlassPill');
    expect(glassTabBarSrc).not.toContain('dimezisBlurViewSdk31Plus');
    expect(glassTabBarSrc).toContain('iconHalo');
    expect(rootLayoutSrc).toContain('PlusJakartaSans_700Bold');
    expect(rootLayoutSrc).not.toContain("animation: 'none'");
    expect(rootIndexSrc).not.toContain('[isHydrated, router, setSessionUnlocked, members]');
    expect(rootIndexSrc).toContain('activateTimerRef');
    expect(quickPaySrc).toContain('scheduleOnRN');
    expect(quickPaySrc).not.toContain('runOnJS');
    expect(celebrationSrc).toContain('scheduleOnRN');
    expect(celebrationSrc).not.toContain('runOnJS');
    expect(paymentsSrc).toContain('useSafeAreaInsets');
  });

  it('enforces explicit Plus Jakarta Sans fonts across all RN UI files and frosted liquid-glass tabs & buttons', () => {
    const glassSrc = readSrc('constants/glass.ts');
    const segmentedSrc = readSrc('components/animated/SlidingSegmentedControl.tsx');
    const membersSrc = readSrc('app/(tabs)/members.tsx');
    const indexSrc = readSrc('app/(tabs)/index.tsx');
    const paymentsStylesSrc = readSrc('styles/tabs/payments.styles.ts');
    const settingsStylesSrc = readSrc('styles/tabs/settings.styles.ts');
    const memberDetailSrc = readSrc('app/member/[id].tsx');

    expect(glassSrc).toContain('GlassSurface');
    expect(glassSrc).toContain('GlassPillButton');
    expect(glassSrc).toContain('GlassPrimaryButton');
    expect(glassSrc).toContain('GlassEmeraldButton');
    expect(glassSrc).toContain('GlassGoldButton');
    expect(glassSrc).toContain('GlassRoseButton');

    expect(segmentedSrc).toContain('BlurView');
    expect(segmentedSrc).not.toContain('dimezisBlurViewSdk31Plus');
    expect(segmentedSrc).toContain('SegmentedTabButton');
    expect(membersSrc).not.toContain('removeClippedSubviews={Platform.OS');

    expect(indexSrc).toContain('GlassPrimaryButton');
    expect(indexSrc).toContain('GlassPillButton');
    expect(membersSrc).toContain('GlassPrimaryButton');
    expect(paymentsStylesSrc).toContain('GlassPrimaryButton');
    expect(paymentsStylesSrc).toContain('GlassEmeraldButton');
    expect(settingsStylesSrc).toContain('GlassPrimaryButton');
    expect(memberDetailSrc).toContain('GlassPrimaryButton');

    const collectUiFiles = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const results: string[] = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...collectUiFiles(full));
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          results.push(full);
        }
      }
      return results;
    };

    const uiDirs = [
      path.resolve(__dirname, '../src/app'),
      path.resolve(__dirname, '../src/components'),
    ];
    const offending: string[] = [];
    for (const dir of uiDirs) {
      for (const filePath of collectUiFiles(dir)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        if (/\bfontWeight\s*:/.test(content)) {
          offending.push(path.relative(path.resolve(__dirname, '..'), filePath));
        }
      }
    }
    expect(offending).toEqual([]);
  });

  it('uses luxury GlassIconBadge + RoyalCrestLogo and removes duplicate Edit buttons on member details', () => {
    const badgeSrc = readSrc('components/GlassIconBadge.tsx');
    const settingsSrc = readSrc('app/(tabs)/settings.tsx');
    const homeSrc = readSrc('app/(tabs)/index.tsx');
    const memberRouteSrc = readSrc('app/member/[id].tsx');
    const memberModalSrc = readSrc('components/MemberDetailModal.tsx');

    expect(badgeSrc).toContain('GlassIconBadge');
    expect(badgeSrc).toContain('RoyalCrestLogo');
    expect(badgeSrc).toContain('Crown');
    expect(settingsSrc).toContain('RoyalCrestLogo');
    expect(settingsSrc).toContain('GlassIconBadge');
    expect(homeSrc).toContain('RoyalCrestLogo');

    const routeEditButtons = memberRouteSrc.match(/onPress=\{handleOpenEdit\}/g) || [];
    const modalEditButtons = memberModalSrc.match(/onPress=\{handleOpenEdit\}/g) || [];
    expect(routeEditButtons).toHaveLength(1);
    expect(modalEditButtons).toHaveLength(1);
  });

  it('removes unprofessional Baki text from receipts, upgrades crystal Settings icons, and adds modal/filter motion', () => {
    const receiptSrc = readSrc('components/ReceiptSlipModal.tsx');
    const pdfSrc = readSrc('services/pdfService.ts');
    const settingsSrc = readSrc('app/(tabs)/settings.tsx');
    const paymentsSrc = readSrc('app/(tabs)/payments.tsx');
    const actionSheetSrc = readSrc('components/RoyalActionSheet.tsx');
    const addMemberSrc = readSrc('components/AddMemberModal.tsx');
    const recordPaymentSrc = readSrc('components/RecordPaymentModal.tsx');

    expect(receiptSrc).not.toMatch(/Baki/i);
    expect(pdfSrc).not.toMatch(/Baki/i);
    expect(receiptSrc).toContain('Balance Due');
    expect(receiptSrc).toContain('RoyalCrestLogo');

    expect(settingsSrc).toContain('TONE_ICON_COLOR');
    expect(paymentsSrc).toContain('SlidingSegmentedControl');
    expect(actionSheetSrc).toContain('ScalePressable');
    expect(actionSheetSrc).toContain('useReducedMotion');
    expect(addMemberSrc).toContain('SlidingSegmentedControl');
    expect(recordPaymentSrc).toContain('SlidingSegmentedControl');
  });

  it('uses refined minimalist Home dashboard without decorative coin/wave/sparkle clutter', () => {
    const homeSrc = readSrc('app/(tabs)/index.tsx');
    expect(homeSrc).toContain('GlassIconBadge');
    expect(homeSrc).toContain('overviewTopRim');
    expect(homeSrc).toContain('glanceStripBar');
    expect(homeSrc).not.toContain('FloatingCoin');
    expect(homeSrc).not.toContain('WaveBackground');
    expect(homeSrc).not.toContain('AmbientParticles');
  });

  it('wires offline WhatsApp redirect, PDF/CSV device export, and AppLaunchSplash cleanly', () => {
    const waSrc = readSrc('utils/whatsapp.ts');
    const waModalSrc = readSrc('components/WhatsAppReminderModal.tsx');
    const paymentsSrc = readSrc('app/(tabs)/payments.tsx');
    const settingsSrc = readSrc('app/(tabs)/settings.tsx');
    const rootLayoutSrc = readSrc('app/_layout.tsx');
    const splashSrc = readSrc('components/animated/AppLaunchSplash.tsx');

    expect(waSrc).toContain('whatsapp://send');
    expect(waModalSrc).toContain('openWhatsAppChat');
    expect(waModalSrc).not.toContain('https://wa.me/');
    expect(paymentsSrc).toContain('saveMonthlyStatementPdfToDevice');
    expect(paymentsSrc).not.toContain('+{stats.collectionGrowthPct}');
    expect(settingsSrc).toContain('executeSaveReportToDevice');
    expect(settingsSrc).not.toContain("title: 'Ledger Exported'");
    expect(rootLayoutSrc).toContain('AppLaunchSplash');
    expect(splashSrc).toContain('scheduleOnRN');
    expect(splashSrc).not.toContain('runOnJS');
  });

  it('wires SwipeableMemberRow, Due Soon 3d filter, and Pull-to-Refresh cleanly', () => {
    const homeSrc = readSrc('app/(tabs)/index.tsx');
    const membersSrc = readSrc('app/(tabs)/members.tsx');
    const paymentsSrc = readSrc('app/(tabs)/payments.tsx');
    const contextSrc = readSrc('context/GymContext.tsx');
    const segSrc = readSrc('components/animated/SlidingSegmentedControl.tsx');
    const swipeSrc = readSrc('components/animated/SwipeableMemberRow.tsx');
    const memberDetailSrc = readSrc('app/member/[id].tsx');
    const splashSrc = readSrc('components/animated/AppLaunchSplash.tsx');

    expect(swipeSrc).toContain('Gesture.Pan()');
    expect(swipeSrc).toContain('failOffsetY([-8, 8])');
    expect(swipeSrc).toContain('activeOffsetX([-30, 30])');
    expect(homeSrc).toContain('SwipeableMemberRow');
    expect(homeSrc).toContain('RefreshControl');
    expect(homeSrc).toContain('due_soon');
    expect(membersSrc).toContain('SwipeableMemberRow');
    expect(membersSrc).toContain('DUE_SOON');
    expect(membersSrc).toContain('isMemberDueSoon');
    expect(membersSrc).toContain('FlashList');
    expect(paymentsSrc).toContain('FlashList');
    expect(paymentsSrc).toContain('RefreshControl');
    expect(paymentsSrc).toContain('resetMonthPill');
    expect(paymentsSrc).toContain('txnSearchBar');
    expect(membersSrc).toContain('isSortSheetOpen');
    expect(membersSrc).toContain('scrollTopPill');
    expect(membersSrc).toContain('MemberListRow');
    expect(membersSrc).toContain('useDeferredValue');
    expect(homeSrc).toContain('viewAllPendingFooter');
    expect(memberDetailSrc).toContain('editPlanOptions');
    expect(splashSrc).toContain('finishOnce');
    expect(contextSrc).toContain('readDatabaseEnvelopeFromSqlite');
    expect(contextSrc).toContain('refreshLedger');
    expect(segSrc).toContain('hasMatchedTab');
  });

  it('wires 100MB+ streaming backup/restore and Swipe-to-Wipe Due with 3s Chrome Undo bar', () => {
    const settingsSrc = readSrc('app/(tabs)/settings.tsx');
    const contextSrc = readSrc('context/GymContext.tsx');
    const memberDetailSrc = readSrc('app/member/[id].tsx');
    const wipeBtnSrc = readSrc('components/animated/SwipeToWipeButton.tsx');
    const snackbarSrc = readSrc('components/animated/ChromeUndoSnackbar.tsx');
    const manifestSrc = fs.readFileSync(
      path.resolve(__dirname, '../android/app/src/main/AndroidManifest.xml'),
      'utf-8'
    );

    expect(manifestSrc).toContain('android:largeHeap="true"');
    expect(contextSrc).toContain('streamExportBackupToLocalFile');
    expect(contextSrc).toContain('streamParseBackupFileUri');
    expect(contextSrc).toContain('wipeMemberDue');
    expect(contextSrc).toContain('wipeMemberAdvance');
    expect(contextSrc).toContain('pruneSettledPendingHistory');
    expect(contextSrc).toContain('restoreMemberSnapshot');
    expect(settingsSrc).toContain('restoreBackupFromFile');
    expect(settingsSrc).toContain('exportBackupToFile');
    expect(settingsSrc).toContain('streamCopyFileToSafUri');
    expect(settingsSrc).toContain('writeLargeUtf8FileChunked');
    expect(settingsSrc).toContain('application/octet-stream');
    expect(settingsSrc).toContain('inlineConfirmDestructiveBtn');
    expect(settingsSrc).toContain('APP_VERSION');
    expect(memberDetailSrc).toContain('SwipeToWipeButton');
    expect(memberDetailSrc).toContain('variant="advance"');
    expect(memberDetailSrc).toContain('ChromeUndoSnackbar');
    expect(memberDetailSrc).toContain('durationMs={3000}');
    expect(wipeBtnSrc).toContain('Gesture.Pan()');
    expect(snackbarSrc).toContain('UNDO');
  });
});
