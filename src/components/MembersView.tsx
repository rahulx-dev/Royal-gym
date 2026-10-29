import React, { useState, useMemo } from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { formatRupees, cleanPhoneNumber } from '../utils/format';
import { PlusIcon, SearchIcon, ChevronRightIcon, CloseIcon } from './Icons';

interface MembersViewProps {
  onOpenAdd: () => void;
  onOpenMemberDetail: (memberId: string) => void;
}

export const MembersView: React.FC<MembersViewProps> = ({ onOpenAdd, onOpenMemberDetail }) => {
  const { members, setActiveTab } = useGym();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'PENDING' | 'PAID'>('ALL');

  // Search by Name OR Phone Number digits
  const filteredMembers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const cleanQ = cleanPhoneNumber(q);

    return members.filter((m) => {
      const matchName = m.fullName.toLowerCase().includes(q) || m.initials.toLowerCase().includes(q);
      const matchPhone = cleanQ ? cleanPhoneNumber(m.phone).includes(cleanQ) : false;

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
          className="text-sm sm:text-[15px] font-medium text-blue-600 hover:opacity-80 transition-opacity tap-bounce cursor-pointer"
          type="button"
        >
          Overview
        </button>

        <button
          onClick={() => {
            playTaptic('medium');
            onOpenAdd();
          }}
          aria-label="Add New Member"
          className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center text-white shadow-xs active:scale-95 transition-transform tap-bounce cursor-pointer"
          type="button"
        >
          <PlusIcon size={18} strokeWidth={2.2} />
        </button>
      </header>

      {/* Header Title Section */}
      <section className="flex items-baseline justify-between mt-1 mb-3">
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-slate-900">
          Members
        </h1>
        <span className="text-xs sm:text-sm font-medium text-slate-400">
          {members.length} Total
        </span>
      </section>

      {/* Search Input (Airy & Lightweight) */}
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
              onClick={() => setSearchQuery('')}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
              type="button"
            >
              <CloseIcon size={15} strokeWidth={2} />
            </button>
          )}
        </div>
      </section>

      {/* Segmented Filter Status Tabs */}
      <nav aria-label="Member Status Filter" className="flex gap-2 mb-4">
        {/* Tab: All */}
        <button
          onClick={() => {
            playTaptic('light');
            setActiveFilter('ALL');
          }}
          className={`flex-1 py-1.5 px-2 rounded-xl font-medium text-xs sm:text-sm flex items-center justify-center transition-all cursor-pointer ${
            activeFilter === 'ALL'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
          }`}
          type="button"
        >
          <span>All</span>
          <span className="ml-1 opacity-80 font-normal">({counts.all})</span>
        </button>

        {/* Tab: Pending */}
        <button
          onClick={() => {
            playTaptic('light');
            setActiveFilter('PENDING');
          }}
          className={`flex-1 py-1.5 px-2 rounded-xl font-medium text-xs sm:text-sm flex items-center justify-center space-x-1.5 border transition-all cursor-pointer ${
            activeFilter === 'PENDING'
              ? 'bg-rose-500 text-white border-rose-500 shadow-xs'
              : 'bg-rose-50 text-rose-600 border-rose-100 hover:bg-rose-100/70'
          }`}
          type="button"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${activeFilter === 'PENDING' ? 'bg-white' : 'bg-rose-500'}`} />
          <span>Pending</span>
          <span className="ml-0.5 opacity-80 font-normal">({counts.pending})</span>
        </button>

        {/* Tab: Paid */}
        <button
          onClick={() => {
            playTaptic('light');
            setActiveFilter('PAID');
          }}
          className={`flex-1 py-1.5 px-2 rounded-xl font-medium text-xs sm:text-sm flex items-center justify-center space-x-1.5 border transition-all cursor-pointer ${
            activeFilter === 'PAID'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
              : 'bg-emerald-50 text-emerald-600 border-emerald-100 hover:bg-emerald-100/70'
          }`}
          type="button"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${activeFilter === 'PAID' ? 'bg-white' : 'bg-emerald-500'}`} />
          <span>Paid</span>
          <span className="ml-0.5 opacity-80 font-normal">({counts.paid})</span>
        </button>
      </nav>

      {/* Members List (Airy White Card with Inset Dividers) */}
      <main className="bg-white rounded-3xl card-shadow border border-slate-100 overflow-hidden flex flex-col divide-y divide-slate-100">
        {filteredMembers.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm font-normal">
            No members found matching &quot;{searchQuery}&quot;
          </div>
        ) : (
          filteredMembers.map((member) => (
            <div
              key={member.id}
              onClick={() => {
                playTaptic('light');
                onOpenMemberDetail(member.id);
              }}
              className="flex items-center justify-between px-4 sm:px-5 py-3.5 hover:bg-slate-50/60 active:bg-slate-100/60 cursor-pointer transition-colors tap-bounce"
              role="button"
              tabIndex={0}
            >
              {/* Left Column: Avatar + Full Name + Phone */}
              <div className="flex items-center space-x-3.5 min-w-0 pr-2">
                <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 font-semibold text-sm flex items-center justify-center shrink-0">
                  {member.initials}
                </div>
                <div className="min-w-0">
                  <span className="text-[15px] font-semibold text-slate-800 tracking-tight block leading-snug">
                    {member.fullName}
                  </span>
                  <span className="text-xs text-slate-400 font-normal block mt-0.5">
                    {member.phone}
                  </span>
                </div>
              </div>

              {/* Right Column: Status Pill + Amount + Chevron Right */}
              <div className="flex items-center space-x-2.5 shrink-0">
                {member.dueAmount > 0 ? (
                  <>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-600 border border-rose-100">
                      Pending
                    </span>
                    <span className="font-semibold text-[15px] text-slate-900 text-right min-w-[54px]">
                      {formatRupees(member.dueAmount)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-600 border border-emerald-100">
                      Paid
                    </span>
                    <span className="font-semibold text-[15px] text-slate-900 text-right min-w-[54px]">
                      {formatRupees(0)}
                    </span>
                  </>
                )}

                <ChevronRightIcon size={14} strokeWidth={2} className="text-slate-300" />
              </div>
            </div>
          ))
        )}
      </main>
    </div>
  );
};
