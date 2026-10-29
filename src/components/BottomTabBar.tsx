import React from 'react';
import { useGym } from '../context/GymContext';
import { playTaptic } from '../utils/haptics';
import { HomeIcon, MembersIcon, PaymentsIcon, SettingsIcon } from './Icons';

export const BottomTabBar: React.FC = () => {
  const { activeTab, setActiveTab } = useGym();

  const tabs = [
    { id: 'overview' as const, label: 'Home', Icon: HomeIcon },
    { id: 'members' as const, label: 'Members', Icon: MembersIcon },
    { id: 'payments' as const, label: 'Payments', Icon: PaymentsIcon },
    { id: 'settings' as const, label: 'Settings', Icon: SettingsIcon },
  ];

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 max-w-[420px] mx-auto bg-white/95 backdrop-blur-xl border-t border-[#E5E5EA] z-40"
      style={{ height: '64px' }}
      aria-label="Main Tab Navigation"
    >
      <div className="grid grid-cols-4 h-full items-center">
        {tabs.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              onClick={() => {
                if (!isActive) {
                  playTaptic('light');
                  setActiveTab(id);
                }
              }}
              aria-label={label}
              className="flex flex-col items-center justify-center h-full min-h-[44px] tap-bounce cursor-pointer select-none"
              type="button"
            >
              <Icon
                size={22}
                strokeWidth={2}
                color={isActive ? '#007AFF' : '#8E8E93'}
                className="transition-colors"
              />
              <span
                className="text-[10px] mt-1 tracking-tight transition-colors"
                style={{
                  color: isActive ? '#007AFF' : '#8E8E93',
                  fontWeight: isActive ? 600 : 500,
                }}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
