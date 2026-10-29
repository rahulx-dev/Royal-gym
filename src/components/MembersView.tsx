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
    <div className="w-full flex flex-col px-5 pt-3 select-none">
      {/* Top Navigation Bar */}
      <header className="flex items-center justify-between pt-1 pb-1">
        <button
          onClick={() => {
            playTaptic('light');
            setActiveTab('overview');
          }}
          aria-label="Back to Gym Overview"
          className="text-[17px] font-bold text-[#007AFF] hover:opacity-80 transition-opacity tap-bounce cursor-pointer"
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
          className="w-10 h-10 rounded-full bg-[#007AFF] flex items-center justify-center text-white shadow-xs active:scale-95 transition-transform tap-bounce cursor-pointer"
          type="button"
        >
          <PlusIcon size={20} strokeWidth={2.6} />
        </button>
      </header>

      {/* Header Title Section */}
      <section className="flex items-baseline justify-between mt-1 mb-3">
        <h1 className="text-[34px] font-black tracking-[-0.035em] text-[#1C1C1E]">
          Members
        </h1>
        <span className="text-[15px] font-bold text-[#6E6E73]">
          {members.length} Total
        </span>
      </section>

      {/* Search Input (Searches both Name and Phone digits) */}
      <section className="mb-3.5">
        <div className="relative w-full flex items-center">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#8E8E93]">
            <SearchIcon size={18} strokeWidth={2.4} />
          </div>
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[#E5E5EA]/80 text-[#1C1C1E] placeholder-[#8E8E93] text-[16px] rounded-xl pl-10 pr-9 py-2.5 border-0 focus:ring-2 focus:ring-[#007AFF] focus:bg-white outline-none transition-all font-medium"
            placeholder="Search by name or phone"
            type="search"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#8E8E93] hover:text-[#1C1C1E] cursor-pointer"
              type="button"
            >
              <CloseIcon size={16} strokeWidth={2.4} />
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
          className={`flex-1 py-2 px-2 rounded-xl font-bold text-[14px] flex items-center justify-center transition-all cursor-pointer ${
            activeFilter === 'ALL'
              ? 'bg-[#007AFF] text-white shadow-xs'
              : 'bg-[#E5E5EA]/80 text-[#6E6E73] hover:bg-[#E5E5EA]'
          }`}
          type="button"
        >
          <span>All</span>
          <span className="ml-1.5 opacity-90">{counts.all}</span>
        </button>

        {/* Tab: Pending */}
        <button
          onClick={() => {
            playTaptic('light');
            setActiveFilter('PENDING');
          }}
          className={`flex-1 py-2 px-2 rounded-xl font-bold text-[14px] flex items-center justify-center space-x-1.5 border transition-all cursor-pointer ${
            activeFilter === 'PENDING'
              ? 'bg-[#FF3B30] text-white border-[#FF3B30] shadow-xs'
              : 'bg-[#FFECEB] text-[#B3261E] border-[#FFD5D2]/60 hover:bg-[#FFD5D2]'
          }`}
          type="button"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${activeFilter === 'PENDING' ? 'bg-white' : 'bg-[#FF3B30]'}`} />
          <span>Pending</span>
          <span className="ml-1 opacity-90">{counts.pending}</span>
        </button>

        {/* Tab: Paid */}
        <button
          onClick={() => {
            playTaptic('light');
            setActiveFilter('PAID');
          }}
          className={`flex-1 py-2 px-2 rounded-xl font-bold text-[14px] flex items-center justify-center space-x-1.5 border transition-all cursor-pointer ${
            activeFilter === 'PAID'
              ? 'bg-[#34C759] text-white border-[#34C759] shadow-xs'
              : 'bg-[#EAF5ED] text-[#1F7A38] border-[#CEEAD6]/60 hover:bg-[#CEEAD6]'
          }`}
          type="button"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${activeFilter === 'PAID' ? 'bg-white' : 'bg-[#34C759]'}`} />
          <span>Paid</span>
          <span className="ml-1 opacity-90">{counts.paid}</span>
        </button>
      </nav>

      {/* Members List */}
      <main className="bg-white rounded-[24px] shadow-xs border border-black/[0.04] overflow-hidden flex flex-col divide-y divide-[#E5E5EA]">
        {filteredMembers.length === 0 ? (
          <div className="p-8 text-center text-[#6E6E73] text-[15px] font-medium">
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
              className="flex items-center justify-between px-4 py-3.5 hover:bg-gray-50 active:bg-gray-100 cursor-pointer transition-colors tap-bounce"
              role="button"
              tabIndex={0}
            >
              {/* Left Column: Avatar + Full Name + Phone */}
              <div className="flex items-center space-x-3.5 min-w-0 pr-2">
                <div className="w-11 h-11 rounded-full bg-[#E8F2FF] text-[#007AFF] font-black text-[15px] flex items-center justify-center shrink-0">
                  {member.initials}
                </div>
                <div className="min-w-0">
                  <span className="text-[16px] font-extrabold text-[#1C1C1E] tracking-tight block leading-snug">
                    {member.fullName}
                  </span>
                  <span className="text-xs text-[#6E6E73] font-semibold block mt-0.5">
                    {member.phone}
                  </span>
                </div>
              </div>

              {/* Right Column: Status Pill + Amount + Chevron Right */}
              <div className="flex items-center space-x-2.5 shrink-0">
                {member.dueAmount > 0 ? (
                  <>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-black bg-[#FFECEB] text-[#B3261E]">
                      Pending
                    </span>
                    <span className="font-black text-[17px] text-[#1C1C1E] text-right min-w-[56px]">
                      {formatRupees(member.dueAmount)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-black bg-[#EAF5ED] text-[#1F7A38]">
                      Paid
                    </span>
                    <span className="font-black text-[17px] text-[#1C1C1E] text-right min-w-[56px]">
                      {formatRupees(0)}
                    </span>
                  </>
                )}

                <ChevronRightIcon size={16} strokeWidth={2.6} className="text-[#8E8E93]" />
              </div>
            </div>
          ))
        )}
      </main>
    </div>
  );
};
