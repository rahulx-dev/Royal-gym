import React, { useState } from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { formatRupees, cleanPhoneNumber, validateIndianPhone } from '../utils/format';
import { PaymentReceipt } from '../types';
import {
  ChevronLeftIcon,
  PhoneIcon,
  MessageIcon,
  EditIcon,
  TrashIcon,
  WhatsAppIcon,
} from './Icons';
import { WhatsAppReminderSheet } from './WhatsAppReminderSheet';
import { ReceiptSheet } from './ReceiptSheet';

interface MemberInspectionViewProps {
  memberId: string;
  onBack: () => void;
  onOpenRecord: (memberId: string) => void;
}

export const MemberInspectionView: React.FC<MemberInspectionViewProps> = ({
  memberId,
  onBack,
  onOpenRecord,
}) => {
  const {
    members,
    settings,
    waiveMemberDue,
    updateMember,
    deleteMember,
  } = useGym();

  const [isEditing, setIsEditing] = useState(false);
  const [showReminderSheet, setShowReminderSheet] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentReceipt | null>(null);

  const member = members.find((m) => m.id === memberId);

  const [editName, setEditName] = useState(member?.fullName || '');
  const [editPhone, setEditPhone] = useState(member?.phone || '');
  const [editPhoneError, setEditPhoneError] = useState<string | null>(null);
  const [editPlanFee, setEditPlanFee] = useState(member?.planFee || 500);
  const [editDueAmount, setEditDueAmount] = useState(member?.dueAmount || 0);

  if (!member) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center select-none">
        <p className="text-slate-500 font-medium mb-4">Member not found</p>
        <button
          onClick={onBack}
          className="px-5 py-2.5 rounded-xl bg-blue-600 text-white font-medium cursor-pointer tap-bounce"
        >
          Back to Members
        </button>
      </div>
    );
  }

  const cleanPhone = cleanPhoneNumber(member.phone);

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;

    // Validate phone number: Optional, but if entered must be 10 digits starting with 6,7,8,9
    const phoneCheck = validateIndianPhone(editPhone);
    if (!phoneCheck.isValid) {
      setEditPhoneError(phoneCheck.error || 'Must be a 10-digit number starting with 6, 7, 8, or 9.');
      playTaptic('light');
      return;
    }

    playTaptic('success');
    updateMember(member.id, {
      fullName: editName.trim(),
      phone: phoneCheck.normalized,
      planFee: Number(editPlanFee),
      dueAmount: Number(editDueAmount),
      status: Number(editDueAmount) === 0 ? 'PAID' : 'PENDING',
    });
    setEditPhoneError(null);
    setIsEditing(false);
  };

  const handleApplySkipMonth = () => {
    playTaptic('medium');
    if (member.dueAmount === 0) {
      alert('Member has no pending dues to waive.');
      return;
    }
    if (window.confirm(`Waive this month fee for ${member.fullName}? (Record as Waived ₹0)`)) {
      playTaptic('success');
      waiveMemberDue(member.id, 'Absent full month fee waived');
    }
  };

  const handleDeleteMember = () => {
    playTaptic('medium');
    if (window.confirm(`Are you sure you want to remove ${member.fullName}? You can Undo this action.`)) {
      playTaptic('success');
      deleteMember(member.id);
      onBack();
    }
  };

  const historyList = member.history || [];

  return (
    <div className="w-full min-h-screen bg-[#F8F9FA] text-slate-800 flex flex-col relative select-none">
      {/* Fixed iOS Top Navigation Header */}
      <header className="sticky top-0 w-full z-40 bg-white/90 backdrop-blur-xl border-b border-slate-100">
        <div className="h-14 px-4 sm:px-6 flex items-center justify-between">
          <button
            onClick={() => {
              playTaptic('light');
              onBack();
            }}
            aria-label="Back to Members List"
            className="min-h-[44px] flex items-center text-blue-600 hover:opacity-80 active:opacity-60 transition-opacity cursor-pointer tap-bounce"
            type="button"
          >
            <ChevronLeftIcon size={20} strokeWidth={2.2} className="mr-0.5" />
            <span className="text-[15px] sm:text-[16px] font-medium text-blue-600">Members</span>
          </button>

          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider pr-1">
            MEMBER DETAILS
          </span>
        </div>
      </header>

      {/* Main Content Space */}
      <main className="flex-1 flex flex-col px-5 sm:px-7 pt-4 pb-20">
        {/* Profile & Identity Section */}
        <section className="flex flex-col items-center pt-2 pb-5 text-center">
          {/* Centered Avatar */}
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center select-none shadow-xs border border-blue-100">
            <span className="font-bold text-[26px] sm:text-[30px] tracking-tight">
              {member.initials}
            </span>
          </div>

          {/* Member Name */}
          <h1 className="text-[24px] sm:text-[28px] text-slate-900 mt-3 tracking-tight font-bold leading-tight">
            {member.fullName}
          </h1>

          {/* Phone Number */}
          <p className="text-[14px] text-slate-500 mt-1 font-normal">
            {member.phone
              ? member.phone.startsWith('+91')
                ? member.phone
                : `+91 ${member.phone}`
              : 'No phone number'}
          </p>

          {/* Due Status Pill */}
          {member.dueAmount > 0 ? (
            <div className="mt-3 inline-flex items-center px-3.5 py-1 rounded-full bg-rose-50 border border-rose-100">
              <span className="text-xs sm:text-[13px] text-rose-600 font-medium">
                • {formatRupees(member.dueAmount)} Due ({member.dueStatusText})
              </span>
            </div>
          ) : (
            <div className="mt-3 inline-flex items-center px-3.5 py-1 rounded-full bg-emerald-50 border border-emerald-100">
              <span className="text-xs sm:text-[13px] text-emerald-600 font-medium">
                • Cleared (No Dues)
              </span>
            </div>
          )}
        </section>

        {/* Quick Action 4 Buttons Row: Call, WhatsApp, Message, Edit */}
        <section className="flex items-center justify-around w-full max-w-sm mx-auto mb-6">
          {/* Call */}
          {cleanPhone ? (
            <a
              onClick={() => playTaptic('light')}
              className="flex flex-col items-center group btn-icon-interactive cursor-pointer"
              href={`tel:${cleanPhone}`}
            >
              <div className="w-12 h-12 rounded-full bg-white card-shadow flex items-center justify-center text-slate-700 border border-slate-100">
                <PhoneIcon size={18} strokeWidth={1.8} />
              </div>
              <span className="text-[11px] text-slate-500 font-medium mt-1.5">Call</span>
            </a>
          ) : (
            <button
              onClick={() => alert('No phone number recorded for this member.')}
              type="button"
              className="flex flex-col items-center group opacity-40 cursor-not-allowed"
            >
              <div className="w-12 h-12 rounded-full bg-white card-shadow flex items-center justify-center text-slate-400 border border-slate-100">
                <PhoneIcon size={18} strokeWidth={1.8} />
              </div>
              <span className="text-[11px] text-slate-400 font-medium mt-1.5">No Call</span>
            </button>
          )}

          {/* WhatsApp Reminder (Opens in-app sheet) */}
          <button
            onClick={() => {
              playTaptic('light');
              setShowReminderSheet(true);
            }}
            type="button"
            className="flex flex-col items-center group btn-icon-interactive cursor-pointer"
          >
            <div className="w-12 h-12 rounded-full bg-white card-shadow flex items-center justify-center text-emerald-600 border border-slate-100">
              <WhatsAppIcon size={20} color="#059669" />
            </div>
            <span className="text-[11px] text-slate-500 font-medium mt-1.5">WhatsApp</span>
          </button>

          {/* Message */}
          {cleanPhone ? (
            <a
              onClick={() => playTaptic('light')}
              className="flex flex-col items-center group btn-icon-interactive cursor-pointer"
              href={`sms:${cleanPhone}`}
            >
              <div className="w-12 h-12 rounded-full bg-white card-shadow flex items-center justify-center text-slate-700 border border-slate-100">
                <MessageIcon size={18} strokeWidth={1.8} />
              </div>
              <span className="text-[11px] text-slate-500 font-medium mt-1.5">Message</span>
            </a>
          ) : (
            <button
              onClick={() => alert('No phone number recorded for this member.')}
              type="button"
              className="flex flex-col items-center group opacity-40 cursor-not-allowed"
            >
              <div className="w-12 h-12 rounded-full bg-white card-shadow flex items-center justify-center text-slate-400 border border-slate-100">
                <MessageIcon size={18} strokeWidth={1.8} />
              </div>
              <span className="text-[11px] text-slate-400 font-medium mt-1.5">No SMS</span>
            </button>
          )}

          {/* Edit */}
          <button
            onClick={() => {
              playTaptic('light');
              setEditName(member.fullName);
              setEditPhone(member.phone);
              setEditPhoneError(null);
              setEditPlanFee(member.planFee);
              setEditDueAmount(member.dueAmount);
              setIsEditing(true);
            }}
            className="flex flex-col items-center group btn-icon-interactive cursor-pointer"
            type="button"
          >
            <div className="w-12 h-12 rounded-full bg-white card-shadow flex items-center justify-center text-slate-700 border border-slate-100">
              <EditIcon size={18} strokeWidth={1.8} />
            </div>
            <span className="text-[11px] text-slate-500 font-medium mt-1.5">Edit</span>
          </button>
        </section>

        {/* Primary & Secondary CTA Buttons */}
        <section className="flex flex-col gap-2.5 w-full mb-6">
          {/* Primary CTA */}
          <button
            onClick={() => {
              playTaptic('medium');
              onOpenRecord(member.id);
            }}
            className="w-full h-13 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-[15px] sm:text-[16px] font-semibold shadow-xs transition-colors flex items-center justify-center tap-bounce cursor-pointer"
            type="button"
          >
            {member.dueAmount > 0
              ? `Record Payment (${formatRupees(member.dueAmount)})`
              : `Record Payment (${formatRupees(member.planFee)})`}
          </button>

          {/* Secondary CTA: Send WhatsApp Reminder */}
          <button
            type="button"
            onClick={() => {
              playTaptic('light');
              setShowReminderSheet(true);
            }}
            className="w-full h-12 bg-white text-slate-700 rounded-2xl text-[14px] sm:text-[15px] font-medium card-shadow border border-slate-200/80 flex items-center justify-center gap-2 tap-bounce cursor-pointer"
          >
            <WhatsAppIcon size={18} color="#059669" />
            <span>Send WhatsApp Reminder</span>
          </button>
        </section>

        {/* Membership Details Section */}
        <section className="w-full mb-6">
          <div className="text-[11px] uppercase text-slate-400 tracking-wider mb-2 px-1 font-semibold">
            MEMBERSHIP DETAILS
          </div>

          <div className="bg-white rounded-3xl card-shadow border border-slate-100 overflow-hidden flex flex-col">
            {/* Row 1: Member Since */}
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5">
              <span className="text-sm text-slate-600 font-normal">Member Since</span>
              <span className="text-sm font-semibold text-slate-800">
                {member.joinedDate}
              </span>
            </div>
            <div className="h-[1px] bg-slate-100 mx-4" />

            {/* Row 2: Monthly Plan */}
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5">
              <span className="text-sm text-slate-600 font-normal">{member.plan}</span>
              <span className="text-sm font-semibold text-slate-800">
                {formatRupees(member.planFee)} / mo
              </span>
            </div>
            <div className="h-[1px] bg-slate-100 mx-4" />

            {/* Row 3: Admission Fee */}
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5">
              <span className="text-sm text-slate-600 font-normal">Admission Fee</span>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-800">
                  {formatRupees(member.admissionFee || 800)}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-600">
                  Paid
                </span>
              </div>
            </div>
          </div>

          {/* Skip Month Fee Card */}
          <div className="bg-white rounded-2xl card-shadow border border-slate-100 p-4 flex items-center justify-between mt-3">
            <div className="flex flex-col pr-3">
              <span className="text-[14px] sm:text-[15px] font-semibold text-slate-800">Skip Month Fee</span>
              <span className="text-xs text-slate-400 font-normal mt-0.5">
                Waives regular fee if absent entire month
              </span>
            </div>
            <button
              onClick={handleApplySkipMonth}
              className="bg-blue-50 text-blue-600 hover:bg-blue-100 px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap tap-bounce cursor-pointer shrink-0"
              type="button"
            >
              Apply ₹0
            </button>
          </div>
        </section>

        {/* Payment History Section */}
        <section className="w-full mb-6">
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-[11px] uppercase text-slate-400 tracking-wider font-semibold">
              PAYMENT HISTORY
            </span>
            <span className="text-xs text-slate-400 font-normal">
              {historyList.length} records
            </span>
          </div>

          <div className="bg-white rounded-3xl card-shadow border border-slate-100 overflow-hidden flex flex-col divide-y divide-slate-100">
            {historyList.length === 0 ? (
              <div className="p-6 text-center text-slate-400 text-sm font-normal">
                No past transactions recorded yet.
              </div>
            ) : (
              historyList.map((record) => (
                <div
                  key={record.id}
                  onClick={() => {
                    playTaptic('light');
                    if (record.receiptNumber) {
                      setSelectedReceipt({
                        receiptNumber: record.receiptNumber,
                        memberId: member.id,
                        memberName: member.fullName,
                        memberPhone: member.phone,
                        amount: record.amount,
                        mode: record.details.includes('Cash') ? 'CASH' : 'UPI',
                        date: record.date,
                        time: '10:00 AM',
                        remainingDue: record.status === 'Partial' ? 200 : 0,
                        gymName: settings.gymName || 'Royal Gym',
                      });
                    }
                  }}
                  className={`flex items-center justify-between px-4 sm:px-5 py-3.5 transition-colors tap-bounce ${
                    record.receiptNumber ? 'hover:bg-slate-50/70 active:bg-slate-100/70 cursor-pointer' : ''
                  }`}
                >
                  <div className="flex flex-col min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] sm:text-[15px] font-semibold text-slate-800">
                        {record.monthYear}
                      </span>
                      {record.status === 'Cleared' && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-600 text-[11px] font-medium">
                          Cleared
                        </span>
                      )}
                      {record.status === 'Partial' && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-600 text-[11px] font-medium">
                          Partial
                        </span>
                      )}
                      {record.status === 'Waived' && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">
                          Waived
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-400 font-normal mt-0.5">
                      {record.details}
                      {record.receiptNumber && (
                        <span className="font-mono text-blue-600 font-medium ml-1">
                          • {record.receiptNumber}
                        </span>
                      )}
                    </span>
                  </div>
                  <span className="text-[15px] font-semibold text-slate-900 shrink-0 text-right">
                    {formatRupees(record.amount)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Delete Member Button */}
        <section className="w-full pt-1">
          <button
            onClick={handleDeleteMember}
            type="button"
            className="w-full py-3 rounded-2xl bg-white border border-rose-200/80 text-rose-600 font-medium text-sm shadow-xs hover:bg-rose-50/50 flex items-center justify-center space-x-2 tap-bounce cursor-pointer"
          >
            <TrashIcon size={16} strokeWidth={2} />
            <span>Remove Member</span>
          </button>
        </section>
      </main>

      {/* In-App WhatsApp Reminder Bottom Sheet */}
      <WhatsAppReminderSheet
        member={showReminderSheet ? member : null}
        onClose={() => setShowReminderSheet(false)}
      />

      {/* Historical Receipt Bottom Sheet */}
      <ReceiptSheet
        transaction={selectedReceipt}
        onClose={() => setSelectedReceipt(null)}
      />

      {/* Edit Member Bottom Sheet Modal */}
      {isEditing && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs">
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl ios-sheet-enter">
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mb-3 sm:hidden" />
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="text-sm font-medium text-slate-500 min-h-[44px] flex items-center cursor-pointer"
              >
                Cancel
              </button>
              <h3 className="text-base font-semibold text-slate-900">Edit Member</h3>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="text-sm font-semibold text-blue-600 min-h-[44px] flex items-center cursor-pointer"
              >
                Save
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 pt-4">
              <div>
                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 text-sm font-normal text-slate-900 focus:outline-none focus:ring-1.5 focus:ring-blue-500 focus:bg-white"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Phone Number (Optional)
                  </label>
                  <span className="text-[11px] text-slate-400">Optional</span>
                </div>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => {
                    setEditPhone(e.target.value);
                    if (editPhoneError) setEditPhoneError(null);
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 text-sm font-normal text-slate-900 focus:outline-none focus:ring-1.5 focus:bg-white ${
                    editPhoneError ? 'ring-1.5 ring-rose-500 bg-rose-50/30' : 'focus:ring-blue-500'
                  }`}
                  placeholder="e.g. 98260 12345 (10 digits starting with 6-9)"
                />
                {editPhoneError ? (
                  <p className="text-xs text-rose-500 font-medium mt-1">{editPhoneError}</p>
                ) : (
                  <p className="text-[11px] text-slate-400 mt-1">
                    Leave blank if no phone, or 10 digits starting with 6, 7, 8, or 9.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">
                    Plan Fee (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editPlanFee}
                    onChange={(e) => setEditPlanFee(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 text-sm font-normal text-slate-900 focus:outline-none focus:ring-1.5 focus:ring-blue-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1">
                    Pending Due (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editDueAmount}
                    onChange={(e) => setEditDueAmount(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100/90 text-sm font-normal text-slate-900 focus:outline-none focus:ring-1.5 focus:ring-blue-500 focus:bg-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-blue-600 text-white font-semibold text-sm shadow-xs active:scale-[0.98] transition-transform tap-bounce mt-2 cursor-pointer"
              >
                Save Changes
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
