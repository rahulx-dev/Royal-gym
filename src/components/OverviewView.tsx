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
  const [paidMemberId, setPaidMemberId] = useState<string | null>(null);
  const [doneToast, setDoneToast] = useState<{ name: string; amount: number } | null>(null);

  const pendingMembers = members.filter((m) => m.dueAmount > 0);
  const currentMonthName = new Date().toLocaleDateString('en-US', { month: 'long' }).toUpperCase();

  const handleQuickMarkPaid = (e: React.MouseEvent, member: Member) => {
    e.stopPropagation();
    if (paidMemberId === member.id) return;

    playTaptic('success');
    setPaidMemberId(member.id);
    setDoneToast({ name: member.fullName, amount: member.dueAmount });

    // 550ms for the Done pop animation to show before state commits
    setTimeout(() => {
      markMemberPaid(member.id, 'UPI');
      setPaidMemberId(null);
    }, 550);

    setTimeout(() => {
      setDoneToast(null);
    }, 2400);
  };

  const handleOpenReminder = (e: React.MouseEvent, member: Member) => {
    e.stopPropagation();
    playTaptic('light');
    setReminderMember(member);
  };

  return (
    <div className="w-full flex flex-col pt-3 pb-8 select-none relative">
      {/* Floating Dynamic Island Style Done Toast */}
      {doneToast && (
        <div className="fixed top-4 left-1/2 z-50 flex items-center space-x-2.5 bg-slate-900/92 text-white px-4 py-2.5 rounded-full shadow-2xl backdrop-blur-md done-toast-enter border border-white/10">
          <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 check-pop-rotate">
            <CheckIcon size={12} strokeWidth={3} />
          </div>
          <span className="text-xs sm:text-[13px] font-medium tracking-tight">
            <strong>{doneToast.name}</strong> marked as <span className="text-emerald-400 font-semibold">Paid</span> ({formatRupees(doneToast.amount)})
          </span>
        </div>
      )}

      {/* Screen Top Header */}
      <header className="px-5 sm:px-7 pt-2 pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-slate-900">
              Overview
            </h1>
            {/* Location Pill */}
            <div className="flex items-center space-x-1.5 bg-slate-100/90 px-2.5 py-1 rounded-full text-xs font-medium text-slate-600">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>{settings.location.split('•')[0].split(',')[0].trim() || 'Royal Gym'}</span>
            </div>
          </div>

          {/* Profile / Settings Button */}
          <button
            onClick={() => {
              playTaptic('light');
              setActiveTab('settings');
            }}
            aria-label="Gym Settings"
            className="w-10 h-10 rounded-full bg-blue-50/70 hover:bg-blue-100/70 active:scale-95 flex items-center justify-center text-blue-600 btn-icon-interactive cursor-pointer transition-all"
            type="button"
          >
            <SettingsIcon size={19} strokeWidth={1.9} />
          </button>
        </div>
      </header>

      {/* Main Content Space */}
      <div className="px-5 sm:px-7 space-y-4 sm:space-y-5 pt-1">
        {/* Apple Fitness Style Overview Card */}
        <section className="bg-white rounded-3xl p-5 sm:p-6 card-shadow border border-slate-100/90 relative overflow-hidden transition-all">
          {/* Top Subtle Gloss Accent */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-600 via-indigo-500 to-emerald-400 opacity-90" />

          {/* Card Top: Month & Settlement % Pill + Mini Ring */}
          <div className="flex justify-between items-center mb-3.5 pt-1">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {currentMonthName} OVERVIEW
            </span>

            {/* Apple Activity Style Mini Ring + Pill */}
            <div className="flex items-center space-x-2 bg-blue-50/80 px-2.5 py-1 rounded-full border border-blue-100/60">
              <svg width="20" height="20" className="rotate-[-90deg]">
                <circle
                  cx="10"
                  cy="10"
                  r="7"
                  stroke="#E2E8F0"
                  strokeWidth={2.2}
                  fill="none"
                />
                <circle
                  cx="10"
                  cy="10"
                  r="7"
                  stroke="#007AFF"
                  strokeWidth={2.2}
                  fill="none"
                  strokeDasharray="44"
                  strokeDashoffset={44 - (stats.settlementRatio / 100) * 44}
                  strokeLinecap="round"
                  className="transition-all duration-500 ease-out"
                />
              </svg>
              <span className="text-xs font-semibold text-blue-600">
                {stats.settlementRatio}% Settled
              </span>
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
                <span className="text-[10px] font-bold">▲</span>
                <span>Active Month Collection</span>
              </div>
            </div>

            {/* Pending Column */}
            <div className="text-right">
              <span className="text-xs font-medium text-slate-400">Pending</span>
              <div className="text-[26px] sm:text-[30px] font-bold tracking-tight text-slate-900 leading-tight mt-0.5">
                {formatRupees(stats.totalPending)}
              </div>
              <div className="flex items-center justify-end space-x-1 text-rose-500 text-xs font-medium mt-1">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block animate-pulse" />
                <span>{stats.pendingCount} pending</span>
              </div>
            </div>
          </div>

          {/* Clean Gradient Progress Bar with Glow Accent */}
          <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden mt-5 mb-3 flex relative p-0.5">
            <div
              className="bg-gradient-to-r from-blue-600 to-indigo-600 h-full rounded-full transition-all duration-500 shadow-xs"
              style={{
                width: `${Math.max(stats.settlementRatio, 4)}%`,
                transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
              }}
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
            className="flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-4 rounded-2xl shadow-xs text-[15px] btn-primary-interactive cursor-pointer"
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
            className="flex items-center justify-center space-x-2 border border-blue-600/30 text-blue-600 bg-white hover:bg-blue-50/50 font-semibold py-3 px-4 rounded-2xl shadow-xs text-[15px] btn-secondary-interactive cursor-pointer"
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
              className="text-blue-600 font-medium text-xs sm:text-sm flex items-center space-x-0.5 hover:underline cursor-pointer group"
              type="button"
            >
              <span>See all</span>
              <ChevronRightIcon size={14} strokeWidth={2.2} className="group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>

          {/* Pending Members List with Stagger Entrance */}
          <div className="space-y-2.5">
            {pendingMembers.length === 0 ? (
              <div className="bg-white rounded-2xl p-6 text-center card-shadow border border-slate-100">
                <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center mb-2">
                  <CheckIcon size={20} strokeWidth={2.4} />
                </div>
                <h4 className="text-sm font-semibold text-slate-800">All Fees Cleared</h4>
                <p className="text-xs text-slate-400 mt-0.5">No pending payments for this cycle</p>
              </div>
            ) : (
              pendingMembers.slice(0, 5).map((member, idx) => {
                const isPaidItem = paidMemberId === member.id;
                return (
                  <div
                    key={member.id}
                    onClick={() => onOpenMemberDetail(member.id)}
                    className={`bg-white rounded-2xl p-3.5 sm:p-4 flex items-center justify-between card-shadow border border-slate-100/90 tap-bounce cursor-pointer transition-all hover:border-slate-200 ${
                      isPaidItem ? 'row-paid-fade ring-2 ring-emerald-400' : ''
                    } stagger-${Math.min(idx + 1, 5)}`}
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
                          className="w-8 h-8 rounded-full bg-emerald-50 hover:bg-emerald-100 flex items-center justify-center text-emerald-600 btn-icon-interactive cursor-pointer transition-colors"
                        >
                          <WhatsAppIcon size={16} color="#059669" />
                        </button>

                        {/* Quick Mark Paid Checkmark Button with Pop Effect */}
                        {isPaidItem ? (
                          <div className="flex items-center space-x-1 bg-emerald-500 text-white px-3 py-1 rounded-full text-xs font-semibold done-pop-pill shadow-md">
                            <CheckIcon size={14} strokeWidth={3} className="text-white check-pop-rotate" />
                            <span>Done!</span>
                          </div>
                        ) : (
                          <button
                            onClick={(e) => handleQuickMarkPaid(e, member)}
                            aria-label={`Mark ${member.fullName} paid`}
                            className="w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-700 active:scale-90 flex items-center justify-center text-white btn-icon-interactive cursor-pointer shadow-xs transition-all relative overflow-hidden group"
                            type="button"
                          >
                            <CheckIcon size={15} strokeWidth={2.4} className="group-active:scale-125 transition-transform" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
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
