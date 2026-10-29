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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[420px] bg-white rounded-t-[32px] overflow-hidden flex flex-col max-h-[92vh] shadow-2xl ios-sheet-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* iOS Grab Handle */}
        <div className="w-10 h-1.5 rounded-full bg-slate-300 mx-auto mt-3 mb-1" />

        {/* Sheet Top Header */}
        <div className="px-5 py-3 flex items-center justify-between border-b border-[#E5E5EA]">
          <span className="text-[11px] font-extrabold text-[#6E6E73] uppercase tracking-wider">
            OFFICIAL PAYMENT RECEIPT
          </span>
          <button
            onClick={() => {
              playTaptic('light');
              onClose();
            }}
            type="button"
            aria-label="Close Receipt"
            className="w-8 h-8 rounded-full bg-[#F2F2F7] flex items-center justify-center text-[#6E6E73] hover:text-[#1C1C1E] tap-bounce cursor-pointer"
          >
            <CloseIcon size={16} strokeWidth={2.4} />
          </button>
        </div>

        {/* Receipt Body */}
        <div className="p-6 overflow-y-auto no-scrollbar space-y-5">
          {/* Gym & Receipt Header */}
          <div className="flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-full bg-[#EAF5ED] text-[#1F7A38] flex items-center justify-center mb-2.5 shadow-xs">
              <CheckIcon size={30} strokeWidth={3} />
            </div>
            <h2 className="text-[22px] font-black text-[#1C1C1E] tracking-tight">
              {settings.gymName}
            </h2>
            <p className="text-xs text-[#6E6E73] font-semibold mt-0.5">
              {settings.location}
            </p>
            <div className="mt-2.5 px-3.5 py-1 rounded-full bg-[#E8F2FF] text-[#007AFF] text-[13px] font-extrabold font-mono tracking-wide">
              RECEIPT #{transaction.receiptNumber}
            </div>
          </div>

          {/* Detailed Ledger Card */}
          <div className="bg-[#F2F2F7] rounded-2xl p-4.5 space-y-3 border border-[#E5E5EA]">
            <div className="flex justify-between items-center text-sm">
              <span className="text-[#6E6E73] font-medium">Member Name:</span>
              <span className="font-extrabold text-[#1C1C1E] text-[15px]">
                {transaction.memberName}
              </span>
            </div>

            <div className="flex justify-between items-center text-sm">
              <span className="text-[#6E6E73] font-medium">Phone Number:</span>
              <span className="font-semibold text-[#1C1C1E]">
                {transaction.memberPhone}
              </span>
            </div>

            <div className="h-[1px] bg-[#E5E5EA]" />

            <div className="flex justify-between items-center text-sm">
              <span className="text-[#6E6E73] font-medium">Payment Date &amp; Time:</span>
              <span className="font-semibold text-[#1C1C1E]">
                {dateStr}, {timeStr}
              </span>
            </div>

            <div className="flex justify-between items-center text-sm">
              <span className="text-[#6E6E73] font-medium">Payment Mode:</span>
              <span className="font-bold text-[#007AFF]">
                {modeStr}
              </span>
            </div>

            <div className="h-[1px] bg-[#E5E5EA]" />

            <div className="flex justify-between items-center">
              <span className="text-[#1C1C1E] font-extrabold text-[15px]">Amount Paid:</span>
              <span className="text-[24px] font-black text-[#1F7A38]">
                {formatRupees(transaction.amount)}
              </span>
            </div>

            <div className="flex justify-between items-center text-sm pt-1 border-t border-[#E5E5EA]">
              <span className="text-[#6E6E73] font-medium">Remaining Balance:</span>
              <span
                className={`font-black text-[15px] ${
                  remainingDue > 0 ? 'text-[#B3261E]' : 'text-[#1F7A38]'
                }`}
              >
                {remainingDue > 0
                  ? `${formatRupees(remainingDue)} Due`
                  : 'Cleared (₹0)'}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2.5 pt-1">
            {/* Share on WhatsApp */}
            <a
              href={shareUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => playTaptic('success')}
              className="w-full h-13 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] text-white font-bold text-[16px] flex items-center justify-center space-x-2 shadow-xs tap-bounce"
            >
              <WhatsAppIcon size={20} color="#FFFFFF" />
              <span>Send Receipt on WhatsApp</span>
            </a>

            {/* View Member Profile */}
            {onViewMember && (
              <button
                type="button"
                onClick={() => {
                  playTaptic('light');
                  onClose();
                  onViewMember(transaction.memberId);
                }}
                className="w-full h-12 rounded-2xl bg-[#E8F2FF] hover:bg-blue-100 text-[#007AFF] font-bold text-[15px] tap-bounce cursor-pointer"
              >
                View Member Profile
              </button>
            )}

            {/* Done */}
            <button
              type="button"
              onClick={() => {
                playTaptic('light');
                onClose();
              }}
              className="w-full h-12 rounded-2xl bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#1C1C1E] font-bold text-[15px] tap-bounce cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
