import React from 'react';
import { PaymentTransaction, PaymentReceipt } from '../types';
import { formatRupees } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { useGym } from '../context/GymContext';
import { CheckIcon, WhatsAppIcon, CloseIcon } from './Icons';

interface ReceiptSheetProps {
  transaction: PaymentTransaction | PaymentReceipt | null;
  onClose: () => void;
  onViewMember?: (memberId: string) => void;
}

export const ReceiptSheet: React.FC<ReceiptSheetProps> = ({
  transaction,
  onClose,
  onViewMember,
}) => {
  const { settings, getWhatsAppReceiptUrl } = useGym();

  if (!transaction) return null;

  const isReceipt = 'remainingDue' in transaction;
  const remainingDue = isReceipt
    ? transaction.remainingDue
    : (transaction as PaymentTransaction).remainingBalance;

  const dateStr = isReceipt
    ? (transaction as PaymentReceipt).date
    : (transaction as PaymentTransaction).dateStr;

  const timeStr = transaction.time || '10:00 AM';

  const modeStr = (transaction as PaymentTransaction).subMode || transaction.mode;

  const receiptData: PaymentReceipt = {
    receiptNumber: transaction.receiptNumber,
    memberId: transaction.memberId,
    memberName: transaction.memberName,
    memberPhone: transaction.memberPhone,
    amount: transaction.amount,
    mode: transaction.mode,
    date: dateStr,
    time: timeStr,
    remainingDue: remainingDue,
    gymName: settings.gymName,
  };

  const shareUrl = getWhatsAppReceiptUrl(receiptData);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs select-none p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[85vh] shadow-2xl ios-sheet-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* iOS Grab Handle (Mobile only) */}
        <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mt-2.5 mb-1 sm:hidden" />

        {/* Sheet Top Header */}
        <div className="px-5 py-3 flex items-center justify-between border-b border-slate-100">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            OFFICIAL PAYMENT RECEIPT
          </span>
          <button
            onClick={() => {
              playTaptic('light');
              onClose();
            }}
            type="button"
            aria-label="Close Receipt"
            className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-800 tap-bounce-sm cursor-pointer"
          >
            <CloseIcon size={14} strokeWidth={2} />
          </button>
        </div>

        {/* Receipt Body */}
        <div className="p-5 sm:p-6 overflow-y-auto no-scrollbar space-y-4">
          {/* Gym & Receipt Header */}
          <div className="flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2 shadow-xs ios-spring-pop">
              <CheckIcon size={24} strokeWidth={2.4} />
            </div>
            <h2 className="text-[19px] font-bold text-slate-900 tracking-tight">
              {settings.gymName}
            </h2>
            <p className="text-xs text-slate-400 font-normal mt-0.5">
              {settings.location}
            </p>
            <div className="mt-2 px-3 py-0.5 rounded-full bg-blue-50 text-blue-600 text-xs font-semibold font-mono tracking-wide">
              RECEIPT #{transaction.receiptNumber}
            </div>
          </div>

          {/* Detailed Ledger Card */}
          <div className="bg-slate-50/80 rounded-2xl p-4 space-y-2.5 border border-slate-100">
            <div className="flex justify-between items-center text-xs sm:text-sm">
              <span className="text-slate-400 font-normal">Member Name:</span>
              <span className="font-semibold text-slate-800">{transaction.memberName}</span>
            </div>

            <div className="flex justify-between items-center text-xs sm:text-sm">
              <span className="text-slate-400 font-normal">Date &amp; Time:</span>
              <span className="font-medium text-slate-700">
                {dateStr} • {timeStr}
              </span>
            </div>

            <div className="flex justify-between items-center text-xs sm:text-sm">
              <span className="text-slate-400 font-normal">Payment Channel:</span>
              <span className="font-medium text-slate-700">{modeStr}</span>
            </div>

            <div className="flex justify-between items-center text-xs sm:text-sm pt-2 border-t border-slate-200/60">
              <span className="text-slate-500 font-medium">Amount Received:</span>
              <span className="text-[17px] font-bold text-emerald-600">
                {formatRupees(transaction.amount)}
              </span>
            </div>

            <div className="flex justify-between items-center text-xs sm:text-sm">
              <span className="text-slate-500 font-medium">Balance Remaining:</span>
              <span
                className={`font-semibold ${
                  remainingDue > 0 ? 'text-rose-600' : 'text-emerald-600'
                }`}
              >
                {remainingDue > 0 ? `${formatRupees(remainingDue)} Due` : 'Cleared (₹0)'}
              </span>
            </div>
          </div>

          {/* WhatsApp Share Button */}
          <div className="space-y-2 pt-1">
            <a
              href={shareUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => playTaptic('success')}
              className="w-full h-12 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center space-x-2 shadow-xs tap-bounce transition-transform"
            >
              <WhatsAppIcon size={18} color="#FFFFFF" />
              <span>Send Receipt on WhatsApp</span>
            </a>

            {onViewMember && (
              <button
                type="button"
                onClick={() => {
                  playTaptic('light');
                  onViewMember(transaction.memberId);
                  onClose();
                }}
                className="w-full h-11 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-slate-700 font-medium text-sm tap-bounce cursor-pointer transition-transform"
              >
                View Member Account
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
