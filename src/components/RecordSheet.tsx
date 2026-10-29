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

  const handleQuickAmount = (val: number) => {
    playTaptic('light');
    setAmountStr(val.toString());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs select-none p-0 sm:p-4"
      onClick={handleClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[85vh] shadow-2xl ios-sheet-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab Handle (Mobile only) */}
        <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mt-2.5 mb-1 sm:hidden" />

        {/* Clean Success State */}
        {generatedReceipt ? (
          <div className="p-5 sm:p-6 flex flex-col items-center text-center ios-modal-pop">
            {/* Green Checkmark Circle with Spring Pop */}
            <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2.5 shadow-xs ios-spring-pop">
              <CheckIcon size={28} strokeWidth={2.6} />
            </div>

            <h3 className="text-[20px] font-bold text-slate-900 tracking-tight">
              Payment Recorded
            </h3>

            <p className="text-xs font-mono text-blue-600 font-semibold mt-1">
              Receipt No: {generatedReceipt.receiptNumber}
            </p>

            <div className="w-full bg-slate-50/80 rounded-2xl p-4 my-3.5 space-y-2 text-left border border-slate-100">
              <div className="flex justify-between items-center text-xs sm:text-sm">
                <span className="text-slate-400">Member:</span>
                <span className="font-semibold text-slate-800">{generatedReceipt.memberName}</span>
              </div>
              <div className="flex justify-between items-center text-xs sm:text-sm">
                <span className="text-slate-400">Amount Paid:</span>
                <span className="font-semibold text-emerald-600 text-[15px]">
                  {formatRupees(generatedReceipt.amount)} ({generatedReceipt.mode})
                </span>
              </div>
              <div className="flex justify-between items-center text-xs sm:text-sm pt-1.5 border-t border-slate-200/60">
                <span className="text-slate-400">Remaining Balance:</span>
                <span className={`font-semibold ${generatedReceipt.remainingDue > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {generatedReceipt.remainingDue > 0 ? `${formatRupees(generatedReceipt.remainingDue)} Due` : 'Cleared (₹0)'}
                </span>
              </div>
            </div>

            {/* Action Buttons: WhatsApp Receipt + Done */}
            <div className="w-full space-y-2">
              <a
                href={getWhatsAppReceiptUrl(generatedReceipt)}
                target="_blank"
                rel="noreferrer"
                onClick={() => playTaptic('success')}
                className="w-full h-12 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center space-x-2 shadow-xs tap-bounce transition-transform"
              >
                <WhatsAppIcon size={18} color="#FFFFFF" />
                <span>Send Receipt on WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={handleClose}
                className="w-full h-11 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-slate-700 font-medium text-sm tap-bounce cursor-pointer transition-transform"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="px-5 py-3 flex items-center justify-between border-b border-slate-100">
              <button
                onClick={() => {
                  playTaptic('light');
                  handleClose();
                }}
                type="button"
                className="text-sm font-medium text-slate-500 min-h-[44px] flex items-center tap-bounce-sm cursor-pointer"
              >
                Cancel
              </button>
              <h3 className="text-base font-semibold text-slate-900">Record Payment</h3>
              <button
                onClick={handleSubmit}
                type="button"
                className="text-sm font-semibold text-blue-600 min-h-[44px] flex items-center tap-bounce-sm cursor-pointer"
              >
                Confirm
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto no-scrollbar">
              {/* Member Picker */}
              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                  Select Member
                </label>
                <select
                  value={selectedMemberId}
                  onChange={(e) => {
                    playTaptic('light');
                    setSelectedMemberId(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-100/90 text-sm font-medium text-slate-800 focus:outline-none focus:ring-1.5 focus:ring-blue-500"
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
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Amount Received
                  </label>
                  {currentMember && currentMember.dueAmount > 0 && (
                    <span className="text-xs font-medium text-slate-400">
                      Total Due: {formatRupees(currentMember.dueAmount)}
                    </span>
                  )}
                </div>

                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xl font-bold text-slate-400">
                    ₹
                  </span>
                  <input
                    type="number"
                    min="1"
                    required
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="w-full pl-9 pr-4 py-3 rounded-2xl bg-slate-100/90 text-[24px] sm:text-[26px] font-bold text-slate-800 focus:outline-none focus:ring-1.5 focus:ring-blue-500 transition-all"
                    placeholder="500"
                  />
                </div>

                {/* Quick Amount Suggestion Chips */}
                <div className="flex items-center space-x-1.5 mt-2">
                  {currentMember && currentMember.dueAmount > 0 && (
                    <button
                      type="button"
                      onClick={() => handleQuickAmount(currentMember.dueAmount)}
                      className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 text-xs font-semibold tap-bounce-sm transition-all"
                    >
                      Full Due (₹{currentMember.dueAmount})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleQuickAmount(500)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium tap-bounce-sm transition-all"
                  >
                    ₹500
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAmount(1000)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium tap-bounce-sm transition-all"
                  >
                    ₹1,000
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAmount(1500)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium tap-bounce-sm transition-all"
                  >
                    ₹1,500
                  </button>
                </div>

                {/* Live Remaining Balance Badge */}
                {currentMember && (
                  <div className="mt-2.5 flex items-center justify-between px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-100 transition-colors">
                    <span className="text-xs font-normal text-slate-400">
                      Live Remaining Balance:
                    </span>
                    <span
                      className={`text-xs sm:text-sm font-semibold transition-colors ${
                        liveRemaining > 0 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {liveRemaining > 0 ? `${formatRupees(liveRemaining)} Due` : 'Cleared (₹0)'}
                    </span>
                  </div>
                )}
              </div>

              {/* Payment Mode: UPI or Cash */}
              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                  Payment Mode
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      playTaptic('light');
                      setMode('UPI');
                    }}
                    className={`h-11 rounded-2xl font-medium text-xs sm:text-sm flex items-center justify-center space-x-1.5 border transition-all tap-bounce-sm cursor-pointer ${
                      mode === 'UPI'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200/80'
                    }`}
                  >
                    <UpiIcon size={16} strokeWidth={2} />
                    <span>UPI Digital</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playTaptic('light');
                      setMode('CASH');
                    }}
                    className={`h-11 rounded-2xl font-medium text-xs sm:text-sm flex items-center justify-center space-x-1.5 border transition-all tap-bounce-sm cursor-pointer ${
                      mode === 'CASH'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200/80'
                    }`}
                  >
                    <CashIcon size={16} strokeWidth={2} />
                    <span>Cash Desk</span>
                  </button>
                </div>
              </div>

              {/* Confirm Button */}
              <div className="pt-1">
                <button
                  type="submit"
                  className="w-full h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-semibold text-sm shadow-xs tap-bounce cursor-pointer flex items-center justify-center space-x-2 transition-transform"
                >
                  <CheckIcon size={18} strokeWidth={2.4} />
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
