import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { Member, GymSettings, FinancialStats, PaymentReceipt, PaymentTransaction } from '../types';
import { formatRupees, formatDate, formatTime, getGymInitials, getStandardIndian10Digit } from '../utils/format';

const scheduleTempFileCleanup = (uri?: string | null) => {
  if (!uri || Platform.OS === 'web') return;
  const timer = setTimeout(() => {
    FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }, 60_000);
  const timerObj = timer as unknown as { unref?: () => void };
  if (typeof timerObj?.unref === 'function') {
    timerObj.unref();
  }
};

const formatDisplayPhone = (phone?: string): string => {
  const trimmed = (phone || '').trim();
  if (!trimmed) return '—';
  const std = getStandardIndian10Digit(trimmed);
  if (/^\d{10}$/.test(std)) return `+91 ${std}`;
  return trimmed.startsWith('+') ? trimmed : `+91 ${trimmed}`;
};

const escapeHtml = (str: string | number | undefined): string => {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

/**
 * Universal safe PDF delivery:
 * - On Mobile (Android/iOS): Generates an authentic .pdf file in storage and opens the
 *   OS share / save-to-downloads dialog via expo-sharing.
 * - On Web: Uses an isolated invisible iframe to trigger the native browser print/save-as-PDF dialog
 *   specifically for the document, completely preventing any screenshot of the app/screen.
 */
async function deliverPdf(html: string, title: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('title', title);
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
        iframe.contentWindow?.focus();
        setTimeout(() => {
          iframe.contentWindow?.print();
          setTimeout(() => {
            if (iframe.parentNode) {
              iframe.parentNode.removeChild(iframe);
            }
          }, 2000);
        }, 400);
      }
    }
    return;
  }

  const { uri } = await Print.printToFileAsync({
    html,
    base64: false,
  });

  let sharedViaSheet = false;
  try {
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      sharedViaSheet = true;
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: title,
        UTI: 'com.adobe.pdf',
      });
    } else {
      await Print.printAsync({ html });
    }
  } finally {
    if (sharedViaSheet) {
      scheduleTempFileCleanup(uri);
    } else {
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

async function savePdfHtmlToDevice(
  html: string,
  baseFileName: string,
  webTitle: string
): Promise<boolean> {
  if (Platform.OS === 'web') {
    await deliverPdf(html, webTitle);
    return true;
  }

  const { uri } = await Print.printToFileAsync({
    html,
    base64: false,
  });

  let sharedViaSheet = false;
  try {
    if (Platform.OS === 'android') {
      let initialDirUri: string | undefined;
      try {
        initialDirUri = FileSystem.StorageAccessFramework.getUriForDirectoryInRoot('Download');
      } catch {
        // Fallback to default folder picker root
      }

      const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync(
        initialDirUri
      );
      if (!permissions.granted) return false;

      const base64Pdf = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
        permissions.directoryUri,
        baseFileName,
        'application/pdf'
      );
      try {
        await FileSystem.StorageAccessFramework.writeAsStringAsync(destUri, base64Pdf, {
          encoding: FileSystem.EncodingType.Base64,
        });
      } catch (writeErr) {
        await FileSystem.StorageAccessFramework.deleteAsync(destUri, { idempotent: true }).catch(
          () => {}
        );
        throw writeErr;
      }
      return true;
    }

    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      sharedViaSheet = true;
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: webTitle,
        UTI: 'com.adobe.pdf',
      });
      return true;
    }
    await Print.printAsync({ html });
    return true;
  } finally {
    if (sharedViaSheet) {
      scheduleTempFileCleanup(uri);
    } else {
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  }
}

export interface DueMemberPdfRecord {
  id: string;
  name: string;
  phone: string;
  planName: string;
  dueAmount: number;
  dueDateStr: string;
  dueStatusText: string;
  paidThisMonth?: number;
}

export interface MonthlyStatementPdfParams {
  settings: GymSettings;
  monthString: string;
  transactions: PaymentTransaction[];
  dueMembers?: DueMemberPdfRecord[];
  totalCollected: number;
  totalPendingDues?: number;
  upiTotal: number;
  upiCount: number;
  cashTotal: number;
  cashCount: number;
  settlementRatio: string | number;
  outstandingTotal?: number;
}

/**
 * Generates and downloads/shares a complete, branded monthly payment statement PDF
 * containing summary KPI cards, itemized transaction ledger, and authority sign-off.
 */
function buildMonthlyStatementHtml(params: MonthlyStatementPdfParams): string {
  const {
    settings,
    monthString,
    transactions,
    dueMembers = [],
    totalCollected,
    totalPendingDues,
    upiTotal,
    upiCount,
    cashTotal,
    cashCount,
    settlementRatio,
  } = params;

  const now = new Date();
  const timestampStr = `${formatDate(now)} ${now.getFullYear()} • ${formatTime(now)}`;
  const gymAddress = settings.gymAddress || settings.location || 'Your Gym Address';

  let totalBalanceDue = 0;

  const calculatedPendingDues =
    totalPendingDues !== undefined
      ? totalPendingDues
      : dueMembers.reduce((acc, m) => acc + m.dueAmount, 0);

  const rowsHtml = transactions
    .map((t, idx) => {
      const balance = t.remainingBalance ?? 0;
      totalBalanceDue += balance;

      const isUpi = t.mode === 'UPI';
      const modeBg = isUpi ? '#EFF6FF' : '#F0FDF4';
      const modeColor = isUpi ? '#1D4ED8' : '#15803D';
      const modeBorder = isUpi ? '#BFDBFE' : '#BBF7D0';

      const balanceHtml =
        balance > 0
          ? `<span style="color: #DC2626; font-weight: 700;">${escapeHtml(formatRupees(balance))}</span>`
          : `<span style="color: #15803D; font-weight: 600;">₹0</span>`;

      return `
        <tr>
          <td style="text-align: center; color: #6B7280; font-weight: 600;">${idx + 1}</td>
          <td style="font-family: monospace; font-weight: 700; color: #111827;">${escapeHtml(t.receiptNumber || '—')}</td>
          <td style="color: #4B5563; font-size: 11px;">${escapeHtml(t.dateStr)}${t.time ? ` <span style="color: #9CA3AF;">•</span> ${escapeHtml(t.time)}` : ''}</td>
          <td style="font-weight: 700; color: #111827;">${escapeHtml(t.memberName)}</td>
          <td style="color: #4B5563; font-family: monospace;">${escapeHtml(formatDisplayPhone(t.memberPhone))}</td>
          <td style="color: #374151;">${escapeHtml(t.planName || t.periodLabel || 'Plan Fee')}</td>
          <td style="text-align: center;">
            <span style="display: inline-block; padding: 3px 8px; border-radius: 6px; font-size: 10px; font-weight: 800; background: ${modeBg}; color: ${modeColor}; border: 1px solid ${modeBorder};">
              ${escapeHtml(t.subMode && t.subMode !== t.mode ? `${t.mode} (${t.subMode})` : t.mode)}
            </span>
          </td>
          <td style="text-align: right; font-weight: 800; color: #111827;">
            ${escapeHtml(formatRupees(t.amount))}
          </td>
          <td style="text-align: right;">
            ${balanceHtml}
          </td>
        </tr>
      `;
    })
    .join('');

  const emptyRowHtml = `
    <tr>
      <td colspan="9" style="text-align: center; padding: 24px 16px; color: #6B7280; font-size: 12px;">
        No payment transactions recorded for ${escapeHtml(monthString)}.
      </td>
    </tr>
  `;

  const dueRowsHtml = dueMembers
    .map((m, idx) => {
      const isPartial = (m.paidThisMonth ?? 0) > 0;
      const statusBadge = isPartial
        ? `<span style="display: inline-block; padding: 2px 7px; border-radius: 5px; font-size: 10px; font-weight: 700; background: #FFFBEB; color: #B45309; border: 1px solid #FDE68A;">PARTIAL (${escapeHtml(formatRupees(m.paidThisMonth || 0))} Paid)</span>`
        : `<span style="display: inline-block; padding: 2px 7px; border-radius: 5px; font-size: 10px; font-weight: 800; background: #FEF2F2; color: #DC2626; border: 1px solid #FECACA;">UNPAID</span>`;

      return `
        <tr>
          <td style="text-align: center; color: #6B7280; font-weight: 600;">${idx + 1}</td>
          <td style="font-family: monospace; font-weight: 700; color: #111827;">${escapeHtml(m.id || '—')}</td>
          <td style="font-weight: 700; color: #111827;">${escapeHtml(m.name)}</td>
          <td style="color: #4B5563; font-family: monospace;">${escapeHtml(formatDisplayPhone(m.phone))}</td>
          <td style="color: #374151;">${escapeHtml(m.planName || 'Standard Plan')}</td>
          <td style="color: #4B5563; font-size: 11px;">${escapeHtml(m.dueDateStr || '—')}</td>
          <td style="text-align: center;">${statusBadge}</td>
          <td style="text-align: right; font-weight: 800; color: #DC2626;">
            ${escapeHtml(formatRupees(m.dueAmount))}
          </td>
        </tr>
      `;
    })
    .join('');

  const emptyDueRowHtml = `
    <tr>
      <td colspan="8" style="text-align: center; padding: 18px 12px; color: #15803D; background: #F0FDF4; font-weight: 700; font-size: 11.5px;">
        ✓ All member fees are 100% cleared! Zero outstanding dues for this period.
      </td>
    </tr>
  `;

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>${escapeHtml(settings.gymName || 'Royal Gym')} — Statement ${escapeHtml(monthString)}</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 14mm 12mm;
        }
        * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        }
        body {
          color: #111827;
          background: #FFFFFF;
          font-size: 12px;
          line-height: 1.4;
        }
        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding-bottom: 16px;
          border-bottom: 2px solid #C5A059;
          margin-bottom: 18px;
        }
        .brand-row {
          display: flex;
          align-items: center;
          gap: 14px;
        }
        .logo-circle {
          width: 46px;
          height: 46px;
          border-radius: 12px;
          background: #111827;
          border: 1.5px solid #C5A059;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #C5A059;
          font-size: 20px;
          font-weight: 800;
        }
        .gym-title {
          font-size: 22px;
          font-weight: 800;
          letter-spacing: 0.5px;
          color: #111827;
          text-transform: uppercase;
        }
        .gym-sub {
          font-size: 11.5px;
          color: #4B5563;
          margin-top: 3px;
        }
        .meta-right {
          text-align: right;
        }
        .report-badge {
          display: inline-block;
          background: #FFFBEB;
          border: 1px solid #C5A059;
          color: #92400E;
          padding: 3px 9px;
          border-radius: 5px;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.8px;
          text-transform: uppercase;
          margin-bottom: 4px;
        }
        .month-title {
          font-size: 16px;
          font-weight: 800;
          color: #111827;
          letter-spacing: -0.2px;
        }
        .timestamp {
          font-size: 10.5px;
          color: #6B7280;
          margin-top: 2px;
        }
        .summary-grid {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 8px;
          margin-bottom: 20px;
        }
        .summary-card {
          background: #F9FAFB;
          border: 1px solid #E5E7EB;
          border-radius: 10px;
          padding: 10px 10px;
        }
        .summary-label {
          font-size: 9px;
          font-weight: 700;
          letter-spacing: 0.5px;
          color: #6B7280;
          text-transform: uppercase;
          margin-bottom: 4px;
        }
        .summary-value {
          font-size: 16px;
          font-weight: 800;
          color: #111827;
        }
        .summary-sub {
          font-size: 9.5px;
          color: #6B7280;
          margin-top: 2px;
        }
        .section-header-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin: 18px 0 8px;
        }
        .section-title {
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.5px;
          text-transform: uppercase;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          border: 1px solid #E5E7EB;
          border-radius: 8px;
          overflow: hidden;
          margin-bottom: 18px;
          page-break-inside: auto;
        }
        tr {
          page-break-inside: avoid;
          page-break-after: auto;
        }
        th {
          background: #111827;
          color: #FFFFFF;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.5px;
          text-transform: uppercase;
          padding: 8px 8px;
          text-align: left;
        }
        td {
          padding: 7px 8px;
          border-bottom: 1px solid #E5E7EB;
          font-size: 10.5px;
        }
        tr:nth-child(even) td {
          background: #F9FAFB;
        }
        .verification-row {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          padding: 14px 4px 6px;
          margin-top: 8px;
        }
        .disclaimer {
          font-size: 10px;
          color: #6B7280;
          line-height: 1.5;
        }
        .signature-box {
          text-align: center;
          width: 220px;
        }
        .signature-line {
          border-bottom: 1px solid #111827;
          margin-bottom: 6px;
          height: 32px;
        }
        .signature-label {
          font-size: 10.5px;
          font-weight: 700;
          color: #374151;
        }
        .footer {
          margin-top: 14px;
          padding-top: 8px;
          border-top: 1px solid #E5E7EB;
          display: flex;
          justify-content: space-between;
          font-size: 10px;
          color: #6B7280;
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="brand-row">
          <div class="logo-circle">${escapeHtml(getGymInitials(settings.gymName))}</div>
          <div>
            <div class="gym-title">${escapeHtml((settings.gymName || 'ROYAL GYM').toUpperCase())}</div>
            <div class="gym-sub">${escapeHtml(gymAddress)}${settings.phone ? ` • Tel: ${escapeHtml(formatDisplayPhone(settings.phone))}` : ''}</div>
          </div>
        </div>
        <div class="meta-right">
          <div class="report-badge">Monthly Statement</div>
          <div class="month-title">${escapeHtml(monthString)}</div>
          <div class="timestamp">Generated: ${escapeHtml(timestampStr)}</div>
        </div>
      </div>

      <div class="summary-grid">
        <div class="summary-card">
          <div class="summary-label">Total Collected</div>
          <div class="summary-value" style="color: #B38A38;">${escapeHtml(formatRupees(totalCollected))}</div>
          <div class="summary-sub">${transactions.length} Total Txns</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Pending Dues</div>
          <div class="summary-value" style="color: ${calculatedPendingDues > 0 ? '#DC2626' : '#15803D'};">${escapeHtml(formatRupees(calculatedPendingDues))}</div>
          <div class="summary-sub">${dueMembers.length} Members Pending</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">UPI Digital</div>
          <div class="summary-value" style="color: #0066FF;">${escapeHtml(formatRupees(upiTotal))}</div>
          <div class="summary-sub">${upiCount} UPI Transfers</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Cash Desk</div>
          <div class="summary-value" style="color: #16A34A;">${escapeHtml(formatRupees(cashTotal))}</div>
          <div class="summary-sub">${cashCount} Cash Payments</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Settlement Rate</div>
          <div class="summary-value" style="color: #111827;">${escapeHtml(String(settlementRatio))}%</div>
          <div class="summary-sub">Fee Recovery</div>
        </div>
      </div>

      <div class="section-header-row">
        <div class="section-title" style="color: #111827; border-left: 3.5px solid #C5A059; padding-left: 8px;">
          1. Payments Collected (${transactions.length} Transactions)
        </div>
        <div style="font-size: 11px; font-weight: 700; color: #15803D;">
          Total: ${escapeHtml(formatRupees(totalCollected))}
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width: 32px; text-align: center;">#</th>
            <th style="width: 105px;">Receipt #</th>
            <th style="width: 110px;">Date &amp; Time</th>
            <th>Member Name</th>
            <th style="width: 95px;">Phone</th>
            <th>Plan</th>
            <th style="width: 60px; text-align: center;">Mode</th>
            <th style="width: 85px; text-align: right;">Amount</th>
            <th style="width: 85px; text-align: right;">Balance</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || emptyRowHtml}
        </tbody>
        ${
          transactions.length > 0
            ? `
        <tfoot>
          <tr style="background: #F3F4F6; font-weight: 800;">
            <td colspan="7" style="text-align: right; padding: 10px 8px; font-size: 11.5px; color: #111827;">
              TOTALS (${transactions.length} Transactions):
            </td>
            <td style="text-align: right; padding: 10px 8px; font-size: 12.5px; color: #111827; font-weight: 900;">
              ${escapeHtml(formatRupees(totalCollected))}
            </td>
            <td style="text-align: right; padding: 10px 8px; font-size: 11.5px; color: ${totalBalanceDue > 0 ? '#DC2626' : '#15803D'}; font-weight: 800;">
              ${escapeHtml(formatRupees(totalBalanceDue))}
            </td>
          </tr>
        </tfoot>
        `
            : ''
        }
      </table>

      <div class="section-header-row" style="margin-top: 26px;">
        <div class="section-title" style="color: #DC2626; border-left: 3.5px solid #DC2626; padding-left: 8px;">
          2. Outstanding Fee Dues &amp; Unpaid Members (${dueMembers.length} Members)
        </div>
        <div style="font-size: 11px; font-weight: 700; color: #DC2626;">
          Total Due: ${escapeHtml(formatRupees(calculatedPendingDues))}
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width: 32px; text-align: center;">#</th>
            <th style="width: 75px;">Member ID</th>
            <th>Member Name</th>
            <th style="width: 105px;">Phone</th>
            <th>Plan</th>
            <th style="width: 95px;">Due Date</th>
            <th style="width: 110px; text-align: center;">Status</th>
            <th style="width: 95px; text-align: right;">Pending Due</th>
          </tr>
        </thead>
        <tbody>
          ${dueRowsHtml || emptyDueRowHtml}
        </tbody>
        ${
          dueMembers.length > 0
            ? `
        <tfoot>
          <tr style="background: #FEF2F2; font-weight: 800;">
            <td colspan="7" style="text-align: right; padding: 10px 8px; font-size: 11.5px; color: #991B1B;">
              TOTAL OUTSTANDING DUES (${dueMembers.length} Members):
            </td>
            <td style="text-align: right; padding: 10px 8px; font-size: 12.5px; color: #DC2626; font-weight: 900;">
              ${escapeHtml(formatRupees(calculatedPendingDues))}
            </td>
          </tr>
        </tfoot>
        `
            : ''
        }
      </table>

      <div class="verification-row">
        <div class="disclaimer">
          This is an official system-generated monthly account statement for <strong>${escapeHtml(monthString)}</strong>.<br/>
          All transactions are secured by ${escapeHtml(settings.gymName || 'Royal Gym')} offline-first verified cryptographic ledger.
        </div>
        <div class="signature-box">
          <div class="signature-line"></div>
          <div class="signature-label">Authorized Gym Manager / Owner</div>
        </div>
      </div>

      <div class="footer">
        <span>${escapeHtml(settings.gymName || 'Royal Gym')} — Monthly Statement (${escapeHtml(monthString)})</span>
        <span>Collections: ${transactions.length} • Pending Dues: ${dueMembers.length} Members</span>
      </div>
    </body>
    </html>
  `;
}

/**
 * Generates and shares/opens a complete, branded monthly payment statement PDF
 * containing summary KPI cards, itemized transaction ledger, and authority sign-off.
 */
export async function generateAndShareMonthlyStatementPdf(
  params: MonthlyStatementPdfParams
): Promise<void> {
  const html = buildMonthlyStatementHtml(params);
  await deliverPdf(
    html,
    `${params.settings.gymName || 'Royal Gym'} — Statement ${params.monthString} (PDF)`
  );
}

/**
 * Generates and saves the monthly payment statement PDF directly to local device storage
 * (Android Downloads / user-chosen folder via Storage Access Framework).
 * Returns false if the user cancels the folder selection dialog.
 */
export async function saveMonthlyStatementPdfToDevice(
  params: MonthlyStatementPdfParams
): Promise<boolean> {
  const html = buildMonthlyStatementHtml(params);
  const safeMonth = params.monthString.replace(/[^a-zA-Z0-9]+/g, '_');
  const fileName = `Royal_Gym_Statement_${safeMonth}`;
  return savePdfHtmlToDevice(
    html,
    fileName,
    `${params.settings.gymName || 'Royal Gym'} — Statement ${params.monthString} (PDF)`
  );
}

/**
 * Generates and shares/downloads a branded, high-definition A4 PDF report of the entire gym
 * directory, financial collections, active/expired status, and pending dues.
 */
export async function generateAndShareGymReportPdf(params: {
  settings: GymSettings;
  members: Member[];
  stats: FinancialStats;
}): Promise<void> {
  const { settings, members, stats } = params;
  const activeMembers = members.filter((m) => !m.isArchived);
  const now = new Date();
  const timestampStr = `${formatDate(now)} ${now.getFullYear()} • ${formatTime(now)}`;
  const gymAddress = settings.gymAddress || settings.location || 'Your Gym Address';

  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  let expiredCount = 0;
  let activeValidCount = 0;
  let pausedCount = 0;

  const rowsHtml = activeMembers
    .map((m, idx) => {
      const isPaused = Boolean(
        m.dueStatusText === 'Absent (Fee Paused by Policy)' ||
          (m.isAbsent && settings.absentMonthPolicy)
      );
      const isExpired = !isPaused && Boolean(
        (m.nextDueDate && m.nextDueDate < todayIso) || m.dueAmount > 0
      );
      if (isPaused) {
        pausedCount++;
      } else if (isExpired) {
        expiredCount++;
      } else {
        activeValidCount++;
      }

      const statusLabel = isPaused ? 'PAUSED (ABSENT)' : isExpired ? 'EXPIRED / DUE' : 'ACTIVE';
      const statusBg = isPaused ? '#FEF3C7' : isExpired ? '#FEE2E2' : '#DCFCE7';
      const statusColor = isPaused ? '#B45309' : isExpired ? '#DC2626' : '#15803D';
      const dueColor = m.dueAmount > 0 ? '#DC2626' : '#111827';

      return `
        <tr>
          <td style="text-align: center; color: #6B7280; font-weight: 600;">${idx + 1}</td>
          <td style="font-weight: 700; color: #111827;">${escapeHtml(m.fullName)}</td>
          <td style="color: #4B5563;">${escapeHtml(formatDisplayPhone(m.phone))}</td>
          <td style="color: #374151; font-weight: 500;">${escapeHtml(m.plan)}</td>
          <td style="color: #4B5563; font-family: monospace;">${escapeHtml(m.nextDueDate || '—')}</td>
          <td style="text-align: center;">
            <span style="display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 10px; font-weight: 700; letter-spacing: 0.5px; background: ${statusBg}; color: ${statusColor};">
              ${statusLabel}
            </span>
          </td>
          <td style="text-align: right; font-weight: 700; color: ${dueColor};">
            ${escapeHtml(formatRupees(m.dueAmount))}
          </td>
        </tr>
      `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>${escapeHtml(settings.gymName)} — Full Gym Report</title>
      <style>
        @page {
          size: A4;
          margin: 16mm 14mm;
        }
        * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        }
        body {
          color: #111827;
          background: #FFFFFF;
          font-size: 12px;
        }
        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding-bottom: 18px;
          border-bottom: 2px solid #C5A059;
          margin-bottom: 20px;
        }
        .brand-row {
          display: flex;
          align-items: center;
          gap: 14px;
        }
        .logo-circle {
          width: 48px;
          height: 48px;
          border-radius: 14px;
          background: #111827;
          border: 1.5px solid #C5A059;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #C5A059;
          font-size: 22px;
          font-weight: 800;
        }
        .gym-title {
          font-size: 22px;
          font-weight: 800;
          letter-spacing: 0.4px;
          color: #111827;
          text-transform: uppercase;
        }
        .gym-sub {
          font-size: 12px;
          color: #4B5563;
          margin-top: 3px;
        }
        .meta-right {
          text-align: right;
        }
        .report-badge {
          display: inline-block;
          background: #FFFBEB;
          border: 1px solid #C5A059;
          color: #92400E;
          padding: 4px 10px;
          border-radius: 6px;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 1px;
          text-transform: uppercase;
          margin-bottom: 5px;
        }
        .timestamp {
          font-size: 11px;
          color: #6B7280;
        }
        .summary-grid {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 10px;
          margin-bottom: 22px;
        }
        .summary-card {
          background: #F8F9FA;
          border: 1px solid #E5E7EB;
          border-radius: 12px;
          padding: 12px 14px;
        }
        .summary-label {
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.8px;
          color: #6B7280;
          text-transform: uppercase;
          margin-bottom: 6px;
        }
        .summary-value {
          font-size: 18px;
          font-weight: 800;
          color: #111827;
        }
        .summary-sub {
          font-size: 9.5px;
          color: #6B7280;
          margin-top: 3px;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          border: 1px solid #E5E7EB;
          border-radius: 10px;
          overflow: hidden;
        }
        th {
          background: #111827;
          color: #FFFFFF;
          font-size: 10.5px;
          font-weight: 700;
          letter-spacing: 0.6px;
          text-transform: uppercase;
          padding: 10px 10px;
          text-align: left;
        }
        td {
          padding: 9px 10px;
          border-bottom: 1px solid #E5E7EB;
          font-size: 11.5px;
        }
        tr:nth-child(even) td {
          background: #F9FAFB;
        }
        .footer {
          margin-top: 20px;
          padding-top: 10px;
          border-top: 1px solid #E5E7EB;
          display: flex;
          justify-content: space-between;
          font-size: 10.5px;
          color: #6B7280;
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="brand-row">
          <div class="logo-circle">${escapeHtml(getGymInitials(settings.gymName))}</div>
          <div>
            <div class="gym-title">${escapeHtml((settings.gymName || 'ROYAL GYM').toUpperCase())}</div>
            <div class="gym-sub">${escapeHtml(gymAddress)}${settings.phone ? ` • Tel: ${escapeHtml(formatDisplayPhone(settings.phone))}` : ''}</div>
          </div>
        </div>
        <div class="meta-right">
          <div class="report-badge">Official Ledger &amp; Directory Report</div>
          <div class="timestamp">Generated: ${escapeHtml(timestampStr)}</div>
        </div>
      </div>

      <div class="summary-grid">
        <div class="summary-card">
          <div class="summary-label">Total Members</div>
          <div class="summary-value">${activeMembers.length}</div>
          ${pausedCount > 0 ? `<div class="summary-sub">${pausedCount} paused</div>` : ''}
        </div>
        <div class="summary-card">
          <div class="summary-label">Active Members</div>
          <div class="summary-value" style="color: #10B981;">${activeValidCount}</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Expired / Due</div>
          <div class="summary-value" style="color: #DC2626;">${expiredCount}</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Total Collections</div>
          <div class="summary-value" style="color: #C5A059;">${escapeHtml(formatRupees(stats.totalCollected))}</div>
        </div>
        <div class="summary-card">
          <div class="summary-label">Pending Dues</div>
          <div class="summary-value" style="color: #DC2626;">${escapeHtml(formatRupees(stats.totalPending))}</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width: 44px; text-align: center;">S.No</th>
            <th>Member Name</th>
            <th>Phone</th>
            <th>Plan</th>
            <th>Renewal / Expiry</th>
            <th style="text-align: center;">Status</th>
            <th style="text-align: right;">Dues Amount</th>
          </tr>
        </thead>
        <tbody>
          ${
            rowsHtml ||
            `<tr><td colspan="7" style="text-align: center; padding: 24px; color: #6B7280;">No active members recorded yet.</td></tr>`
          }
        </tbody>
      </table>

      <div class="footer">
        <span>${escapeHtml(settings.gymName || 'Royal Gym')} — Confidential Financial &amp; Member Directory</span>
        <span>Total Records: ${activeMembers.length}</span>
      </div>
    </body>
    </html>
  `;

  await deliverPdf(
    html,
    `${settings.gymName || 'Royal Gym'} — Full Gym Report (PDF)`
  );
}

/**
 * Generates an authentic thermal POS paper slip PDF via expo-print so it can be shared
 * or printed directly when view-shot image capture is unavailable.
 */
export async function generateThermalReceiptPdfUri(receipt: PaymentReceipt): Promise<string> {
  const isRefunded = receipt.status === 'Refunded';
  const remainingDue = Math.max(0, receipt.remainingDue || 0);
  const isWaived = receipt.status === 'Waived' || (receipt.amount <= 0 && remainingDue === 0);
  const isCleared = remainingDue <= 0 && receipt.amount > 0;
  const isUnpaid = receipt.amount <= 0 && remainingDue > 0;
  const stampText = isRefunded
    ? 'REFUNDED'
    : isWaived
    ? receipt.status === 'Waived'
      ? 'WAIVED'
      : 'SETTLED'
    : isCleared
    ? 'PAID'
    : isUnpaid
    ? 'DUE'
    : 'PARTIAL PAID';
  const stampColor = isRefunded
    ? '#DC2626'
    : isWaived
    ? '#007AFF'
    : isCleared
    ? '#10B981'
    : isUnpaid
    ? '#EF4444'
    : '#0D9488';

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <style>
        @page { size: 80mm 165mm; margin: 0; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          background: #F3F4F6;
          display: flex;
          justify-content: center;
          padding: 16px;
          margin: 0;
        }
        .slip {
          width: 320px;
          background: #FFFFFF;
          padding: 24px 22px 20px;
          border-radius: 14px 14px 0 0;
          box-shadow: 0 8px 24px rgba(0,0,0,0.08);
          color: #111827;
        }
        .center { text-align: center; }
        .gym-name { font-size: 20px; font-weight: 800; letter-spacing: 1px; color: #111827; margin-top: 6px; }
        .gym-addr { font-size: 12px; color: #6B7280; margin-top: 2px; }
        .divider { border-top: 1px solid #E5E7EB; margin: 14px 0; }
        .dashed { border-top: 1px dashed #D1D5DB; margin: 12px 0; }
        .section-label { font-size: 11px; font-weight: 700; letter-spacing: 4px; color: #6B7280; text-align: center; margin-bottom: 12px; }
        .row { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; }
        .label { color: #6B7280; }
        .val { font-weight: 700; color: #111827; text-align: right; }
        .stamp-wrap { text-align: center; margin: 16px 0; }
        .stamp {
          display: inline-block;
          border: 2.5px solid ${stampColor};
          color: ${stampColor};
          padding: 5px 18px;
          font-size: 18px;
          font-weight: 900;
          letter-spacing: 2px;
          border-radius: 6px;
          transform: rotate(-10deg);
        }
        .thanks { text-align: center; font-size: 12px; color: #6B7280; margin-top: 10px; font-weight: 600; }
      </style>
    </head>
    <body>
      <div class="slip">
        <div class="center">
          <div style="color: #C5A059; font-size: 19px; font-weight: 900; letter-spacing: 2px;">${escapeHtml((receipt.gymName || 'ROYAL GYM').toUpperCase())}</div>
          <div class="gym-addr">${escapeHtml(receipt.location || 'Your Gym Address')}</div>
        </div>
        <div class="divider"></div>
        <div class="section-label">F E E &nbsp; R E C E I P T</div>
        ${receipt.purposeLabel ? `<div style="text-align: center; margin: -6px 0 12px;"><span style="font-size: 11px; font-weight: 700; color: #374151; background: #F3F4F6; display: inline-block; padding: 3px 10px; border-radius: 999px;">${escapeHtml(receipt.purposeLabel)}</span></div>` : ''}
        <div class="row"><span class="label">Receipt No:</span><span class="val">${escapeHtml(receipt.receiptNumber)}</span></div>
        <div class="row"><span class="label">Date:</span><span class="val">${escapeHtml(receipt.date)}${receipt.time ? ` • ${escapeHtml(receipt.time)}` : ''}</span></div>
        <div class="row"><span class="label">Member:</span><span class="val">${escapeHtml(receipt.memberName)} (${escapeHtml(receipt.memberId)})</span></div>
        <div class="row"><span class="label">Phone:</span><span class="val">${escapeHtml(formatDisplayPhone(receipt.phone))}</span></div>
        <div class="row"><span class="label">Plan:</span><span class="val">${escapeHtml(receipt.plan)}${receipt.periodLabel ? ` — ${escapeHtml(receipt.periodLabel)}` : ''}</span></div>
        ${receipt.validityPeriod ? `<div class="row"><span class="label">Validity:</span><span class="val" style="color: #0066FF;">${escapeHtml(receipt.validityPeriod)}</span></div>` : ''}
        <div class="dashed"></div>
        ${
          receipt.breakdownLines && receipt.breakdownLines.length > 0
            ? receipt.breakdownLines
                .map(
                  (line) =>
                    `<div class="row"><span class="label">${escapeHtml(line.label)}:</span><span class="val" style="color: ${
                      line.tone === 'discount' ? '#059669' : line.tone === 'advance' ? '#0066FF' : '#111827'
                    };">${escapeHtml(line.value)}</span></div>`
                )
                .join('')
            : `<div class="row"><span class="label">Total Fee:</span><span class="val">${escapeHtml(formatRupees(receipt.totalFee ?? (receipt.amount + receipt.remainingDue)))}</span></div>`
        }
        <div class="dashed" style="margin: 8px 0;"></div>
        <div class="row"><span class="label">${isRefunded ? 'Originally Paid:' : 'Amount Paid:'}</span><span class="val" style="color: #C5A059;">${escapeHtml(formatRupees(receipt.amount))} (${escapeHtml(receipt.mode)})</span></div>
        <div class="row"><span class="label">${receipt.remainingDue > 0 ? 'Balance Due:' : 'Balance Status:'}</span><span class="val" style="color: ${receipt.remainingDue > 0 ? '#DC2626' : '#10B981'};">${receipt.remainingDue > 0 ? `${escapeHtml(formatRupees(receipt.remainingDue))} Due` : '₹0 (Cleared)'}</span></div>
        ${receipt.advanceBalance && receipt.advanceBalance > 0 ? `<div class="row"><span class="label">Advance Credit:</span><span class="val" style="color: #0066FF;">${escapeHtml(formatRupees(receipt.advanceBalance))}</span></div>` : ''}
        <div class="stamp-wrap"><span class="stamp">${stampText}</span></div>
        <div class="thanks">Thank You</div>
      </div>
    </body>
    </html>
  `;

  const { uri } = await Print.printToFileAsync({ html, base64: false });
  return uri;
}