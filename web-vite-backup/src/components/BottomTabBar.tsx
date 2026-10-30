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
      className="fixed sm:absolute bottom-0 left-0 right-0 w-full sm:max-w-xl md:max-w-2xl mx-auto bg-white/95 backdrop-blur-xl border-t border-[#F1F5F9] z-40"
      style={{ height: '64px' }}
      aria-label="Main Tab Navigation"
    >
      <div className="grid grid-cols-4 h-full items-center px-2 sm:px-6">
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
              className="flex flex-col items-center justify-center h-full min-h-[44px] tap-bounce-sm cursor-pointer select-none"
              type="button"
            >
              <div className={isActive ? 'tab-active-bounce' : ''}>
                <Icon
                  size={21}
                  strokeWidth={isActive ? 2.3 : 1.8}
                  color={isActive ? '#007AFF' : '#94A3B8'}
                  className="transition-colors duration-150"
                />
              </div>
              <span
                className="text-[11px] mt-1 tracking-tight transition-colors duration-150"
                style={{
                  color: isActive ? '#007AFF' : '#94A3B8',
                  fontWeight: isActive ? 600 : 400,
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
