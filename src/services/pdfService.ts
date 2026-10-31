import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { Member, GymSettings, FinancialStats, PaymentReceipt } from '../types';
import { formatRupees, formatDate, formatTime } from '../utils/format';

const escapeHtml = (str: string | number | undefined): string => {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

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
  const gymAddress = settings.gymAddress || settings.location || 'Main Road, Bokaro';

  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  let expiredCount = 0;
  let activeValidCount = 0;

  const rowsHtml = activeMembers
    .map((m, idx) => {
      const isExpired = Boolean(
        (m.nextDueDate && m.nextDueDate < todayIso) || m.dueAmount > 0
      );
      if (isExpired) {
        expiredCount++;
      } else {
        activeValidCount++;
      }

      const statusLabel = isExpired ? 'EXPIRED / DUE' : 'ACTIVE';
      const statusBg = isExpired ? '#FEE2E2' : '#DCFCE7';
      const statusColor = isExpired ? '#DC2626' : '#15803D';
      const dueColor = m.dueAmount > 0 ? '#DC2626' : '#111827';

      return `
        <tr>
          <td style="text-align: center; color: #6B7280; font-weight: 600;">${idx + 1}</td>
          <td style="font-weight: 700; color: #111827;">${escapeHtml(m.fullName)}</td>
          <td style="color: #4B5563;">${escapeHtml(m.phone ? `+91 ${m.phone}` : '—')}</td>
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
          <div class="logo-circle">RG</div>
          <div>
            <div class="gym-title">${escapeHtml(settings.gymName || 'ROYAL GYM')}</div>
            <div class="gym-sub">${escapeHtml(gymAddress)} • Tel: +91 ${escapeHtml(settings.phone || '9826012345')}</div>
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

  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }

  const { uri } = await Print.printToFileAsync({
    html,
    base64: false,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: `${settings.gymName || 'Royal Gym'} — Full Gym Report (PDF)`,
      UTI: 'com.adobe.pdf',
    });
  } else {
    await Print.printAsync({ html });
  }
}

/**
 * Generates an authentic thermal POS paper slip PDF via expo-print so it can be shared
 * or printed directly when view-shot image capture is unavailable.
 */
export async function generateThermalReceiptPdfUri(receipt: PaymentReceipt): Promise<string> {
  const isCleared = receipt.remainingDue <= 0;
  const isUnpaid = receipt.amount <= 0 && receipt.remainingDue > 0;
  const stampText = isCleared ? 'PAID' : isUnpaid ? 'DUE' : 'PARTIAL PAID';
  const stampColor = isCleared ? '#10B981' : isUnpaid ? '#EF4444' : '#0D9488';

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
          <div style="color: #C5A059; font-size: 22px; font-weight: 900;">🏋️</div>
          <div class="gym-name">${escapeHtml(receipt.gymName || 'ROYAL GYM')}</div>
          <div class="gym-addr">${escapeHtml(receipt.location || 'Main Road, Bokaro')}</div>
        </div>
        <div class="divider"></div>
        <div class="section-label">F E E &nbsp; R E C E I P T</div>
        <div class="row"><span class="label">Receipt No:</span><span class="val">${escapeHtml(receipt.receiptNumber)}</span></div>
        <div class="row"><span class="label">Date:</span><span class="val">${escapeHtml(receipt.date)}</span></div>
        <div class="row"><span class="label">Member:</span><span class="val">${escapeHtml(receipt.memberName)}</span></div>
        <div class="row"><span class="label">Phone:</span><span class="val">${escapeHtml(receipt.phone || '—')}</span></div>
        <div class="row"><span class="label">Plan:</span><span class="val">${escapeHtml(receipt.plan)}${receipt.periodLabel ? ` — ${escapeHtml(receipt.periodLabel)}` : ''}</span></div>
        <div class="dashed"></div>
        <div class="row"><span class="label">Total Fee:</span><span class="val">${escapeHtml(formatRupees(receipt.totalFee ?? (receipt.amount + receipt.remainingDue)))}</span></div>
        <div class="row"><span class="label">Received:</span><span class="val" style="color: #C5A059;">${escapeHtml(formatRupees(receipt.amount))} via ${escapeHtml(receipt.mode)}</span></div>
        <div class="row"><span class="label">Balance (Baki):</span><span class="val" style="color: ${receipt.remainingDue > 0 ? '#DC2626' : '#10B981'};">${escapeHtml(formatRupees(receipt.remainingDue))}</span></div>
        <div class="stamp-wrap"><span class="stamp">${stampText}</span></div>
        <div class="thanks">Thank You</div>
      </div>
    </body>
    </html>
  `;

  const { uri } = await Print.printToFileAsync({ html, base64: false });
  return uri;
}