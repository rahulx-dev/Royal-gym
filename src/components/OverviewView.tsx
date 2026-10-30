import React, { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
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
import { NumberTicker } from './animated/NumberTicker';
import { BorderBeam } from './animated/BorderBeam';
import { FloatingCoin } from './animated/FloatingCoin';
import { WaveBackground } from './animated/WaveBackground';
import { AmbientParticles } from './animated/AmbientParticles';
import { AnimatedCircularProgress } from './animated/AnimatedCircularProgress';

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

  const shouldReduceMotion = useReducedMotion();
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
      {/* Dynamic Island Style Done Toast */}
      <AnimatePresence>
        {doneToast && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.94, x: '-50%' }}
            animate={{ opacity: 1, y: 0, scale: 1, x: '-50%' }}
            exit={{ opacity: 0, y: -16, scale: 0.94, x: '-50%' }}
            transition={{ type: 'spring', damping: 20, stiffness: 300 }}
            className="fixed top-4 left-1/2 z-50 flex items-center space-x-2.5 bg-slate-900/94 text-white px-4 py-2.5 rounded-full shadow-2xl backdrop-blur-md border border-white/10"
          >
            <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 check-pop-rotate">
              <CheckIcon size={12} strokeWidth={3} />
            </div>
            <span className="text-xs sm:text-[13px] font-medium tracking-tight">
              <strong>{doneToast.name}</strong> marked as <span className="text-emerald-400 font-semibold">Paid</span> ({formatRupees(doneToast.amount)})
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Screen Top Header */}
      <header className="px-5 sm:px-7 pt-2 pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight text-slate-900">
              Overview
            </h1>
            {/* Location Pill */}
            <div className="flex items-center space-x-1.5 bg-slate-100/90 px-2.5 py-1 rounded-full text-xs font-medium text-slate-600">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>{settings.location.split('•')[0].split(',')[0].trim() || 'Royal Gym'}</span>
            </div>
          </div>

          {/* Profile / Settings Button */}
          <motion.button
            whileHover={shouldReduceMotion ? undefined : { scale: 1.08, rotate: 12 }}
            whileTap={shouldReduceMotion ? undefined : { scale: 0.92 }}
            onClick={() => {
              playTaptic('light');
              setActiveTab('settings');
            }}
            aria-label="Gym Settings"
            className="w-10 h-10 rounded-full bg-blue-50/70 hover:bg-blue-100/70 flex items-center justify-center text-blue-600 cursor-pointer transition-colors shadow-xs"
            type="button"
          >
            <SettingsIcon size={19} strokeWidth={1.9} />
          </motion.button>
        </div>
      </header>

      {/* Main Content Space */}
      <div className="px-5 sm:px-7 space-y-4 sm:space-y-5 pt-1">
        {/* ========================================================
            MAIN PRIORITY: PREMIUM FINTECH FINANCIAL OVERVIEW CARD
            ======================================================== */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
          className="bg-white rounded-[28px] p-5 sm:p-6 card-shadow border border-slate-200/80 relative overflow-hidden transition-all shadow-[0_4px_24px_-2px_rgba(15,23,42,0.05)]"
        >
          {/* 1. Magic UI Border Beam (Traveling perimeter light) */}
          <BorderBeam duration={7} colorFrom="#007AFF" colorTo="#10B981" />

          {/* 2. Micro Ambient Floating Particles */}
          <AmbientParticles />

          {/* 3. Header Row: Month Label & Circular Progress Indicator */}
          <div className="relative z-10 flex justify-between items-center mb-4 pt-0.5">
            <div>
              <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase block">
                {currentMonthName} SUMMARY
              </span>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Financial Health &amp; Dues Ledger
              </p>
            </div>

            {/* Circular Progress Gauge */}
            <div className="flex items-center space-x-2.5 bg-slate-50/90 pl-3 pr-2 py-1 rounded-full border border-slate-200/60 shadow-2xs">
              <span className="text-xs font-semibold text-slate-700">Settlement</span>
              <AnimatedCircularProgress value={stats.settlementRatio} size={36} strokeWidth={3.8} />
            </div>
          </div>

          {/* 4. DUAL FINTECH FINANCIAL CARDS (Collected & Pending) */}
          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-5">
            {/* =====================================
                CARD A: COLLECTED (Green Fintech Theme)
                ===================================== */}
            <motion.div
              whileHover={shouldReduceMotion ? undefined : { y: -3, scale: 1.015 }}
              transition={{ type: 'spring', damping: 20, stiffness: 350 }}
              className="relative overflow-hidden rounded-2xl p-4 sm:p-4.5 bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-teal-500/10 border border-emerald-500/25 shadow-[0_8px_20px_-4px_rgba(16,185,129,0.12)] flex flex-col justify-between min-h-[126px]"
            >
              {/* Subtle Animated SVG Wave at Bottom */}
              <WaveBackground color="#10B981" />

              {/* Card Top: Label & Floating Rupee Coin */}
              <div className="relative z-10 flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-800 tracking-wider uppercase flex items-center space-x-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block shadow-xs" />
                  <span>Total Collected</span>
                </span>
                <FloatingCoin theme="green" size={32} />
              </div>

              {/* Card Center: Animated NumberTicker */}
              <div className="relative z-10 my-1">
                <div className="text-[26px] sm:text-[28px] font-extrabold tracking-tight text-slate-900 leading-tight">
                  <NumberTicker value={stats.totalCollected} isCurrency={true} duration={900} />
                </div>
              </div>

              {/* Card Bottom: Micro Trend Indicator */}
              <div className="relative z-10 flex items-center space-x-1 text-emerald-700 text-xs font-semibold">
                <span>▲ Active Month Collection</span>
              </div>
            </motion.div>

            {/* =====================================
                CARD B: PENDING (Pink/Red Fintech Theme)
                ===================================== */}
            <motion.div
              whileHover={shouldReduceMotion ? undefined : { y: -3, scale: 1.015 }}
              transition={{ type: 'spring', damping: 20, stiffness: 350 }}
              className="relative overflow-hidden rounded-2xl p-4 sm:p-4.5 bg-gradient-to-br from-rose-500/10 via-rose-500/5 to-pink-500/10 border border-rose-500/25 shadow-[0_8px_20px_-4px_rgba(244,63,94,0.12)] flex flex-col justify-between min-h-[126px]"
            >
              {/* Subtle Animated SVG Wave at Bottom */}
              <WaveBackground color="#F43F5E" />

              {/* Card Top: Label & Floating Rupee Coin */}
              <div className="relative z-10 flex items-center justify-between">
                <span className="text-[11px] font-bold text-rose-800 tracking-wider uppercase flex items-center space-x-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500 inline-block animate-pulse shadow-xs" />
                  <span>Pending Dues</span>
                </span>
                <FloatingCoin theme="pink" size={32} delay={0.6} />
              </div>

              {/* Card Center: Animated NumberTicker */}
              <div className="relative z-10 my-1">
                <div className="text-[26px] sm:text-[28px] font-extrabold tracking-tight text-rose-600 leading-tight">
                  <NumberTicker value={stats.totalPending} isCurrency={true} duration={900} />
                </div>
              </div>

              {/* Card Bottom: Pending Members Count Badge */}
              <div className="relative z-10 flex items-center space-x-1 text-rose-600 text-xs font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block animate-ping" />
                <span>
                  <NumberTicker value={stats.pendingCount} duration={600} /> members pending
                </span>
              </div>
            </motion.div>
          </div>

          {/* 5. SETTLEMENT PROGRESS BAR */}
          <div className="relative z-10 space-y-1.5 pt-1">
            <div className="flex justify-between items-center text-xs font-medium text-slate-500">
              <span>Settlement Progress</span>
              <span className="font-bold text-slate-800">
                <NumberTicker value={stats.settlementRatio} duration={800} />% Settled
              </span>
            </div>

            {/* Glowing Eased Fill Progress Bar */}
            <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden flex relative p-0.5">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(stats.settlementRatio, 4)}%` }}
                transition={
                  shouldReduceMotion
                    ? { duration: 0.1 }
                    : { duration: 1.1, ease: [0.23, 1, 0.32, 1] }
                }
                className="bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-500 h-full rounded-full shadow-xs relative"
              >
                {/* Glowing Lead Light */}
                <div className="absolute right-0 top-0 bottom-0 w-2 bg-white/70 rounded-full blur-[1px]" />
              </motion.div>
            </div>
          </div>

          {/* 6. STATS BREAKDOWN FOOTER */}
          <div className="relative z-10 flex justify-center items-center space-x-3 text-xs font-normal text-slate-500 pt-3.5 border-t border-slate-100/80 mt-4">
            <div>
              <strong className="text-blue-600 font-bold">
                <NumberTicker value={stats.activeCount} duration={600} />
              </strong> Active
            </div>
            <span className="text-slate-200">•</span>
            <div className="flex items-center space-x-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
              <span>
                <strong className="text-slate-700 font-bold">
                  <NumberTicker value={stats.paidCount} duration={600} />
                </strong> paid
              </span>
            </div>
            <span className="text-slate-200">•</span>
            <div className="flex items-center space-x-1">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block" />
              <span>
                <strong className="text-slate-700 font-bold">
                  <NumberTicker value={stats.pendingCount} duration={600} />
                </strong> pending
              </span>
            </div>
          </div>
        </motion.section>

        {/* Action Buttons: Record Payment & Add Member */}
        <section className="grid grid-cols-2 gap-3 sm:gap-4">
          <motion.button
            whileHover={shouldReduceMotion ? undefined : { y: -1.5, scale: 1.01 }}
            whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
            onClick={() => {
              playTaptic('medium');
              onOpenRecord();
            }}
            className="flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-4 rounded-2xl shadow-xs text-[15px] cursor-pointer transition-colors"
            type="button"
          >
            <CashIcon size={18} strokeWidth={2} />
            <span>Record</span>
          </motion.button>

          <motion.button
            whileHover={shouldReduceMotion ? undefined : { y: -1.5, scale: 1.01 }}
            whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
            onClick={() => {
              playTaptic('medium');
              onOpenAdd();
            }}
            className="flex items-center justify-center space-x-2 border border-blue-600/30 text-blue-600 bg-white hover:bg-blue-50/50 font-semibold py-3 px-4 rounded-2xl shadow-xs text-[15px] cursor-pointer transition-colors"
            type="button"
          >
            <PlusIcon size={18} strokeWidth={2} />
            <span>Add</span>
          </motion.button>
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
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', damping: 20, stiffness: 280 }}
                className="bg-white rounded-2xl p-6 text-center card-shadow border border-slate-100"
              >
                <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center mb-2.5 ios-spring-pop shadow-xs">
                  <CheckIcon size={24} strokeWidth={2.6} />
                </div>
                <h4 className="text-sm font-bold text-slate-800">All Fees Cleared</h4>
                <p className="text-xs text-slate-400 mt-0.5">No pending payments for this cycle</p>
              </motion.div>
            ) : (
              pendingMembers.slice(0, 5).map((member, idx) => {
                const isPaidItem = paidMemberId === member.id;
                return (
                  <motion.div
                    key={member.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.3,
                      delay: shouldReduceMotion ? 0 : idx * 0.05,
                      ease: [0.23, 1, 0.32, 1],
                    }}
                    whileHover={shouldReduceMotion ? undefined : { scale: 1.01 }}
                    onClick={() => onOpenMemberDetail(member.id)}
                    className={`bg-white rounded-2xl p-3.5 sm:p-4 flex items-center justify-between card-shadow border border-slate-100/90 cursor-pointer transition-all hover:border-slate-200 ${
                      isPaidItem ? 'row-paid-fade ring-2 ring-emerald-400' : ''
                    }`}
                  >
                    {/* Left: Avatar + Full Name + Status */}
                    <div className="flex items-center space-x-3.5 min-w-0 pr-2">
                      <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-sm shrink-0 shadow-xs border border-blue-100/60">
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
                      <span className="text-[15px] sm:text-[16px] font-bold text-slate-900 tabular-nums">
                        {formatRupees(member.dueAmount)}
                      </span>

                      <div className="flex items-center space-x-1.5">
                        {/* WhatsApp Reminder Sheet Button */}
                        <motion.button
                          whileHover={shouldReduceMotion ? undefined : { scale: 1.1 }}
                          whileTap={shouldReduceMotion ? undefined : { scale: 0.9 }}
                          type="button"
                          onClick={(e) => handleOpenReminder(e, member)}
                          aria-label={`Send WhatsApp reminder to ${member.fullName}`}
                          className="w-8 h-8 rounded-full bg-emerald-50 hover:bg-emerald-100 flex items-center justify-center text-emerald-600 cursor-pointer transition-colors"
                        >
                          <WhatsAppIcon size={16} color="#059669" />
                        </motion.button>

                        {/* Quick Mark Paid Checkmark Button with Pop Effect */}
                        {isPaidItem ? (
                          <div className="flex items-center space-x-1 bg-emerald-500 text-white px-3 py-1 rounded-full text-xs font-semibold done-pop-pill shadow-md">
                            <CheckIcon size={14} strokeWidth={3} className="text-white check-pop-rotate" />
                            <span>Done!</span>
                          </div>
                        ) : (
                          <motion.button
                            whileHover={shouldReduceMotion ? undefined : { scale: 1.1 }}
                            whileTap={shouldReduceMotion ? undefined : { scale: 0.9 }}
                            onClick={(e) => handleQuickMarkPaid(e, member)}
                            aria-label={`Mark ${member.fullName} paid`}
                            className="w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-700 flex items-center justify-center text-white cursor-pointer shadow-xs transition-colors relative overflow-hidden group"
                            type="button"
                          >
                            <CheckIcon size={15} strokeWidth={2.4} />
                          </motion.button>
                        )}
                      </div>
                    </div>
                  </motion.div>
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
