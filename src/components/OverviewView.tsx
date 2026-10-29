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
    <div className="w-full flex flex-col pt-3 pb-8 select-none">
      {/* Screen Top Header */}
      <header className="px-5 sm:px-7 pt-2 pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-slate-900">
              Overview
            </h1>
            {/* Location Pill */}
            <div className="flex items-center space-x-1.5 bg-slate-100/90 px-2.5 py-1 rounded-full text-xs font-medium text-slate-600">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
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
            className="w-10 h-10 rounded-full bg-blue-50/70 hover:bg-blue-100/70 flex items-center justify-center text-blue-600 tap-bounce cursor-pointer transition-colors"
            type="button"
          >
            <SettingsIcon size={19} strokeWidth={1.9} />
          </button>
        </div>
      </header>

      {/* Main Content Space */}
      <div className="px-5 sm:px-7 space-y-4 sm:space-y-5 pt-1">
        {/* Clean, Airy Overview Metrics Card */}
        <section className="bg-white rounded-3xl p-5 sm:p-6 card-shadow border border-slate-100">
          {/* Card Top: Month & Settlement % Pill */}
          <div className="flex justify-between items-center mb-3">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              OCTOBER OVERVIEW
            </span>
            <div className="flex items-center space-x-1 bg-blue-50 text-blue-600 px-2.5 py-0.5 rounded-full text-xs font-semibold">
              <span>{stats.settlementRatio}% Settled</span>
            </div>
          </div>

          {/* Metric Numbers */}
          <div className="grid grid-cols-2 gap-4 items-baseline pt-1">
            {/* Collected Column */}
            <div>
              <span className="text-xs font-medium text-slate-400">Collected</span>
              <div className="text-[26px] sm:text-[30px] font-bold tracking-tight text-slate-900 leading-tight mt-0.5">
                {formatRupees(stats.totalCollected)}
              </div>
              <div className="flex items-center space-x-1 text-emerald-600 text-xs font-medium mt-1">
                <span>+12% vs last month</span>
              </div>
            </div>

            {/* Pending Column */}
            <div className="text-right">
              <span className="text-xs font-medium text-slate-400">Pending</span>
              <div className="text-[26px] sm:text-[30px] font-bold tracking-tight text-slate-900 leading-tight mt-0.5">
                {formatRupees(stats.totalPending)}
              </div>
              <div className="flex items-center justify-end space-x-1 text-rose-500 text-xs font-medium mt-1">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block" />
                <span>{stats.pendingCount} pending</span>
              </div>
            </div>
          </div>

          {/* Clean Blue Progress Bar */}
          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-5 mb-3 flex">
            <div
              className="bg-blue-600 h-full rounded-full transition-all duration-300"
              style={{ width: `${stats.settlementRatio}%` }}
            />
          </div>

          {/* Stats Breakdown Row (Airy & Lightweight) */}
          <div className="flex justify-center items-center space-x-3 text-xs font-normal text-slate-500 pt-1">
            <div>
              <strong className="text-blue-600 font-semibold">{stats.activeCount}</strong> Active
            </div>
            <span className="text-slate-200">•</span>
            <div className="flex items-center space-x-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
              <span>
                <strong className="text-slate-700 font-semibold">{stats.paidCount}</strong> paid
              </span>
            </div>
            <span className="text-slate-200">•</span>
            <div className="flex items-center space-x-1">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block" />
              <span>
                <strong className="text-slate-700 font-semibold">{stats.pendingCount}</strong> pending
              </span>
            </div>
          </div>
        </section>

        {/* Action Buttons: Record Payment & Add Member */}
        <section className="grid grid-cols-2 gap-3 sm:gap-4">
          <button
            onClick={() => {
              playTaptic('medium');
              onOpenRecord();
            }}
            className="flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] transition-all text-white font-semibold py-3 px-4 rounded-2xl shadow-xs text-[15px] tap-bounce cursor-pointer"
            type="button"
          >
            <CashIcon size={18} strokeWidth={2} />
            <span>Record</span>
          </button>

          <button
            onClick={() => {
              playTaptic('medium');
              onOpenAdd();
            }}
            className="flex items-center justify-center space-x-2 border border-blue-600/30 text-blue-600 bg-white hover:bg-blue-50/50 active:scale-[0.98] transition-all font-semibold py-3 px-4 rounded-2xl shadow-xs text-[15px] tap-bounce cursor-pointer"
            type="button"
          >
            <PlusIcon size={18} strokeWidth={2} />
            <span>Add</span>
          </button>
        </section>

        {/* Pending Dues Section */}
        <section className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <h2 className="text-[18px] sm:text-[20px] font-bold text-slate-900 tracking-tight">
                Pending Dues
              </h2>
              <span className="bg-rose-500 text-white text-[11px] font-semibold px-2 py-0.5 rounded-full">
                {pendingMembers.length}
              </span>
            </div>
            <button
              onClick={() => {
                playTaptic('light');
                setActiveTab('members');
              }}
              className="text-blue-600 font-medium text-xs sm:text-sm flex items-center space-x-0.5 hover:underline cursor-pointer"
              type="button"
            >
              <span>See all</span>
              <ChevronRightIcon size={14} strokeWidth={2.2} />
            </button>
          </div>

          {/* Pending Members List */}
          <div className="space-y-2.5">
            {pendingMembers.slice(0, 5).map((member) => (
              <div
                key={member.id}
                onClick={() => onOpenMemberDetail(member.id)}
                className="bg-white rounded-2xl p-3.5 sm:p-4 flex items-center justify-between card-shadow border border-slate-100/90 tap-bounce cursor-pointer transition-all hover:border-slate-200"
              >
                {/* Left: Avatar + Full Name + Status */}
                <div className="flex items-center space-x-3.5 min-w-0 pr-2">
                  <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center font-semibold text-sm shrink-0">
                    {member.initials}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-800 text-[15px] leading-snug">
                      {member.fullName}
                    </h3>
                    <div className="flex items-center space-x-1 text-rose-500 text-xs font-normal mt-0.5">
                      <ClockIcon size={11} strokeWidth={1.8} className="text-rose-500" />
                      <span>{member.dueStatusText}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Amount & Quick Actions */}
                <div className="flex items-center space-x-2.5 shrink-0">
                  <span className="text-[15px] sm:text-[16px] font-semibold text-slate-900">
                    {formatRupees(member.dueAmount)}
                  </span>

                  <div className="flex items-center space-x-1.5">
                    {/* WhatsApp Reminder Sheet Button */}
                    <button
                      type="button"
                      onClick={(e) => handleOpenReminder(e, member)}
                      aria-label={`Send WhatsApp reminder to ${member.fullName}`}
                      className="w-8 h-8 rounded-full bg-emerald-50 hover:bg-emerald-100 flex items-center justify-center text-emerald-600 tap-bounce cursor-pointer transition-colors"
                    >
                      <WhatsAppIcon size={16} color="#059669" />
                    </button>

                    {/* Quick Mark Paid Checkmark Button */}
                    <button
                      onClick={(e) => handleQuickMarkPaid(e, member.id)}
                      aria-label={`Mark ${member.fullName} paid`}
                      className="w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-700 flex items-center justify-center text-white tap-bounce cursor-pointer shadow-xs transition-colors"
                      type="button"
                    >
                      <CheckIcon size={15} strokeWidth={2.4} />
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
