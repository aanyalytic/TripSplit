import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Home,
  MapPin,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { canDeleteTrip, shortPlaceName } from '../lib/tripHelpers';
import { Trip } from '../types/trip';

interface TripsSidebarProps {
  trips: Trip[];
  activeTripId: string;
  isCloudMode: boolean;
  currentUserId?: string;
  currentUserEmail?: string | null;
  mobileOpen: boolean;
  desktopCollapsed: boolean;
  onCloseMobile: () => void;
  onToggleDesktopCollapse: () => void;
  onSelectTrip: (tripId: string) => void;
  onDeleteTrip: (trip: Trip) => Promise<void>;
  onGoToOpening: () => void;
  onLoadDemoTrip: () => Promise<void>;
}

const DRAWER_FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function TripsSidebar({
  trips,
  activeTripId,
  isCloudMode,
  currentUserId,
  currentUserEmail,
  mobileOpen,
  desktopCollapsed,
  onCloseMobile,
  onToggleDesktopCollapse,
  onSelectTrip,
  onDeleteTrip,
  onGoToOpening,
  onLoadDemoTrip,
}: TripsSidebarProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const drawerRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!mobileOpen) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frameId = window.requestAnimationFrame(() => {
      const drawerEl = drawerRef.current;
      if (!drawerEl) return;
      const first = drawerEl.querySelector<HTMLElement>(DRAWER_FOCUSABLE_SELECTOR);
      if (first) first.focus();
      else drawerEl.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
        return;
      }
      if (e.key === 'Tab') {
        const drawerEl = drawerRef.current;
        if (!drawerEl) return;
        const focusable = Array.from(
          drawerEl.querySelectorAll<HTMLElement>(DRAWER_FOCUSABLE_SELECTOR)
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && (document.activeElement === first || !drawerEl.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !drawerEl.contains(document.activeElement))) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [mobileOpen, onCloseMobile]);

  const handleConfirmDelete = async (trip: Trip) => {
    setDeletingId(trip.id);
    try {
      await onDeleteTrip(trip);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    try {
      await onLoadDemoTrip();
    } finally {
      setLoadingDemo(false);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border ts-theme-border rounded-2xl overflow-hidden shadow-xs">
      <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-slate-900 truncate">
            Saved Trips ({trips.length})
          </h2>
          <p className="text-[11px] text-slate-500 truncate">
            Switch, explore, or remove anytime
          </p>
        </div>

        <button
          type="button"
          aria-label="Close trips sidebar"
          onClick={mobileOpen ? onCloseMobile : onToggleDesktopCollapse}
          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg ts-press shrink-0"
        >
          {mobileOpen ? (
            <X className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>

      <div className="p-3 border-b border-slate-100 space-y-2">
        <button
          type="button"
          onClick={() => {
            onGoToOpening();
            onCloseMobile();
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white ts-accent-bg rounded-lg ts-press min-h-[38px]"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Plan New Trip
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
        {trips.length === 0 ? (
          <div className="py-8 px-3 text-center space-y-2.5">
            <MapPin className="w-6 h-6 ts-accent-text mx-auto opacity-80" aria-hidden="true" />
            <p className="text-xs text-slate-500">No saved trips yet.</p>
            <button
              type="button"
              disabled={loadingDemo}
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg ts-press"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              {loadingDemo ? 'Loading...' : 'Load Demo Trip'}
            </button>
          </div>
        ) : (
          trips.map((trip) => {
            const isActive = trip.id === activeTripId;
            const isConfirming = confirmDeleteId === trip.id;
            const isDeleting = deletingId === trip.id;
            const deletable = canDeleteTrip(trip, isCloudMode, currentUserId, currentUserEmail);

            return (
              <div
                key={trip.id}
                className={`rounded-xl border transition-colors ${
                  isActive
                    ? 'ts-soft-surface'
                    : 'bg-white border-transparent hover:border-slate-200 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-1.5 p-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTrip(trip.id);
                      onCloseMobile();
                    }}
                    className="flex-1 text-left min-w-0 ts-focus rounded"
                  >
                    <div
                      className={`text-xs font-semibold truncate ${
                        isActive ? 'ts-accent-text' : 'text-slate-900'
                      }`}
                    >
                      {trip.name}
                    </div>
                    <div className="text-[11px] text-slate-600 truncate mt-0.5">
                      {shortPlaceName(trip.origin)} → {shortPlaceName(trip.destination)}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-600 font-mono tabular-nums mt-1">
                      <span className="truncate">{trip.startDate}</span>
                      <span aria-hidden="true">·</span>
                      <span>{trip.baseCurrency}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-sans">
                        {trip.status === 'closed' ? 'Closed' : 'Active'}
                      </span>
                    </div>
                  </button>

                  {deletable && !isConfirming && (
                    <button
                      type="button"
                      aria-label={`Remove ${trip.name}`}
                      title="Remove trip"
                      onClick={() => setConfirmDeleteId(trip.id)}
                      className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors ts-press shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {isConfirming && (
                  <div className="mx-2.5 mb-2.5 px-2.5 py-2 bg-red-50 border border-red-200 rounded-lg space-y-1.5">
                    <p className="text-[11px] font-medium text-red-900">
                      Remove this trip?
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="flex-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded ts-press"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleConfirmDelete(trip)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 rounded ts-press disabled:opacity-50"
                      >
                        <Check className="w-3 h-3" />
                        {isDeleting ? '...' : 'Remove'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="p-3 border-t border-slate-100 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            onGoToOpening();
            onCloseMobile();
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 ts-press"
        >
          <Home className="w-3.5 h-3.5" aria-hidden="true" />
          Opening Page
        </button>

        <button
          type="button"
          disabled={loadingDemo}
          onClick={handleLoadDemo}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 ts-press"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          {isCloudMode ? 'Demo' : 'Reset Demo'}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent / collapsible side rail */}
      {!desktopCollapsed && (
        <aside
          aria-label="Saved trips side panel"
          className="hidden lg:block w-[264px] shrink-0 sticky top-[72px] max-h-[calc(100vh-92px)]"
        >
          {sidebarContent}
        </aside>
      )}

      {/* Mobile / Tablet slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            aria-hidden="true"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
          />
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Saved trips drawer"
            tabIndex={-1}
            className="relative z-10 w-[290px] max-w-[85vw] h-full p-3 focus:outline-none"
          >
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
