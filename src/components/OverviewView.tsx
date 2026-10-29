import React, { useState } from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { formatRupees } from '../utils/format';
import { Member } from '../types';
import {
  PlusIcon,
  CashIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  SettingsIcon,
  WhatsAppIcon,
} from './Icons';
import { WhatsAppReminderSheet } from './WhatsAppReminderSheet';

interface OverviewViewProps {
  onOpenRecord: () => void;
  onOpenAdd: () => void;
  onOpenMemberDetail: (memberId: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  onOpenRecord,
  onOpenAdd,
  onOpenMemberDetail,
}) => {
  const {
    members,
    stats,
    settings,
    markMemberPaid,
    setActiveTab,
  } = useGym();

  const [reminderMember, setReminderMember] = useState<Member | null>(null);

  const pendingMembers = members.filter((m) => m.dueAmount > 0);

  const handleQuickMarkPaid = (e: React.MouseEvent, memberId: string) => {
    e.stopPropagation();
    playTaptic('success');
    markMemberPaid(memberId, 'UPI');
  };

  const handleOpenReminder = (e: React.MouseEvent, member: Member) => {
    e.stopPropagation();
    playTaptic('light');
    setReminderMember(member);
  };

  return (
    <div className="w-full flex flex-col pt-3 select-none">
      {/* Screen Top Header (20px left padding) */}
      <header className="px-5 pt-2 pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <h1 className="text-[32px] font-bold tracking-tight text-[#1C1C1E]">
              Overview
            </h1>
            {/* Location Pill */}
            <div className="flex items-center space-x-1.5 bg-[#EEF2F6] px-2.5 py-1 rounded-full text-xs font-semibold text-[#1C1C1E]">
              <span className="w-2 h-2 rounded-full bg-[#34C759]" />
              <span>{settings.location.split('•')[0].trim() || 'Indore'}</span>
            </div>
          </div>

          {/* Profile / Settings Button */}
          <button
            onClick={() => {
              playTaptic('light');
              setActiveTab('settings');
            }}
            aria-label="Gym Settings"
            className="w-10 h-10 rounded-full bg-[#E5F0FF] flex items-center justify-center text-[#007AFF] tap-bounce cursor-pointer shadow-xs"
            type="button"
          >
            <SettingsIcon size={20} strokeWidth={2} />
          </button>
        </div>
      </header>

      {/* Main Content (20px horizontal padding, 16px vertical gap) */}
      <div className="px-5 space-y-4 pt-1">
        {/* Clean Original Stitch Metrics Overview Card */}
        <section className="bg-white rounded-3xl p-5 card-shadow border border-[#F1F5F9] space-y-3">
          {/* Card Top: Month & Settlement % Pill */}
          <div className="flex justify-between items-center mb-2">
            <span className="text-[12px] font-bold tracking-wider text-[#6E6E73] uppercase">
              OCTOBER OVERVIEW
            </span>
            <div className="flex items-center space-x-1 bg-[#E8F4FD] text-[#007AFF] px-2.5 py-0.5 rounded-full text-xs font-bold">
              <span>{stats.settlementRatio}% Settled</span>
            </div>
          </div>

          {/* Metric Numbers */}
          <div className="grid grid-cols-2 gap-4 items-baseline">
            {/* Collected Column */}
            <div>
              <span className="text-sm font-medium text-[#6E6E73]">Collected</span>
              <div className="text-[32px] font-black tracking-tight text-[#1C1C1E] leading-tight mt-0.5">
                {formatRupees(stats.totalCollected)}
              </div>
              <div className="flex items-center space-x-1 text-[#1F7A38] text-[13px] font-bold mt-1">
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#EAF5ED]">
                  +12% vs last mo
                </span>
              </div>
            </div>

            {/* Pending Column */}
            <div className="text-right">
              <span className="text-sm font-medium text-[#6E6E73]">Pending</span>
              <div className="text-[32px] font-black tracking-tight text-[#1C1C1E] leading-tight mt-0.5">
                {formatRupees(stats.totalPending)}
              </div>
              <div className="flex items-center justify-end space-x-1.5 text-[#B3261E] text-[13px] font-bold mt-1">
                <span className="w-2 h-2 rounded-full bg-[#FF3B30] inline-block" />
                <span>{stats.pendingCount} dues pending</span>
              </div>
            </div>
          </div>

          {/* Clean Single Blue Progress Bar */}
          <div className="w-full bg-[#E5E5EA] h-2.5 rounded-full overflow-hidden mt-5 mb-3 flex">
            <div
              className="bg-[#007AFF] h-full rounded-full transition-all duration-300"
              style={{ width: `${stats.settlementRatio}%` }}
            />
          </div>

          {/* Stats Breakdown Row (Active • Paid • Pending) */}
          <div className="flex justify-center items-center space-x-3 text-[13.5px] font-medium text-[#1C1C1E]">
            <div>
              <strong className="text-[#007AFF] font-bold">{stats.activeCount}</strong> Active
            </div>
            <span className="text-[#E5E5EA]">•</span>
            <div className="flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-[#34C759] inline-block" />
              <span>
                <strong className="text-[#1C1C1E] font-bold">{stats.paidCount}</strong> paid
              </span>
            </div>
            <span className="text-[#E5E5EA]">•</span>
            <div className="flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-[#FF3B30] inline-block" />
              <span>
                <strong className="text-[#1C1C1E] font-bold">{stats.pendingCount}</strong> pending
              </span>
            </div>
          </div>
        </section>

        {/* Action Buttons: Record Payment & Add Member */}
        <section className="grid grid-cols-2 gap-3">
          <button
            onClick={() => {
              playTaptic('medium');
              onOpenRecord();
            }}
            className="flex items-center justify-center space-x-2 bg-[#007AFF] hover:bg-[#0062CC] active:scale-[0.98] transition-all text-white font-bold py-3.5 px-4 rounded-2xl shadow-xs text-base tap-bounce cursor-pointer"
            type="button"
          >
            <CashIcon size={19} strokeWidth={2.4} />
            <span>Record</span>
          </button>

          <button
            onClick={() => {
              playTaptic('medium');
              onOpenAdd();
            }}
            className="flex items-center justify-center space-x-2 border-[1.5px] border-[#007AFF] text-[#007AFF] bg-white hover:bg-blue-50/50 active:scale-[0.98] transition-all font-bold py-3.5 px-4 rounded-2xl shadow-xs text-base tap-bounce cursor-pointer"
            type="button"
          >
            <PlusIcon size={19} strokeWidth={2.4} />
            <span>Add</span>
          </button>
        </section>

        {/* Pending Dues Section */}
        <section className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <h2 className="text-[20px] font-bold text-[#1C1C1E] tracking-tight">
                Pending Dues
              </h2>
              <span className="bg-[#FF3B30] text-white text-xs font-bold px-2 py-0.5 rounded-full">
                {pendingMembers.length}
              </span>
            </div>
            <button
              onClick={() => {
                playTaptic('light');
                setActiveTab('members');
              }}
              className="text-[#007AFF] font-semibold text-sm flex items-center space-x-0.5 hover:underline cursor-pointer"
              type="button"
            >
              <span>See all</span>
              <ChevronRightIcon size={16} strokeWidth={2.5} />
            </button>
          </div>

          {/* Pending Members List */}
          <div className="space-y-2.5">
            {pendingMembers.slice(0, 5).map((member) => (
              <div
                key={member.id}
                onClick={() => onOpenMemberDetail(member.id)}
                className="bg-white rounded-2xl p-3.5 flex items-center justify-between card-shadow border border-[#F1F5F9] tap-bounce cursor-pointer"
              >
                {/* Left: Avatar + Full Name + Status */}
                <div className="flex items-center space-x-3.5 min-w-0 pr-2">
                  <div className="w-11 h-11 rounded-full bg-[#E8F2FF] text-[#007AFF] flex items-center justify-center font-bold text-[15px] shrink-0">
                    {member.initials}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-[#1C1C1E] text-[15px] leading-snug">
                      {member.fullName}
                    </h3>
                    <div className="flex items-center space-x-1 text-[#B3261E] text-xs font-medium mt-0.5">
                      <ClockIcon size={12} strokeWidth={2} className="text-[#FF3B30]" />
                      <span>{member.dueStatusText}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Amount & Quick Actions */}
                <div className="flex items-center space-x-2.5 shrink-0">
                  <span className="text-[16px] font-bold text-[#1C1C1E]">
                    {formatRupees(member.dueAmount)}
                  </span>

                  <div className="flex items-center space-x-1.5">
                    {/* WhatsApp Reminder Sheet Button */}
                    <button
                      type="button"
                      onClick={(e) => handleOpenReminder(e, member)}
                      aria-label={`Send WhatsApp reminder to ${member.fullName}`}
                      className="w-8 h-8 rounded-full bg-[#EAF5ED] hover:bg-[#D5EEDC] flex items-center justify-center text-[#1F7A38] tap-bounce cursor-pointer"
                    >
                      <WhatsAppIcon size={17} color="#1F7A38" />
                    </button>

                    {/* Quick Mark Paid Checkmark Button */}
                    <button
                      onClick={(e) => handleQuickMarkPaid(e, member.id)}
                      aria-label={`Mark ${member.fullName} paid`}
                      className="w-8 h-8 rounded-full bg-[#007AFF] hover:bg-[#0062CC] flex items-center justify-center text-white tap-bounce cursor-pointer shadow-xs"
                      type="button"
                    >
                      <CheckIcon size={16} strokeWidth={2.8} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* WhatsApp Reminder Bottom Sheet Modal */}
      <WhatsAppReminderSheet
        member={reminderMember}
        onClose={() => setReminderMember(null)}
      />
    </div>
  );
};
