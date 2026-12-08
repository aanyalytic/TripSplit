import { User } from 'firebase/auth';
import {
  LayoutDashboard,
  MapPin,
  PieChart,
  Plus,
  Receipt,
  Users,
} from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

export type ActiveTab = 'overview' | 'route' | 'expenses' | 'members' | 'settlement';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onGoHome: () => void;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onNewTrip: () => void;
}

const NAV_ITEMS: {
  id: ActiveTab;
  shortLabel: string;
  extendedSuffix: string;
  Icon: typeof LayoutDashboard;
}[] = [
  {
    id: 'overview',
    shortLabel: 'Overview',
    extendedSuffix: ' & Estimator',
    Icon: LayoutDashboard,
  },
  {
    id: 'route',
    shortLabel: 'Route',
    extendedSuffix: ' & Stops',
    Icon: MapPin,
  },
  {
    id: 'expenses',
    shortLabel: 'Expenses',
    extendedSuffix: ' & Splits',
    Icon: Receipt,
  },
  {
    id: 'members',
    shortLabel: 'Members',
    extendedSuffix: ' & Roles',
    Icon: Users,
  },
  {
    id: 'settlement',
    shortLabel: 'Settlement',
    extendedSuffix: ' & Insights',
    Icon: PieChart,
  },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onGoHome,
  user,
  authLoading,
  onSignIn,
  onNewTrip,
}: TopBarProps) {
  return (
    <>
      <header className="sticky top-0 z-30 ts-header-glass backdrop-blur-md border-b">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand wordmark */}
          <button
            type="button"
            onClick={onGoHome}
            title="Back to TripSplit opening page"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 ts-focus rounded px-1 -ml-1 ts-press"
          >
            TripSplit
          </button>

          {/* Zone 2: 5 single-line text nav links */}
          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-5 xl:gap-6 text-[13px] font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-4 transition-colors whitespace-nowrap shrink-0 ts-focus ts-press ${
                    isActive
                      ? 'text-slate-950 font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>
                    {item.shortLabel}
                    <span className="hidden xl:inline">{item.extendedSuffix}</span>
                  </span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full"
                      style={{ backgroundColor: 'var(--ts-accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={onNewTrip}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white ts-accent-bg ts-press rounded-lg whitespace-nowrap shrink-0 min-h-[40px] ts-focus shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                New Trip
              </button>
            ) : (
              <GoogleSignInButton
                disabled={authLoading}
                label={authLoading ? 'Connecting...' : 'Sign in with Google'}
                onClick={onSignIn}
              />
            )}
          </div>
        </div>
      </header>

      {/* Mobile thumb-zone bottom navigation bar */}
      <nav
        aria-label="Mobile sections"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 ts-header-glass backdrop-blur-md border-t px-1 flex items-center justify-around shadow-[0_-4px_20px_-8px_rgba(15,23,42,0.12)]"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const Icon = item.Icon;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
              className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] text-[10px] font-medium transition-colors ts-press ${
                isActive ? 'ts-accent-text font-semibold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-[2.5px] rounded-b-full"
                  style={{ backgroundColor: 'var(--ts-accent)' }}
                />
              )}
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="truncate">{item.id === 'settlement' ? 'Settle' : item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
