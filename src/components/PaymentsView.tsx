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
    <div className="w-full flex flex-col px-5 sm:px-7 pt-3 pb-8 select-none">
      {/* Header Section */}
      <header className="flex items-center justify-between pt-1 pb-2">
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-slate-900">
          Payments
        </h1>

        <button
          onClick={() => {
            playTaptic('medium');
            onOpenRecord();
          }}
          aria-label="Add Payment"
          className="w-9 h-9 rounded-full bg-blue-600 shadow-xs flex items-center justify-center text-white btn-primary-interactive cursor-pointer"
          type="button"
        >
          <PlusIcon size={18} strokeWidth={2.2} />
        </button>
      </header>

      {/* Main Content Space */}
      <div className="space-y-4 pt-1">
        {/* Month Navigation Selector */}
        <section aria-label="Month Navigation" className="flex justify-center">
          <div className="inline-flex items-center bg-white px-3.5 py-1.5 rounded-full border border-slate-200/80 shadow-xs space-x-2.5 text-xs sm:text-sm font-medium text-slate-700">
            <button
              onClick={() => {
                playTaptic('light');
                setMonthIndex((prev) => Math.min(months.length - 1, prev + 1));
              }}
              aria-label="Previous Month"
              className="p-1 text-slate-400 hover:text-blue-600 transition-colors cursor-pointer"
              type="button"
            >
              <ChevronLeftIcon size={15} strokeWidth={2} />
            </button>

            <div className="flex items-center space-x-1.5">
              <CalendarIcon size={14} strokeWidth={2} className="text-blue-600" />
              <span className="font-semibold text-slate-800">{currentMonthName}</span>
            </div>

            <button
              onClick={() => {
                playTaptic('light');
                setMonthIndex((prev) => Math.max(0, prev - 1));
              }}
              aria-label="Next Month"
              className="p-1 text-slate-400 hover:text-blue-600 transition-colors cursor-pointer"
              type="button"
            >
              <ChevronRightIcon size={15} strokeWidth={2} />
            </button>
          </div>
        </section>

        {/* Financial Summary Card (Airy Light Card) */}
        <section className="bg-white rounded-3xl p-5 sm:p-6 card-shadow border border-slate-100 space-y-4">
          <div className="flex justify-between items-start">
            {/* Total Collected */}
            <div>
              <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase block">
                TOTAL COLLECTED
              </span>
              <div className="flex items-baseline space-x-2 mt-0.5">
                <span className="text-[26px] sm:text-[30px] font-bold text-slate-900 tracking-tight">
                  {formatRupees(stats.totalCollected)}
                </span>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-600">
                  +12%
                </span>
              </div>
            </div>

            {/* Outstanding */}
            <div className="text-right">
              <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase block">
                OUTSTANDING
              </span>
              <div className="mt-0.5">
                <span className="text-[22px] sm:text-[24px] font-bold text-rose-600 tracking-tight block">
                  {formatRupees(stats.totalPending)}
                </span>
              </div>
            </div>
          </div>

          {/* Settlement Ratio & Progress Bar */}
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between text-xs font-medium text-slate-400">
              <span>Settlement Ratio</span>
              <span className="font-semibold text-slate-700">{stats.settlementRatio}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden flex">
              <div
                className="bg-emerald-500 h-full rounded-l-full transition-all duration-300"
                style={{ width: `${stats.settlementRatio}%` }}
              />
              <div
                className="bg-rose-400 h-full rounded-r-full transition-all duration-300"
                style={{ width: `${Math.max(0, 100 - stats.settlementRatio)}%` }}
              />
            </div>
          </div>

          {/* UPI / Cash Sub-Cards Row */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            {/* UPI Digital Card */}
            <div className="flex items-center space-x-3 p-3 rounded-2xl bg-slate-50/80 border border-slate-100">
              <div className="w-8 h-8 rounded-xl bg-white text-blue-600 flex items-center justify-center shrink-0 shadow-xs border border-blue-100">
                <UpiIcon size={16} strokeWidth={2} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-600">
                  UPI DIGITAL
                </p>
                <p className="text-sm sm:text-[15px] font-semibold text-slate-800">
                  {formatRupees(stats.upiTotal)}
                </p>
              </div>
            </div>

            {/* Cash Desk Card */}
            <div className="flex items-center space-x-3 p-3 rounded-2xl bg-slate-50/80 border border-slate-100">
              <div className="w-8 h-8 rounded-xl bg-white text-emerald-600 flex items-center justify-center shrink-0 shadow-xs border border-emerald-100">
                <CashIcon size={16} strokeWidth={2} />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600">
                  CASH DESK
                </p>
                <p className="text-sm sm:text-[15px] font-semibold text-slate-800">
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
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium shadow-xs transition-all cursor-pointer tap-bounce-sm ${
              filterMode === 'ALL'
                ? 'bg-blue-600 text-white'
                : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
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
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer tap-bounce-sm ${
              filterMode === 'UPI'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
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
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer tap-bounce-sm ${
              filterMode === 'CASH'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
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
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer tap-bounce-sm ${
              filterMode === 'PARTIAL'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50'
            }`}
            type="button"
          >
            Partial
          </button>
        </section>

        {/* Today Group */}
        {todayList.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider px-1">
              TODAY
            </h2>
            <div className="bg-white rounded-3xl card-shadow border border-slate-100 overflow-hidden divide-y divide-slate-100">
              {todayList.map((tx) => (
                <div
                  key={tx.id}
                  onClick={() => handleRowClick(tx)}
                  className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-slate-50/60 active:bg-slate-100/60 cursor-pointer transition-colors tap-bounce"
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
                      className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 font-semibold text-sm flex items-center justify-center shrink-0 hover:scale-105 transition-transform"
                      title="View Member Profile"
                    >
                      {tx.memberInitials}
                    </button>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-slate-800 leading-snug">
                        {tx.memberName}
                      </p>
                      <p className="text-xs text-slate-400 font-normal mt-0.5">
                        {tx.subMode} • {tx.time} •{' '}
                        <span className="font-mono text-blue-600 font-medium">
                          {tx.receiptNumber}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <div className="text-right">
                      <span className="text-[15px] sm:text-[16px] font-semibold text-slate-900 block">
                        {formatRupees(tx.amount)}
                      </span>
                      {tx.status === 'PARTIAL' ? (
                        <span className="text-[11px] font-medium text-rose-600">
                          Due {formatRupees(tx.remainingBalance)}
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-emerald-600">
                          Cleared
                        </span>
                      )}
                    </div>
                    <RowChevron size={14} strokeWidth={2} className="text-slate-300" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Yesterday / Earlier Group */}
        {yesterdayList.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider px-1">
              YESTERDAY
            </h2>
            <div className="bg-white rounded-3xl card-shadow border border-slate-100 overflow-hidden divide-y divide-slate-100">
              {yesterdayList.map((tx) => (
                <div
                  key={tx.id}
                  onClick={() => handleRowClick(tx)}
                  className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-slate-50/60 active:bg-slate-100/60 cursor-pointer transition-colors tap-bounce"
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
                      className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 font-semibold text-sm flex items-center justify-center shrink-0 hover:scale-105 transition-transform"
                      title="View Member Profile"
                    >
                      {tx.memberInitials}
                    </button>
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-slate-800 leading-snug">
                        {tx.memberName}
                      </p>
                      <p className="text-xs text-slate-400 font-normal mt-0.5">
                        {tx.subMode} • {tx.time} •{' '}
                        <span className="font-mono text-blue-600 font-medium">
                          {tx.receiptNumber}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <div className="text-right">
                      <span className="text-[15px] sm:text-[16px] font-semibold text-slate-900 block">
                        {formatRupees(tx.amount)}
                      </span>
                      {tx.status === 'PARTIAL' ? (
                        <span className="text-[11px] font-medium text-rose-600">
                          Due {formatRupees(tx.remainingBalance)}
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-emerald-600">
                          Cleared
                        </span>
                      )}
                    </div>
                    <RowChevron size={14} strokeWidth={2} className="text-slate-300" />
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
