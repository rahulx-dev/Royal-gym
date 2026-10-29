import React, { useState, useEffect } from 'react';
import { Member } from '../types';
import { formatRupees, getWhatsAppPhone } from '../utils/format';
import { playTaptic } from '../utils/haptics';
import { useGym } from '../context/GymContext';
import { WhatsAppIcon, CloseIcon, CheckIcon } from './Icons';

interface WhatsAppReminderSheetProps {
  member: Member | null;
  onClose: () => void;
}

export const WhatsAppReminderSheet: React.FC<WhatsAppReminderSheetProps> = ({
  member,
  onClose,
}) => {
  const { settings } = useGym();
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (member) {
      const dueStr = formatRupees(member.dueAmount);
      const defaultText = `Namaste ${member.fullName} ji,\n\nGreeting from *${settings.gymName}*.\n\nYour membership fee balance of *${dueStr}* is pending (${member.dueStatusText}). Kindly clear your dues at the gym counter.\n\nThank you!`;
      setMessage(defaultText);
      setCopied(false);
    }
  }, [member, settings.gymName]);

  if (!member) return null;

  const dueStr = formatRupees(member.dueAmount);
  const phone = getWhatsAppPhone(member.phone);
  const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

  const handleCopy = () => {
    playTaptic('light');
    try {
      navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };

  const handleSend = () => {
    playTaptic('success');
    window.open(waUrl, '_blank');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs select-none p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col max-h-[90vh] sm:max-h-[85vh] shadow-2xl ios-sheet-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab Handle (Mobile only) */}
        <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto mt-2.5 mb-1 sm:hidden" />

        {/* Header */}
        <div className="px-5 py-3 flex items-center justify-between border-b border-slate-100">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            WHATSAPP FEE REMINDER
          </span>
          <button
            onClick={() => {
              playTaptic('light');
              onClose();
            }}
            type="button"
            aria-label="Close Reminder"
            className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-800 tap-bounce cursor-pointer"
          >
            <CloseIcon size={14} strokeWidth={2} />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto no-scrollbar">
          {/* Member Highlight Card */}
          <div className="flex items-center space-x-3.5 bg-slate-50/80 p-3 rounded-2xl border border-slate-100">
            <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 font-semibold text-sm flex items-center justify-center shrink-0">
              {member.initials}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-slate-800 text-[15px] leading-tight">
                {member.fullName}
              </h3>
              <p className="text-xs text-slate-400 font-normal mt-0.5">
                {member.phone ? member.phone : 'No phone number'}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-600 border border-rose-100">
                {dueStr} Due
              </span>
            </div>
          </div>

          {/* Chat Bubble Preview & Edit */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center px-1">
              <label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                Message Preview (Editable)
              </label>
              <button
                type="button"
                onClick={handleCopy}
                className="text-xs font-medium text-blue-600 hover:underline cursor-pointer flex items-center space-x-1"
              >
                {copied ? (
                  <>
                    <CheckIcon size={12} strokeWidth={2.4} className="text-emerald-600" />
                    <span className="text-emerald-600 font-medium">Copied</span>
                  </>
                ) : (
                  <span>Copy Text</span>
                )}
              </button>
            </div>

            <div className="bg-emerald-50/50 border border-emerald-100 rounded-2xl p-3.5 shadow-xs">
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={4}
                className="w-full bg-transparent text-slate-800 text-[13.5px] leading-relaxed resize-none outline-none font-normal"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-1 space-y-2">
            {phone ? (
              <button
                type="button"
                onClick={handleSend}
                className="w-full h-12 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] text-white font-semibold text-sm flex items-center justify-center space-x-2 shadow-xs btn-primary-interactive cursor-pointer"
              >
                <WhatsAppIcon size={19} color="#FFFFFF" />
                <span>Open in WhatsApp</span>
              </button>
            ) : (
              <div className="w-full p-3 rounded-2xl bg-amber-50 border border-amber-200/80 text-center text-xs font-medium text-amber-800">
                No phone number recorded for this member. Copy the text above to share manually.
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                playTaptic('light');
                onClose();
              }}
              className="w-full h-11 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium text-sm tap-bounce cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
