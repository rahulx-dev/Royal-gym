import React, { useState, useEffect } from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { formatRupees } from '../utils/format';
import { PaymentReceipt } from '../types';
import {
  UpiIcon,
  CashIcon,
  CheckIcon,
  WhatsAppIcon,
} from './Icons';

interface RecordSheetProps {
  isOpen: boolean;
  preSelectedMemberId?: string;
  onClose: () => void;
}

export const RecordSheet: React.FC<RecordSheetProps> = ({
  isOpen,
  preSelectedMemberId,
  onClose,
}) => {
  const { members, recordPayment, getWhatsAppReceiptUrl } = useGym();
  const [selectedMemberId, setSelectedMemberId] = useState(preSelectedMemberId || '');
  const [amountStr, setAmountStr] = useState<string>('500');
  const [mode, setMode] = useState<'UPI' | 'CASH'>('UPI');
  const [generatedReceipt, setGeneratedReceipt] = useState<PaymentReceipt | null>(null);

  useEffect(() => {
    if (preSelectedMemberId) {
      setSelectedMemberId(preSelectedMemberId);
    } else if (members.length > 0 && !selectedMemberId) {
      const firstDue = members.find((m) => m.dueAmount > 0);
      setSelectedMemberId(firstDue ? firstDue.id : members[0].id);
    }
  }, [preSelectedMemberId, members, selectedMemberId]);

  const currentMember = members.find((m) => m.id === selectedMemberId);

  useEffect(() => {
    if (currentMember) {
      const defaultAmt = currentMember.dueAmount > 0 ? currentMember.dueAmount : currentMember.planFee;
      setAmountStr(defaultAmt.toString());
      setGeneratedReceipt(null);
    }
  }, [selectedMemberId, currentMember]);

  if (!isOpen) return null;

  const amount = parseFloat(amountStr) || 0;
  const currentDue = currentMember ? currentMember.dueAmount : 0;
  const liveRemaining = Math.max(0, currentDue - amount);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentMember || amount <= 0) return;

    playTaptic('success');
    const receipt = recordPayment(currentMember.id, amount, mode);
    if (receipt) {
      setGeneratedReceipt(receipt);
    }
  };

  const handleClose = () => {
    setGeneratedReceipt(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs select-none"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-[420px] bg-white rounded-t-[32px] overflow-hidden flex flex-col max-h-[92vh] shadow-2xl ios-sheet-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab Handle */}
        <div className="w-10 h-1.5 rounded-full bg-slate-300 mx-auto mt-3 mb-1" />

        {/* Clean Success State */}
        {generatedReceipt ? (
          <div className="p-6 flex flex-col items-center text-center animate-in fade-in duration-150">
            {/* Green Checkmark Circle */}
            <div className="w-16 h-16 rounded-full bg-[#EAF5ED] text-[#1F7A38] flex items-center justify-center mb-3 shadow-xs">
              <CheckIcon size={34} strokeWidth={3} />
            </div>

            <h3 className="text-[24px] font-black text-[#1C1C1E] tracking-tight">
              Payment Recorded
            </h3>

            <p className="text-sm font-mono text-[#007AFF] font-black mt-1">
              Receipt No: {generatedReceipt.receiptNumber}
            </p>

            <div className="w-full bg-[#F2F2F7] rounded-2xl p-4.5 my-4 space-y-2.5 text-left border border-[#E5E5EA]">
              <div className="flex justify-between items-center text-sm">
                <span className="text-[#6E6E73] font-medium">Member:</span>
                <span className="font-extrabold text-[#1C1C1E]">{generatedReceipt.memberName}</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-[#6E6E73] font-medium">Amount Paid:</span>
                <span className="font-black text-[#1F7A38] text-[17px]">
                  {formatRupees(generatedReceipt.amount)} ({generatedReceipt.mode})
                </span>
              </div>
              <div className="flex justify-between items-center text-sm pt-2 border-t border-[#E5E5EA]">
                <span className="text-[#6E6E73] font-medium">Remaining Balance:</span>
                <span className={`font-black text-[15px] ${generatedReceipt.remainingDue > 0 ? 'text-[#B3261E]' : 'text-[#1F7A38]'}`}>
                  {generatedReceipt.remainingDue > 0 ? `${formatRupees(generatedReceipt.remainingDue)} Due` : 'Cleared (₹0)'}
                </span>
              </div>
            </div>

            {/* Action Buttons: WhatsApp Receipt + Done */}
            <div className="w-full space-y-2.5">
              <a
                href={getWhatsAppReceiptUrl(generatedReceipt)}
                target="_blank"
                rel="noreferrer"
                onClick={() => playTaptic('success')}
                className="w-full h-13 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] text-white font-extrabold text-[16px] flex items-center justify-center space-x-2 shadow-xs tap-bounce"
              >
                <WhatsAppIcon size={20} color="#FFFFFF" />
                <span>Send Receipt on WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={handleClose}
                className="w-full h-12 rounded-2xl bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#1C1C1E] font-bold text-[15px] tap-bounce cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="px-5 py-3 flex items-center justify-between border-b border-[#E5E5EA]">
              <button
                onClick={() => {
                  playTaptic('light');
                  handleClose();
                }}
                type="button"
                className="text-[15px] font-bold text-[#6E6E73] min-h-[44px] flex items-center cursor-pointer"
              >
                Cancel
              </button>
              <h3 className="text-[17px] font-black text-[#1C1C1E]">Record Payment</h3>
              <button
                onClick={handleSubmit}
                type="button"
                className="text-[15px] font-black text-[#007AFF] min-h-[44px] flex items-center cursor-pointer"
              >
                Confirm
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto no-scrollbar">
              {/* Member Picker */}
              <div>
                <label className="text-[11px] font-extrabold text-[#6E6E73] uppercase tracking-wider block mb-1.5">
                  Select Member
                </label>
                <select
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-[#F2F2F7] border border-[#E5E5EA] text-[15px] font-bold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} {m.dueAmount > 0 ? `(Pending ${formatRupees(m.dueAmount)})` : '(Paid)'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Amount Entry & Live Remaining Balance Display */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-[11px] font-extrabold text-[#6E6E73] uppercase tracking-wider">
                    Amount Received
                  </label>
                  {currentMember && currentMember.dueAmount > 0 && (
                    <span className="text-xs font-bold text-[#6E6E73]">
                      Total Due: {formatRupees(currentMember.dueAmount)}
                    </span>
                  )}
                </div>

                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-black text-[#8E8E93]">
                    ₹
                  </span>
                  <input
                    type="number"
                    min="1"
                    required
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="w-full pl-10 pr-4 py-3.5 rounded-2xl bg-[#F2F2F7] border border-[#E5E5EA] text-[30px] font-black text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                    placeholder="500"
                  />
                </div>

                {/* Live Remaining Balance Badge */}
                {currentMember && (
                  <div className="mt-2.5 flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA]">
                    <span className="text-xs font-bold text-[#6E6E73]">
                      Live Remaining Balance:
                    </span>
                    <span
                      className={`text-sm font-black ${
                        liveRemaining > 0 ? 'text-[#B3261E]' : 'text-[#1F7A38]'
                      }`}
                    >
                      {liveRemaining > 0 ? `${formatRupees(liveRemaining)} Due` : 'Cleared (₹0)'}
                    </span>
                  </div>
                )}
              </div>

              {/* Payment Mode: UPI or Cash */}
              <div>
                <label className="text-[11px] font-extrabold text-[#6E6E73] uppercase tracking-wider block mb-1.5">
                  Payment Mode
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      playTaptic('light');
                      setMode('UPI');
                    }}
                    className={`h-12 rounded-2xl font-extrabold text-[14px] flex items-center justify-center space-x-2 border transition-all tap-bounce cursor-pointer ${
                      mode === 'UPI'
                        ? 'bg-[#007AFF] text-white border-[#007AFF] shadow-xs'
                        : 'bg-[#F2F2F7] text-[#1C1C1E] border-[#E5E5EA]'
                    }`}
                  >
                    <UpiIcon size={18} strokeWidth={2.2} />
                    <span>UPI Digital</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playTaptic('light');
                      setMode('CASH');
                    }}
                    className={`h-12 rounded-2xl font-extrabold text-[14px] flex items-center justify-center space-x-2 border transition-all tap-bounce cursor-pointer ${
                      mode === 'CASH'
                        ? 'bg-[#007AFF] text-white border-[#007AFF] shadow-xs'
                        : 'bg-[#F2F2F7] text-[#1C1C1E] border-[#E5E5EA]'
                    }`}
                  >
                    <CashIcon size={18} strokeWidth={2.2} />
                    <span>Cash Desk</span>
                  </button>
                </div>
              </div>

              {/* Confirm Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full h-14 rounded-2xl bg-[#007AFF] hover:bg-[#0062CC] text-white font-black text-[16px] shadow-xs tap-bounce cursor-pointer flex items-center justify-center space-x-2"
                >
                  <CheckIcon size={20} strokeWidth={2.8} />
                  <span>Confirm &amp; Issue Receipt</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
