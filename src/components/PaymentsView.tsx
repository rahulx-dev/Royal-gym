import React, { useState, useMemo } from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { formatRupees } from '../utils/format';
import { PaymentTransaction } from '../types';
import {
  PlusIcon,
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  UpiIcon,
  CashIcon,
  ChevronRightIcon as RowChevron,
} from './Icons';
import { ReceiptSheet } from './ReceiptSheet';

interface PaymentsViewProps {
  onOpenRecord: () => void;
  onOpenMemberDetail: (memberId: string) => void;
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({
  onOpenRecord,
  onOpenMemberDetail,
}) => {
  const { payments, stats } = useGym();
  const [filterMode, setFilterMode] = useState<'ALL' | 'UPI' | 'CASH' | 'PARTIAL'>('ALL');
  const [monthIndex, setMonthIndex] = useState(0);
  const [selectedTx, setSelectedTx] = useState<PaymentTransaction | null>(null);

  const months = ['October 2026', 'September 2026', 'August 2026'];
  const currentMonthName = months[monthIndex] || 'October 2026';

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (filterMode === 'UPI') return p.mode === 'UPI';
      if (filterMode === 'CASH') return p.mode === 'CASH';
      if (filterMode === 'PARTIAL') return p.status === 'PARTIAL';
      return true;
    });
  }, [payments, filterMode]);

  const todayList = filteredPayments.filter((p) => p.dateGroup === 'TODAY');
  const yesterdayList = filteredPayments.filter(
    (p) => p.dateGroup === 'YESTERDAY' || p.dateGroup === 'EARLIER'
  );

  const handleRowClick = (tx: PaymentTransaction) => {
    playTaptic('light');
    setSelectedTx(tx);
  };

  return (
    <div className="w-full flex flex-col px-5 pt-3 select-none">
      {/* Header Section */}
      <header className="flex items-center justify-between pt-1 pb-2">
        <h1 className="text-[34px] font-black tracking-[-0.035em] text-[#1C1C1E]">
          Payments
        </h1>

        <button
          onClick={() => {
            playTaptic('medium');
            onOpenRecord();
          }}
          aria-label="Add Payment"
          className="w-10 h-10 rounded-full bg-[#007AFF] shadow-xs flex items-center justify-center text-white active:scale-95 transition-transform tap-bounce cursor-pointer"
          type="button"
        >
          <PlusIcon size={20} strokeWidth={2.6} />
        </button>
      </header>

      {/* Main Content Space */}
      <div className="space-y-4 pt-1">
        {/* Month Navigation Selector */}
        <section aria-label="Month Navigation" className="flex justify-center">
          <div className="inline-flex items-center bg-white px-4 py-1.5 rounded-full border border-[#E5E5EA] shadow-xs space-x-3 text-sm font-bold text-[#1C1C1E]">
            <button
              onClick={() => {
                playTaptic('light');
                setMonthIndex((prev) => Math.min(months.length - 1, prev + 1));
              }}
              aria-label="Previous Month"
              className="p-1 text-[#6E6E73] hover:text-[#007AFF] transition-colors cursor-pointer"
              type="button"
            >
              <ChevronLeftIcon size={16} strokeWidth={2.6} />
            </button>

            <div className="flex items-center space-x-2">
              <CalendarIcon size={15} strokeWidth={2.2} className="text-[#007AFF]" />
              <span className="text-[14px] font-bold">{currentMonthName}</span>
            </div>

            <button
              onClick={() => {
                playTaptic('light');
                setMonthIndex((prev) => Math.max(0, prev - 1));
              }}
              aria-label="Next Month"
              className="p-1 text-[#6E6E73] hover:text-[#007AFF] transition-colors cursor-pointer"
              type="button"
            >
              <ChevronRightIcon size={16} strokeWidth={2.6} />
            </button>
          </div>
        </section>

        {/* Financial Summary Card */}
        <section className="bg-white rounded-[26px] p-5 shadow-xs border border-black/[0.04] space-y-4">
          <div className="flex justify-between items-start">
            {/* Total Collected */}
            <div>
              <span className="text-[11px] font-extrabold tracking-wider text-[#6E6E73] uppercase block">
                TOTAL COLLECTED
              </span>
              <div className="flex items-baseline space-x-2 mt-0.5">
                <span className="text-[30px] font-black text-[#1C1C1E] tracking-tight">
                  {formatRupees(stats.totalCollected)}
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-[#EAF5ED] text-[#1F7A38]">
                  +12%
                </span>
              </div>
            </div>

            {/* Outstanding */}
            <div className="text-right">
              <span className="text-[11px] font-extrabold tracking-wider text-[#6E6E73] uppercase block">
                OUTSTANDING
              </span>
              <div className="mt-0.5">
                <span className="text-[24px] font-black text-[#B3261E] tracking-tight block">
                  {formatRupees(stats.totalPending)}
                </span>
              </div>
            </div>
          </div>

          {/* Settlement Ratio & Progress Bar */}
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-xs font-bold text-[#6E6E73]">
              <span>Settlement Ratio</span>
              <span className="font-black text-[#1C1C1E]">{stats.settlementRatio}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#E5E5EA] overflow-hidden flex">
              <div
                className="bg-[#34C759] h-full rounded-l-full transition-all duration-300"
                style={{ width: `${stats.settlementRatio}%` }}
              />
              <div
                className="bg-[#FF3B30] h-full rounded-r-full transition-all duration-300"
                style={{ width: `${Math.max(0, 100 - stats.settlementRatio)}%` }}
              />
            </div>
          </div>

          {/* UPI / Cash Sub-Cards Row */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            {/* UPI Digital Card */}
            <div className="flex items-center space-x-3 p-3 rounded-2xl bg-[#F2F2F7] border border-[#E5E5EA]">
              <div className="w-9 h-9 rounded-xl bg-white text-[#007AFF] flex items-center justify-center shrink-0 shadow-xs border border-blue-100">
                <UpiIcon size={18} strokeWidth={2} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-wider text-[#007AFF]">
                  UPI DIGITAL
                </p>
                <p className="text-[16px] font-black text-[#1C1C1E]">
                  {formatRupees(stats.upiTotal)}
                </p>
              </div>
            </div>

            {/* Cash Desk Card */}
            <div className="flex items-center space-x-3 p-3 rounded-2xl bg-[#F2F2F7] border border-[#E5E5EA]">
              <div className="w-9 h-9 rounded-xl bg-white text-[#1F7A38] flex items-center justify-center shrink-0 shadow-xs border border-green-100">
                <CashIcon size={18} strokeWidth={2} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-wider text-[#1F7A38]">
                  CASH DESK
                </p>
                <p className="text-[16px] font-black text-[#1C1C1E]">
                  {formatRupees(stats.cashTotal)}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Transaction Filter Chips */}
        <section aria-label="Transaction Filters" className="flex items-center space-x-2 pt-1 pb-1">
          <button
            onClick={() => {
              playTaptic('light');
              setFilterMode('ALL');
            }}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer ${
              filterMode === 'ALL'
                ? 'bg-[#007AFF] text-white'
                : 'bg-white text-[#6E6E73] border border-[#E5E5EA]'
            }`}
            type="button"
          >
            All ({payments.length})
          </button>

          <button
            onClick={() => {
              playTaptic('light');
              setFilterMode('UPI');
            }}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              filterMode === 'UPI'
                ? 'bg-[#007AFF] text-white shadow-xs'
                : 'bg-white text-[#6E6E73] border border-[#E5E5EA]'
            }`}
            type="button"
          >
            UPI
          </button>

          <button
            onClick={() => {
              playTaptic('light');
              setFilterMode('CASH');
            }}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              filterMode === 'CASH'
                ? 'bg-[#007AFF] text-white shadow-xs'
                : 'bg-white text-[#6E6E73] border border-[#E5E5EA]'
            }`}
            type="button"
          >
            Cash
          </button>

          <button
            onClick={() => {
              playTaptic('light');
              setFilterMode('PARTIAL');
            }}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              filterMode === 'PARTIAL'
                ? 'bg-[#007AFF] text-white shadow-xs'
                : 'bg-white text-[#6E6E73] border border-[#E5E5EA]'
            }`}
            type="button"
          >
            Partial
          </button>
        </section>

        {/* Today Group (Tappable rows that open Receipt Sheet) */}
        {todayList.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-[12px] font-black text-[#6E6E73] uppercase tracking-wider px-1">
              TODAY
            </h2>
            <div className="bg-white rounded-[24px] shadow-xs border border-black/[0.04] overflow-hidden divide-y divide-[#E5E5EA]">
              {todayList.map((tx) => (
                <div
                  key={tx.id}
                  onClick={() => handleRowClick(tx)}
                  className="flex items-center justify-between p-3.5 hover:bg-gray-50 active:bg-gray-100 cursor-pointer transition-colors tap-bounce"
                  role="button"
                  tabIndex={0}
                >
                  <div className="flex items-center space-x-3.5 min-w-0 pr-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playTaptic('light');
                        onOpenMemberDetail(tx.memberId);
                      }}
                      className="w-10 h-10 rounded-full bg-[#E8F2FF] text-[#007AFF] font-black text-sm flex items-center justify-center shrink-0 hover:scale-105 transition-transform"
                      title="View Member"
                    >
                      {tx.memberInitials}
                    </button>
                    <div className="min-w-0">
                      <p className="text-[15px] font-extrabold text-[#1C1C1E] leading-snug">
                        {tx.memberName}
                      </p>
                      <p className="text-xs text-[#6E6E73] font-medium mt-0.5">
                        {tx.subMode} • {tx.time} •{' '}
                        <span className="font-mono font-bold text-[#007AFF]">
                          {tx.receiptNumber}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <div className="text-right">
                      <span className="text-[17px] font-black text-[#1C1C1E] block">
                        {formatRupees(tx.amount)}
                      </span>
                      {tx.status === 'PARTIAL' ? (
                        <span className="text-[11px] font-extrabold text-[#B3261E]">
                          Due {formatRupees(tx.remainingBalance)}
                        </span>
                      ) : (
                        <span className="text-[11px] font-extrabold text-[#1F7A38]">
                          Cleared
                        </span>
                      )}
                    </div>
                    <RowChevron size={15} strokeWidth={2.4} className="text-[#8E8E93]" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Yesterday / Earlier Group */}
        {yesterdayList.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-[12px] font-black text-[#6E6E73] uppercase tracking-wider px-1">
              YESTERDAY
            </h2>
            <div className="bg-white rounded-[24px] shadow-xs border border-black/[0.04] overflow-hidden divide-y divide-[#E5E5EA]">
              {yesterdayList.map((tx) => (
                <div
                  key={tx.id}
                  onClick={() => handleRowClick(tx)}
                  className="flex items-center justify-between p-3.5 hover:bg-gray-50 active:bg-gray-100 cursor-pointer transition-colors tap-bounce"
                  role="button"
                  tabIndex={0}
                >
                  <div className="flex items-center space-x-3.5 min-w-0 pr-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playTaptic('light');
                        onOpenMemberDetail(tx.memberId);
                      }}
                      className="w-10 h-10 rounded-full bg-[#E8F2FF] text-[#007AFF] font-black text-sm flex items-center justify-center shrink-0 hover:scale-105 transition-transform"
                      title="View Member"
                    >
                      {tx.memberInitials}
                    </button>
                    <div className="min-w-0">
                      <p className="text-[15px] font-extrabold text-[#1C1C1E] leading-snug">
                        {tx.memberName}
                      </p>
                      <p className="text-xs text-[#6E6E73] font-medium mt-0.5">
                        {tx.subMode} • {tx.time} •{' '}
                        <span className="font-mono font-bold text-[#007AFF]">
                          {tx.receiptNumber}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <div className="text-right">
                      <span className="text-[17px] font-black text-[#1C1C1E] block">
                        {formatRupees(tx.amount)}
                      </span>
                      {tx.status === 'PARTIAL' ? (
                        <span className="text-[11px] font-extrabold text-[#B3261E]">
                          Due {formatRupees(tx.remainingBalance)}
                        </span>
                      ) : (
                        <span className="text-[11px] font-extrabold text-[#1F7A38]">
                          Cleared
                        </span>
                      )}
                    </div>
                    <RowChevron size={15} strokeWidth={2.4} className="text-[#8E8E93]" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Official Receipt Bottom Sheet */}
      <ReceiptSheet
        transaction={selectedTx}
        onClose={() => setSelectedTx(null)}
        onViewMember={(memberId) => {
          setSelectedTx(null);
          onOpenMemberDetail(memberId);
        }}
      />
    </div>
  );
};
