import React, { useState } from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { formatRupees, validateIndianPhone } from '../utils/format';
import { UpiIcon, CashIcon, CheckIcon } from './Icons';

interface AddMemberSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AddMemberSheet: React.FC<AddMemberSheetProps> = ({ isOpen, onClose }) => {
  const { addMember, settings } = useGym();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [plan, setPlan] = useState<'Monthly Plan' | 'Quarterly Plan'>('Monthly Plan');
  const [planFee, setPlanFee] = useState<number>(settings.monthlyFee || 500);
  const [admissionFee, setAdmissionFee] = useState<number>(settings.admissionFee || 800);
  const [isPaidNow, setIsPaidNow] = useState(true);
  const [paymentMode, setPaymentMode] = useState<'UPI' | 'CASH'>('UPI');

  if (!isOpen) return null;

  const handlePhoneChange = (val: string) => {
    setPhone(val);
    if (phoneError) setPhoneError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;

    // Validate phone number (Optional: can be blank, but if entered must be 10 digits starting with 6,7,8,9)
    const phoneCheck = validateIndianPhone(phone);
    if (!phoneCheck.isValid) {
      setPhoneError(phoneCheck.error || 'Must be a 10-digit number starting with 6, 7, 8, or 9.');
      playTaptic('light');
      return;
    }

    playTaptic('success');
    addMember({
      fullName: fullName.trim(),
      phone: phoneCheck.normalized,
      plan,
      planFee,
      admissionFee,
      isPaidNow,
      paymentMode,
    });

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs select-none p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col max-h-[92vh] sm:max-h-[85vh] shadow-2xl ios-sheet-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab Handle (Mobile only) */}
        <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mt-2.5 mb-1 sm:hidden" />

        {/* Header */}
        <div className="px-5 py-3 flex items-center justify-between border-b border-slate-100">
          <button
            onClick={() => {
              playTaptic('light');
              onClose();
            }}
            type="button"
            className="text-sm font-medium text-slate-500 min-h-[44px] flex items-center tap-bounce-sm cursor-pointer"
          >
            Cancel
          </button>
          <h3 className="text-base font-semibold text-slate-900">Add Member</h3>
          <button
            onClick={handleSubmit}
            type="button"
            className="text-sm font-semibold text-blue-600 min-h-[44px] flex items-center tap-bounce-sm cursor-pointer"
          >
            Done
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto no-scrollbar">
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-100/90 text-sm font-normal text-slate-900 focus:outline-none focus:ring-1.5 focus:ring-blue-500"
              placeholder="e.g. Rahul Sharma"
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Contact Number (Optional)
              </label>
              <span className="text-[11px] text-slate-400">Optional</span>
            </div>
            <input
              type="tel"
              value={phone}
              onChange={(e) => handlePhoneChange(e.target.value)}
              className={`w-full px-3.5 py-2.5 rounded-2xl bg-slate-100/90 text-sm font-normal text-slate-900 focus:outline-none focus:ring-1.5 ${
                phoneError ? 'ring-1.5 ring-rose-500 bg-rose-50/30' : 'focus:ring-blue-500'
              }`}
              placeholder="e.g. 98260 12345 (10 digits starting with 6-9)"
            />
            {phoneError ? (
              <p className="text-xs text-rose-500 font-medium mt-1">{phoneError}</p>
            ) : (
              <p className="text-[11px] text-slate-400 mt-1">
                Leave blank if no phone, or 10 digits starting with 6, 7, 8, or 9.
              </p>
            )}
          </div>

          {/* Membership Plan Selection */}
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">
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
                className={`py-2.5 rounded-2xl font-medium text-xs sm:text-sm border transition-all tap-bounce cursor-pointer ${
                  plan === 'Monthly Plan'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200/80'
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
                className={`py-2.5 rounded-2xl font-medium text-xs sm:text-sm border transition-all tap-bounce cursor-pointer ${
                  plan === 'Quarterly Plan'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200/80'
                }`}
              >
                Quarterly ({formatRupees(settings.quarterlyFee || 1400)})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                Plan Fee (₹)
              </label>
              <input
                type="number"
                min="1"
                required
                value={planFee}
                onChange={(e) => setPlanFee(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-100/90 text-sm font-normal text-slate-900 focus:outline-none focus:ring-1.5 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                Admission Fee (₹)
              </label>
              <input
                type="number"
                min="0"
                required
                value={admissionFee}
                onChange={(e) => setAdmissionFee(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-100/90 text-sm font-normal text-slate-900 focus:outline-none focus:ring-1.5 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Paying Today Switch */}
          <div className="bg-slate-50/80 rounded-2xl p-3 border border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-sm font-medium text-slate-800 block">
                  Paying Today ({formatRupees(planFee)})
                </span>
                <span className="text-xs text-slate-400 font-normal">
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
                className={`w-[44px] h-[26px] rounded-full transition-colors relative p-0.5 shrink-0 ${
                  isPaidNow ? 'bg-emerald-500' : 'bg-slate-200'
                }`}
              >
                <div
                  className={`w-[22px] h-[22px] rounded-full bg-white shadow-sm transition-transform ${
                    isPaidNow ? 'translate-x-[18px]' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {isPaidNow && (
              <div className="pt-2 border-t border-slate-200/60">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playTaptic('light');
                      setPaymentMode('UPI');
                    }}
                    className={`py-1.5 rounded-xl text-xs font-medium flex items-center justify-center space-x-1 transition-colors cursor-pointer ${
                      paymentMode === 'UPI'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white text-slate-700 border border-slate-200/80'
                    }`}
                  >
                    <UpiIcon size={14} strokeWidth={2} />
                    <span>UPI</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playTaptic('light');
                      setPaymentMode('CASH');
                    }}
                    className={`py-1.5 rounded-xl text-xs font-medium flex items-center justify-center space-x-1 transition-colors cursor-pointer ${
                      paymentMode === 'CASH'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white text-slate-700 border border-slate-200/80'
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
            className="w-full h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-xs btn-primary-interactive cursor-pointer flex items-center justify-center space-x-2"
          >
            <CheckIcon size={18} strokeWidth={2.4} />
            <span>Save Member Admission</span>
          </button>
        </form>
      </div>
    </div>
  );
};
