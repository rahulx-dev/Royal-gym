import React, { useState } from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { formatRupees, cleanPhoneNumber } from '../utils/format';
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
  const [editPlanFee, setEditPlanFee] = useState(member?.planFee || 500);
  const [editDueAmount, setEditDueAmount] = useState(member?.dueAmount || 0);

  if (!member) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center select-none">
        <p className="text-[#6E6E73] font-bold mb-4">Member not found</p>
        <button
          onClick={onBack}
          className="px-5 py-2.5 rounded-xl bg-[#007AFF] text-white font-bold cursor-pointer tap-bounce"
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
    playTaptic('success');
    updateMember(member.id, {
      fullName: editName.trim(),
      phone: editPhone.trim(),
      planFee: Number(editPlanFee),
      dueAmount: Number(editDueAmount),
      status: Number(editDueAmount) === 0 ? 'PAID' : 'PENDING',
    });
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
    <div className="w-full min-h-screen bg-[#F2F2F7] text-[#1C1C1E] flex flex-col relative select-none">
      {/* Fixed iOS Top Navigation Header */}
      <header className="sticky top-0 w-full z-40 bg-[#F2F2F7]/90 backdrop-blur-xl border-b border-[#E5E5EA]">
        <div className="h-14 px-4 flex items-center justify-between">
          <button
            onClick={() => {
              playTaptic('light');
              onBack();
            }}
            aria-label="Back to Members List"
            className="min-h-[44px] flex items-center text-[#007AFF] hover:opacity-80 active:opacity-60 transition-opacity cursor-pointer tap-bounce"
            type="button"
          >
            <ChevronLeftIcon size={22} strokeWidth={2.8} className="mr-0.5" />
            <span className="text-[17px] font-bold text-[#007AFF]">Members</span>
          </button>

          <span className="text-[11px] font-extrabold text-[#6E6E73] uppercase tracking-wider pr-1">
            MEMBER DETAILS
          </span>
        </div>
      </header>

      {/* Main Content Space (20px horizontal padding) */}
      <main className="flex-1 flex flex-col px-5 pt-3 pb-24">
        {/* Profile & Identity Section */}
        <section className="flex flex-col items-center pt-2 pb-4 text-center">
          {/* Centered Large Avatar */}
          <div className="w-24 h-24 rounded-full bg-[#E8F2FF] flex items-center justify-center select-none shadow-xs border border-blue-100">
            <span className="text-[#007AFF] font-black text-[34px] tracking-tight">
              {member.initials}
            </span>
          </div>

          {/* Member Name (No Truncation) */}
          <h1 className="text-[28px] text-[#1C1C1E] mt-3 tracking-tight font-black leading-tight">
            {member.fullName}
          </h1>

          {/* Phone Number */}
          <p className="text-[15px] text-[#6E6E73] mt-1 font-semibold">
            {member.phone.startsWith('+91') ? member.phone : `+91 ${member.phone}`}
          </p>

          {/* Due Status Pill (High-Contrast WCAG AA Pairs) */}
          {member.dueAmount > 0 ? (
            <div className="mt-3.5 inline-flex items-center px-4 py-1.5 rounded-full bg-[#FFECEB] border border-[#FFD5D2]">
              <span className="text-[13px] text-[#B3261E] font-black">
                • {formatRupees(member.dueAmount)} Due ({member.dueStatusText})
              </span>
            </div>
          ) : (
            <div className="mt-3.5 inline-flex items-center px-4 py-1.5 rounded-full bg-[#EAF5ED] border border-[#CEEAD6]">
              <span className="text-[13px] text-[#1F7A38] font-black">
                • Cleared (No Dues)
              </span>
            </div>
          )}
        </section>

        {/* Quick Action 4 Buttons Row: Call, WhatsApp, Message, Edit */}
        <section className="flex items-center justify-around w-full max-w-sm mx-auto mb-5">
          {/* Call */}
          <a
            onClick={() => playTaptic('light')}
            className="flex flex-col items-center group tap-bounce"
            href={`tel:${cleanPhone}`}
          >
            <div className="w-[52px] h-[52px] rounded-full bg-white shadow-xs flex items-center justify-center text-[#1C1C1E] border border-[#E5E5EA]">
              <PhoneIcon size={20} strokeWidth={2.2} />
            </div>
            <span className="text-[12px] text-[#6E6E73] font-bold mt-1.5">Call</span>
          </a>

          {/* WhatsApp Reminder (Opens in-app sheet!) */}
          <button
            onClick={() => {
              playTaptic('light');
              setShowReminderSheet(true);
            }}
            type="button"
            className="flex flex-col items-center group tap-bounce cursor-pointer"
          >
            <div className="w-[52px] h-[52px] rounded-full bg-white shadow-xs flex items-center justify-center text-[#25D366] border border-[#E5E5EA]">
              <WhatsAppIcon size={22} color="#25D366" />
            </div>
            <span className="text-[12px] text-[#6E6E73] font-bold mt-1.5">WhatsApp</span>
          </button>

          {/* Message */}
          <a
            onClick={() => playTaptic('light')}
            className="flex flex-col items-center group tap-bounce"
            href={`sms:${cleanPhone}`}
          >
            <div className="w-[52px] h-[52px] rounded-full bg-white shadow-xs flex items-center justify-center text-[#1C1C1E] border border-[#E5E5EA]">
              <MessageIcon size={20} strokeWidth={2.2} />
            </div>
            <span className="text-[12px] text-[#6E6E73] font-bold mt-1.5">Message</span>
          </a>

          {/* Edit */}
          <button
            onClick={() => {
              playTaptic('light');
              setEditName(member.fullName);
              setEditPhone(member.phone);
              setEditPlanFee(member.planFee);
              setEditDueAmount(member.dueAmount);
              setIsEditing(true);
            }}
            className="flex flex-col items-center group tap-bounce cursor-pointer"
            type="button"
          >
            <div className="w-[52px] h-[52px] rounded-full bg-white shadow-xs flex items-center justify-center text-[#1C1C1E] border border-[#E5E5EA]">
              <EditIcon size={20} strokeWidth={2.2} />
            </div>
            <span className="text-[12px] text-[#6E6E73] font-bold mt-1.5">Edit</span>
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
            className="w-full h-14 bg-[#007AFF] text-white rounded-2xl text-[17px] font-extrabold shadow-xs active:bg-[#0062CC] transition-colors flex items-center justify-center tap-bounce cursor-pointer"
            type="button"
          >
            {member.dueAmount > 0
              ? `Record Payment (${formatRupees(member.dueAmount)})`
              : `Record Payment (${formatRupees(member.planFee)})`}
          </button>

          {/* Secondary CTA: Send WhatsApp Reminder (Opens Sheet!) */}
          <button
            type="button"
            onClick={() => {
              playTaptic('light');
              setShowReminderSheet(true);
            }}
            className="w-full h-14 bg-white text-[#1C1C1E] rounded-2xl text-[17px] font-bold shadow-xs border border-[#E5E5EA] flex items-center justify-center gap-2 tap-bounce cursor-pointer"
          >
            <WhatsAppIcon size={20} color="#25D366" />
            <span>Send WhatsApp Reminder</span>
          </button>
        </section>

        {/* Membership Details Section */}
        <section className="w-full mb-6">
          <div className="text-[11px] uppercase text-[#6E6E73] tracking-wider mb-2 px-1 font-extrabold">
            MEMBERSHIP DETAILS
          </div>

          <div className="bg-white rounded-[24px] shadow-xs border border-black/[0.04] overflow-hidden flex flex-col">
            {/* Row 1: Member Since */}
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-[15px] text-[#1C1C1E] font-medium">Member Since</span>
              <span className="text-[15px] font-bold text-[#1C1C1E]">
                {member.joinedDate}
              </span>
            </div>
            <div className="h-[1px] bg-[#E5E5EA] mx-4" />

            {/* Row 2: Monthly Plan */}
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-[15px] text-[#1C1C1E] font-medium">{member.plan}</span>
              <span className="text-[15px] font-extrabold text-[#1C1C1E]">
                {formatRupees(member.planFee)} / mo
              </span>
            </div>
            <div className="h-[1px] bg-[#E5E5EA] mx-4" />

            {/* Row 3: Admission Fee */}
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-[15px] text-[#1C1C1E] font-medium">Admission Fee</span>
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-extrabold text-[#1C1C1E]">
                  {formatRupees(member.admissionFee || 800)}
                </span>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#EAF5ED] text-[#1F7A38]">
                  Paid
                </span>
              </div>
            </div>
          </div>

          {/* Skip Month Fee Card */}
          <div className="bg-white rounded-[24px] shadow-xs border border-black/[0.04] p-4 flex items-center justify-between mt-3">
            <div className="flex flex-col pr-3">
              <span className="text-[15px] font-bold text-[#1C1C1E]">Skip Month Fee</span>
              <span className="text-[13px] text-[#6E6E73] font-medium mt-0.5">
                Waives regular fee if absent entire month
              </span>
            </div>
            <button
              onClick={handleApplySkipMonth}
              className="bg-[#E8F2FF] text-[#007AFF] hover:bg-blue-100 px-3.5 py-2 rounded-xl text-[13px] font-bold whitespace-nowrap tap-bounce cursor-pointer shrink-0"
              type="button"
            >
              Apply ₹0
            </button>
          </div>
        </section>

        {/* Payment History Section */}
        <section className="w-full mb-6">
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-[11px] uppercase text-[#6E6E73] tracking-wider font-extrabold">
              PAYMENT HISTORY
            </span>
            <span className="text-[12px] text-[#6E6E73] font-bold">
              {historyList.length} records
            </span>
          </div>

          <div className="bg-white rounded-[24px] shadow-xs border border-black/[0.04] overflow-hidden flex flex-col divide-y divide-[#E5E5EA]">
            {historyList.length === 0 ? (
              <div className="p-6 text-center text-[#6E6E73] text-sm font-medium">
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
                        gymName: 'Kumar Fitness Gym',
                      });
                    }
                  }}
                  className={`flex items-center justify-between px-4 py-3.5 transition-colors tap-bounce ${
                    record.receiptNumber ? 'hover:bg-gray-50 active:bg-gray-100 cursor-pointer' : ''
                  }`}
                >
                  <div className="flex flex-col min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-bold text-[#1C1C1E]">
                        {record.monthYear}
                      </span>
                      {record.status === 'Cleared' && (
                        <span className="px-2 py-0.5 rounded-md bg-[#EAF5ED] text-[#1F7A38] text-[11px] font-bold">
                          Cleared
                        </span>
                      )}
                      {record.status === 'Partial' && (
                        <span className="px-2 py-0.5 rounded-md bg-[#FFECEB] text-[#B3261E] text-[11px] font-bold">
                          Partial
                        </span>
                      )}
                      {record.status === 'Waived' && (
                        <span className="px-2 py-0.5 rounded-md bg-[#F2F2F7] text-[#48484A] text-[11px] font-bold border border-[#E5E5EA]">
                          Waived
                        </span>
                      )}
                    </div>
                    <span className="text-[13px] text-[#6E6E73] font-medium mt-0.5">
                      {record.details}
                      {record.receiptNumber && (
                        <span className="font-mono text-[#007AFF] font-bold ml-1">
                          • {record.receiptNumber}
                        </span>
                      )}
                    </span>
                  </div>
                  <span className="text-[16px] font-black text-[#1C1C1E] shrink-0 text-right">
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
            className="w-full py-3.5 rounded-2xl bg-white border border-[#FFD5D2] text-[#B3261E] font-bold text-[15px] shadow-xs hover:bg-[#FFECEB] flex items-center justify-center space-x-2 tap-bounce cursor-pointer"
          >
            <TrashIcon size={18} strokeWidth={2.2} />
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
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-xs">
          <div className="w-full max-w-[420px] bg-white rounded-t-[32px] p-5 shadow-2xl ios-sheet-enter">
            <div className="w-10 h-1.5 rounded-full bg-slate-300 mx-auto mb-3" />
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E5EA]">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="text-sm font-bold text-[#6E6E73] min-h-[44px] flex items-center"
              >
                Cancel
              </button>
              <h3 className="text-base font-black text-[#1C1C1E]">Edit Member</h3>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="text-sm font-black text-[#007AFF] min-h-[44px] flex items-center"
              >
                Save
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 pt-4">
              <div>
                <label className="text-[11px] font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-sm font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-sm font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                    Plan Fee (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editPlanFee}
                    onChange={(e) => setEditPlanFee(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-sm font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-[#6E6E73] uppercase tracking-wider block mb-1">
                    Pending Due (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editDueAmount}
                    onChange={(e) => setEditDueAmount(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F2F2F7] border border-[#E5E5EA] text-sm font-semibold text-[#1C1C1E] focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-xl bg-[#007AFF] text-white font-extrabold text-[15px] shadow-xs active:scale-[0.98] transition-transform tap-bounce mt-2"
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
