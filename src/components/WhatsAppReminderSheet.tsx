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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[420px] bg-white rounded-t-[32px] overflow-hidden flex flex-col max-h-[90vh] shadow-2xl ios-sheet-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab Handle */}
        <div className="w-10 h-1.5 rounded-full bg-slate-300 mx-auto mt-3 mb-1" />

        {/* Header */}
        <div className="px-5 py-3 flex items-center justify-between border-b border-[#E5E5EA]">
          <span className="text-[11px] font-extrabold text-[#6E6E73] uppercase tracking-wider">
            WHATSAPP FEE REMINDER
          </span>
          <button
            onClick={() => {
              playTaptic('light');
              onClose();
            }}
            type="button"
            aria-label="Close Reminder"
            className="w-8 h-8 rounded-full bg-[#F2F2F7] flex items-center justify-center text-[#6E6E73] hover:text-[#1C1C1E] tap-bounce cursor-pointer"
          >
            <CloseIcon size={16} strokeWidth={2.4} />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 overflow-y-auto no-scrollbar">
          {/* Member Highlight Card */}
          <div className="flex items-center space-x-3.5 bg-[#F2F2F7] p-3.5 rounded-2xl border border-[#E5E5EA]">
            <div className="w-12 h-12 rounded-full bg-[#E8F2FF] text-[#007AFF] font-black text-base flex items-center justify-center shrink-0">
              {member.initials}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-extrabold text-[#1C1C1E] text-[16px] leading-tight">
                {member.fullName}
              </h3>
              <p className="text-xs text-[#6E6E73] font-medium mt-0.5">
                {member.phone}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black bg-[#FFECEB] text-[#B3261E]">
                {dueStr} Due
              </span>
            </div>
          </div>

          {/* Chat Bubble Preview & Edit */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center px-1">
              <label className="text-[11px] font-bold text-[#6E6E73] uppercase tracking-wider">
                Message Preview (Editable)
              </label>
              <button
                type="button"
                onClick={handleCopy}
                className="text-xs font-bold text-[#007AFF] hover:underline cursor-pointer flex items-center space-x-1"
              >
                {copied ? (
                  <>
                    <CheckIcon size={13} strokeWidth={3} className="text-[#1F7A38]" />
                    <span className="text-[#1F7A38] font-bold">Copied</span>
                  </>
                ) : (
                  <span>Copy Text</span>
                )}
              </button>
            </div>

            <div className="bg-[#EAF5ED] border border-[#CEEAD6] rounded-2xl p-4 shadow-xs">
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                className="w-full bg-transparent text-[#1C1C1E] text-[14px] leading-relaxed resize-none outline-none font-medium"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 space-y-2">
            <button
              type="button"
              onClick={handleSend}
              className="w-full h-14 rounded-2xl bg-[#25D366] hover:bg-[#20BD5A] text-white font-extrabold text-[16px] flex items-center justify-center space-x-2.5 shadow-xs tap-bounce cursor-pointer"
            >
              <WhatsAppIcon size={22} color="#FFFFFF" />
              <span>Open in WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playTaptic('light');
                onClose();
              }}
              className="w-full h-12 rounded-2xl bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#6E6E73] font-bold text-[15px] tap-bounce cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
