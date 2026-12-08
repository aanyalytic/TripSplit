import { User } from 'firebase/auth';
import {
  CloudRain,
  Compass,
  Lock,
  LogOut,
  MountainSnow,
  PanelLeft,
  Plus,
  RotateCcw,
  Sun,
  Unlock,
  UserPlus,
  Waves,
} from 'lucide-react';
import { WORLD_CURRENCIES } from '../lib/currency';
import { WeatherTheme, WeatherThemeId } from '../lib/weatherTheme';
import { Trip } from '../types/trip';

interface WorkspaceToolbarProps {
  tripList: Trip[];
  activeTrip: Trip | null;
  isCloudMode: boolean;
  isTripAdmin: boolean;
  sidebarCollapsed: boolean;
  displayCurrency: string;
  weatherTheme: WeatherTheme;
  user: User | null;
  onToggleSidebar: () => void;
  onSelectTrip: (tripId: string) => void;
  onChangeCurrency: (currency: string) => void;
  onNewTrip: () => void;
  onOpenJoin: () => void;
  onLoadDemo: () => void;
  onOpenStatusModal: () => void;
  onSignOut: () => void;
}

function ThemeAtmosphereIcon({ themeId }: { themeId: WeatherThemeId }) {
  switch (themeId) {
    case 'sunny':
      return <Sun className="w-3.5 h-3.5 ts-accent-text shrink-0" aria-hidden="true" />;
    case 'coastal':
      return <Waves className="w-3.5 h-3.5 ts-accent-text shrink-0" aria-hidden="true" />;
    case 'alpine':
      return <MountainSnow className="w-3.5 h-3.5 ts-accent-text shrink-0" aria-hidden="true" />;
    case 'rainy':
      return <CloudRain className="w-3.5 h-3.5 ts-accent-text shrink-0" aria-hidden="true" />;
    default:
      return <Compass className="w-3.5 h-3.5 ts-accent-text shrink-0" aria-hidden="true" />;
  }
}

export function WorkspaceToolbar({
  tripList,
  activeTrip,
  isCloudMode,
  isTripAdmin,
  sidebarCollapsed,
  displayCurrency,
  weatherTheme,
  user,
  onToggleSidebar,
  onSelectTrip,
  onChangeCurrency,
  onNewTrip,
  onOpenJoin,
  onLoadDemo,
  onOpenStatusModal,
  onSignOut,
}: WorkspaceToolbarProps) {
  return (
    <div className="ts-toolbar-glass backdrop-blur-sm border-b">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg ts-press ${
              sidebarCollapsed ? '' : 'lg:hidden'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Trips ({tripList.length})</span>
          </button>

          {tripList.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="trip-selector" className="text-xs font-medium text-slate-600">
                Trip:
              </label>
              <select
                id="trip-selector"
                value={activeTrip?.id ?? ''}
                onChange={(e) => onSelectTrip(e.target.value)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg ts-input max-w-[260px] sm:max-w-xs truncate"
              >
                {tripList.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.origin} → {t.destination})
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTrip && (
            <div className="flex items-center gap-2">
              <label htmlFor="display-currency" className="text-xs font-medium text-slate-600">
                Currency:
              </label>
              <select
                id="display-currency"
                value={displayCurrency}
                onChange={(e) => onChangeCurrency(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded-lg ts-input"
              >
                {WORLD_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTrip && (
            <div
              className="hidden sm:flex items-center gap-1.5 text-xs text-slate-600 pl-2 border-l border-slate-200"
              title={`Adaptive theme: ${weatherTheme.label} (${weatherTheme.atmosphereHint})`}
            >
              <ThemeAtmosphereIcon themeId={weatherTheme.id} />
              <span className="font-medium text-slate-800">{weatherTheme.label}</span>
              <span aria-hidden="true" className="text-slate-400">
                ·
              </span>
              <span className="text-slate-600 truncate max-w-[180px]">
                {weatherTheme.atmosphereHint}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCloudMode && (
            <button
              type="button"
              onClick={onNewTrip}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg ts-press"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              New Trip
            </button>
          )}

          <button
            type="button"
            onClick={onOpenJoin}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg ts-press"
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            Join via Code
          </button>

          <button
            type="button"
            onClick={onLoadDemo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg ts-press"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            {isCloudMode ? 'Load Demo' : 'Reset Demo'}
          </button>

          {activeTrip && isTripAdmin && (
            <button
              type="button"
              onClick={onOpenStatusModal}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ts-press ${
                activeTrip.status === 'active'
                  ? 'text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200'
                  : 'ts-soft-surface ts-accent-text border hover:opacity-90'
              }`}
            >
              {activeTrip.status === 'active' ? (
                <>
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Close Trip
                </>
              ) : (
                <>
                  <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                  Reopen Trip
                </>
              )}
            </button>
          )}

          {user && (
            <div className="flex items-center gap-2 pl-2 border-l border-slate-200 text-xs text-slate-600">
              <span className="truncate max-w-[140px]">{user.displayName || user.email}</span>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg ts-press"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
