import React, { useState } from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { formatRupees } from '../utils/format';
import { UpiIcon, CashIcon, CheckIcon } from './Icons';

interface AddMemberSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AddMemberSheet: React.FC<AddMemberSheetProps> = ({ isOpen, onClose }) => {
  const { addMember, settings } = useGym();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [plan, setPlan] = useState<'Monthly Plan' | 'Quarterly Plan'>('Monthly Plan');
  const [planFee, setPlanFee] = useState<number>(settings.monthlyFee || 500);
  const [admissionFee, setAdmissionFee] = useState<number>(settings.admissionFee || 800);
  const [isPaidNow, setIsPaidNow] = useState(true);
  const [paymentMode, setPaymentMode] = useState<'UPI' | 'CASH'>('UPI');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) return;

    playTaptic('success');
    addMember({
      fullName: fullName.trim(),
      phone: phone.trim(),
      plan,
      planFee,
      admissionFee,
      isPaidNow,
      paymentMode,
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-xs select-none">
      <div className="w-full max-w-[420px] bg-white rounded-t-[32px] overflow-hidden flex flex-col max-h-[90vh] shadow-2xl ios-sheet-enter">
        {/* Grab Handle */}
        <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mt-2.5 mb-1" />

        {/* Header */}
        <div className="px-5 py-3 flex items-center justify-between border-b border-[#E5E5EA]">
          <button
            onClick={() => {
              playTaptic('light');
              onClose();
            }}
            type="button"
            className="text-[15px] font-semibold text-[#6E6E73] min-h-[44px] flex items-center"
          >
            Cancel
          </button>
          <h3 className="text-[17px] font-bold text-[#1C1C1E]">Add Member</h3>
          <button
            onClick={handleSubmit}
            type="button"
            className="text-[15px] font-bold text-[#007AFF] min-h-[44px] flex items-center"
          >
            Done
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto no-scrollbar">
          <div>
            <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-[#F2F2F7] border border-[#E5E5EA] text-[15px] font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
              Contact Number *
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-[#F2F2F7] border border-[#E5E5EA] text-[15px] font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
            />
          </div>

          {/* Membership Plan Selection */}
          <div>
            <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
              Membership Plan
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  playTaptic('light');
                  setPlan('Monthly Plan');
                  setPlanFee(settings.monthlyFee || 500);
                }}
                className={`py-3 rounded-2xl font-semibold text-sm border transition-all tap-bounce cursor-pointer ${
                  plan === 'Monthly Plan'
                    ? 'bg-[#007AFF] text-white border-[#007AFF] shadow-xs'
                    : 'bg-[#F2F2F7] text-[#1C1C1E] border-[#E5E5EA]'
                }`}
              >
                Monthly ({formatRupees(settings.monthlyFee || 500)})
              </button>

              <button
                type="button"
                onClick={() => {
                  playTaptic('light');
                  setPlan('Quarterly Plan');
                  setPlanFee(settings.quarterlyFee || 1400);
                }}
                className={`py-3 rounded-2xl font-semibold text-sm border transition-all tap-bounce cursor-pointer ${
                  plan === 'Quarterly Plan'
                    ? 'bg-[#007AFF] text-white border-[#007AFF] shadow-xs'
                    : 'bg-[#F2F2F7] text-[#1C1C1E] border-[#E5E5EA]'
                }`}
              >
                Quarterly ({formatRupees(settings.quarterlyFee || 1400)})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                Plan Fee (₹)
              </label>
              <input
                type="number"
                min="1"
                required
                value={planFee}
                onChange={(e) => setPlanFee(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-sm font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                Admission Fee (₹)
              </label>
              <input
                type="number"
                min="0"
                required
                value={admissionFee}
                onChange={(e) => setAdmissionFee(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-sm font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
              />
            </div>
          </div>

          {/* Paying Today Switch */}
          <div className="bg-[#F2F2F7] rounded-2xl p-3.5 border border-[#E5E5EA] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[15px] font-semibold text-[#1C1C1E] block">
                  Paying Today ({formatRupees(planFee)})
                </span>
                <span className="text-xs text-[#6E6E73]">
                  {isPaidNow ? 'Issues payment receipt now' : 'Marks fee as pending due'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  playTaptic('light');
                  setIsPaidNow(!isPaidNow);
                }}
                aria-label="Toggle Payment Today"
                className={`w-[48px] h-[28px] rounded-full transition-colors relative p-0.5 shrink-0 ${
                  isPaidNow ? 'bg-[#34C759]' : 'bg-[#E5E5EA]'
                }`}
              >
                <div
                  className={`w-[24px] h-[24px] rounded-full bg-white shadow-md transition-transform ${
                    isPaidNow ? 'translate-x-[20px]' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {isPaidNow && (
              <div className="pt-2 border-t border-[#E5E5EA]">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playTaptic('light');
                      setPaymentMode('UPI');
                    }}
                    className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer ${
                      paymentMode === 'UPI'
                        ? 'bg-[#007AFF] text-white shadow-xs'
                        : 'bg-white text-[#1C1C1E] border border-[#E5E5EA]'
                    }`}
                  >
                    <UpiIcon size={14} strokeWidth={2} />
                    <span>UPI Digital</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playTaptic('light');
                      setPaymentMode('CASH');
                    }}
                    className={`py-2 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer ${
                      paymentMode === 'CASH'
                        ? 'bg-[#007AFF] text-white shadow-xs'
                        : 'bg-white text-[#1C1C1E] border border-[#E5E5EA]'
                    }`}
                  >
                    <CashIcon size={14} strokeWidth={2} />
                    <span>Cash Desk</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full h-14 rounded-2xl bg-[#007AFF] hover:bg-[#0062CC] text-white font-semibold text-[16px] shadow-xs tap-bounce cursor-pointer flex items-center justify-center space-x-2"
          >
            <CheckIcon size={20} strokeWidth={2.6} />
            <span>Save Member Admission</span>
          </button>
        </form>
      </div>
    </div>
  );
};
