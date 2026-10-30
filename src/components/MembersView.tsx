import React, { useState, useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { formatRupees, cleanPhoneNumber } from '../utils/format';
import { PlusIcon, SearchIcon, ChevronRightIcon, CloseIcon } from './Icons';
import { NumberTicker } from './animated/NumberTicker';

interface MembersViewProps {
  onOpenAdd: () => void;
  onOpenMemberDetail: (memberId: string) => void;
}

export const MembersView: React.FC<MembersViewProps> = ({ onOpenAdd, onOpenMemberDetail }) => {
  const { members, setActiveTab } = useGym();
  const shouldReduceMotion = useReducedMotion();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'PENDING' | 'PAID'>('ALL');

  // Search by Name OR Phone Number digits
  const filteredMembers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const cleanQ = cleanPhoneNumber(q);

    return members.filter((m) => {
      const matchName = m.fullName.toLowerCase().includes(q) || m.initials.toLowerCase().includes(q);
      const matchPhone = cleanQ && m.phone ? cleanPhoneNumber(m.phone).includes(cleanQ) : false;

      if (q && !matchName && !matchPhone) return false;

      if (activeFilter === 'PENDING') return m.dueAmount > 0;
      if (activeFilter === 'PAID') return m.dueAmount === 0;
      return true;
    });
  }, [members, searchQuery, activeFilter]);

  const counts = useMemo(() => {
    let pending = 0;
    let paid = 0;
    members.forEach((m) => {
      if (m.dueAmount > 0) pending++;
      else paid++;
    });
    return { all: members.length, pending, paid };
  }, [members]);

  const filterTabs = [
    { key: 'ALL' as const, label: `All (${counts.all})` },
    { key: 'PENDING' as const, label: `Pending (${counts.pending})` },
    { key: 'PAID' as const, label: `Paid (${counts.paid})` },
  ];

  return (
    <div className="w-full flex flex-col px-5 sm:px-7 pt-3 pb-8 select-none">
      {/* Top Navigation Bar */}
      <header className="flex items-center justify-between pt-1 pb-1">
        <button
          onClick={() => {
            playTaptic('light');
            setActiveTab('overview');
          }}
          aria-label="Back to Gym Overview"
          className="text-sm sm:text-[15px] font-medium text-blue-600 hover:opacity-80 transition-opacity tap-bounce-sm cursor-pointer"
          type="button"
        >
          Overview
        </button>

        <motion.button
          whileHover={shouldReduceMotion ? undefined : { scale: 1.08 }}
          whileTap={shouldReduceMotion ? undefined : { scale: 0.92 }}
          onClick={() => {
            playTaptic('medium');
            onOpenAdd();
          }}
          aria-label="Add New Member"
          className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center text-white shadow-xs cursor-pointer"
          type="button"
        >
          <PlusIcon size={18} strokeWidth={2.2} />
        </motion.button>
      </header>

      {/* Header Title Section */}
      <section className="flex items-baseline justify-between mt-1 mb-3">
        <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight text-slate-900">
          Members
        </h1>
        <span className="text-xs sm:text-sm font-semibold text-slate-400">
          <NumberTicker value={members.length} duration={600} /> Total
        </span>
      </section>

      {/* Search Input */}
      <section className="mb-3.5">
        <div className="relative w-full flex items-center">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
            <SearchIcon size={16} strokeWidth={2} />
          </div>
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-100/90 text-slate-800 placeholder-slate-400 text-sm rounded-xl pl-9 pr-8 py-2.5 border-0 focus:ring-1.5 focus:ring-blue-500 focus:bg-white outline-none transition-all font-normal"
            placeholder="Search by name or phone"
            type="search"
          />
          {searchQuery && (
            <button
              onClick={() => {
                playTaptic('light');
                setSearchQuery('');
              }}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 tap-bounce-sm cursor-pointer"
              type="button"
              aria-label="Clear search"
            >
              <CloseIcon size={14} strokeWidth={2.2} />
            </button>
          )}
        </div>
      </section>

      {/* iOS Segmented Control */}
      <section className="mb-4">
        <div className="relative grid grid-cols-3 bg-slate-100/90 p-1 rounded-xl">
          {filterTabs.map((tab) => {
            const isSelected = activeFilter === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => {
                  playTaptic('light');
                  setActiveFilter(tab.key);
                }}
                className={`relative py-1.5 text-xs sm:text-[13px] font-medium rounded-lg transition-all duration-200 z-10 tap-bounce-sm cursor-pointer ${
                  isSelected
                    ? 'text-slate-900 font-semibold bg-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
                type="button"
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Member List */}
      <section className="space-y-2">
        {filteredMembers.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center card-shadow border border-slate-100">
            <p className="text-sm font-medium text-slate-500">No members match your filter</p>
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="mt-2 text-xs text-blue-600 font-semibold hover:underline cursor-pointer"
              >
                Clear Search
              </button>
            )}
          </div>
        ) : (
          filteredMembers.map((member, idx) => {
            const hasDue = member.dueAmount > 0;
            return (
              <motion.div
                key={member.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.25,
                  delay: shouldReduceMotion ? 0 : Math.min(idx * 0.04, 0.24),
                  ease: [0.23, 1, 0.32, 1],
                }}
                whileHover={shouldReduceMotion ? undefined : { scale: 1.01 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.98 }}
                onClick={() => {
                  playTaptic('light');
                  onOpenMemberDetail(member.id);
                }}
                className="bg-white rounded-2xl p-3.5 sm:p-4 flex items-center justify-between card-shadow border border-slate-100/90 cursor-pointer transition-all hover:border-slate-200"
              >
                {/* Left: Avatar + Full Name + Plan */}
                <div className="flex items-center space-x-3.5 min-w-0 pr-2">
                  <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-sm shrink-0 border border-blue-100/60 shadow-xs">
                    {member.initials}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-800 text-[15px] leading-snug">
                      {member.fullName}
                    </h3>
                    <div className="flex items-center space-x-2 text-xs text-slate-400 mt-0.5">
                      <span>{member.plan}</span>
                      <span>•</span>
                      <span>Joined {member.joinedDate}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Due Status Pill & Chevron */}
                <div className="flex items-center space-x-2 shrink-0">
                  {hasDue ? (
                    <span className="bg-rose-50 text-rose-600 text-xs font-semibold px-2.5 py-1 rounded-full border border-rose-100/80">
                      {formatRupees(member.dueAmount)} Due
                    </span>
                  ) : (
                    <span className="bg-emerald-50 text-emerald-600 text-xs font-semibold px-2.5 py-1 rounded-full border border-emerald-100/80">
                      Paid
                    </span>
                  )}
                  <ChevronRightIcon size={16} strokeWidth={2} className="text-slate-300" />
                </div>
              </motion.div>
            );
          })
        )}
      </section>
    </div>
  );
};
