import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { AlertCircle, Compass, X } from 'lucide-react';
import { auth, signInWithGoogle } from './firebase';
import { getBrowserTimeZone, getLiveClockSnapshot } from './lib/dateProgress';
import { buildNewSandboxBundle } from './lib/tripHelpers';
import {
  applyDestinationToStops,
  deriveTripDatesFromStops,
  findFinalDestinationStop,
} from './lib/routeEngine';
import { computeTripAnalytics } from './lib/splitEngine';
import { buildRajasthanDemoBundle, DEMO_TRIP_ID } from './lib/demoData';
import { resolveWeatherTheme } from './lib/weatherTheme';
import {
  createTripInFirestore,
  deleteExpenseInFirestore,
  deleteMemberInFirestore,
  deleteTripInFirestore,
  ensureUserProfile,
  fetchOneTimeTripCount,
  joinTripByCodeInFirestore,
  loadSandboxBundles,
  makeSafeId,
  saveExpenseInFirestore,
  saveMemberInFirestore,
  saveSandboxBundles,
  seedRajasthanDemoToFirestore,
  subscribeTripDetails,
  subscribeUserTrips,
  syncStopsInFirestore,
  syncTripInviteDestinationInFirestore,
  updateTripInFirestore,
} from './services/tripService';
import {
  GenderOption,
  Trip,
  TripBundle,
  TripExpense,
  TripMember,
  TripStop,
} from './types/trip';
import { ActiveTab, TopBar } from './components/TopBar';
import { OverviewView } from './components/OverviewView';
import { RoutePlannerView } from './components/RoutePlannerView';
import { ExpensesView } from './components/ExpensesView';
import { MembersView } from './components/MembersView';
import { SettlementView } from './components/SettlementView';
import { CreateTripModal, JoinTripModal } from './components/TripModals';
import { TripWeatherLoader, TripWeatherState } from './components/TripWeatherLoader';
import { OpeningPage } from './components/OpeningPage';
import { TripsSidebar } from './components/TripsSidebar';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import { TripStatusModal } from './components/TripStatusModal';

const SANDBOX_ACTIVE_TRIP_KEY = 'tripsplit_active_sandbox_trip_v1';
const CLOUD_ACTIVE_TRIP_KEY = 'tripsplit_active_cloud_trip_v1';
const ACTIVE_TAB_KEY = 'tripsplit_active_tab_v1';

const EMPTY_MEMBERS: TripMember[] = [];
const EMPTY_STOPS: TripStop[] = [];
const EMPTY_EXPENSES: TripExpense[] = [];

function readStoredString(key: string, fallback = ''): string {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeStoredString(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  // Live date & clock tracking (auto-updates as days/minutes pass)
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const activeTimeZone = useMemo(() => getBrowserTimeZone(), []);

  const [viewMode, setViewMode] = useState<'opening' | 'workspace'>('opening');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const saved = readStoredString(ACTIVE_TAB_KEY, 'overview');
    return ['overview', 'route', 'expenses', 'members', 'settlement'].includes(saved)
      ? (saved as ActiveTab)
      : 'overview';
  });
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Cloud Firestore state (when signed in)
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudTrips, setCloudTrips] = useState<Trip[]>([]);
  const [activeCloudTripId, setActiveCloudTripId] = useState<string>(() =>
    readStoredString(CLOUD_ACTIVE_TRIP_KEY, '')
  );
  const [cloudMembers, setCloudMembers] = useState<TripMember[]>([]);
  const [cloudStops, setCloudStops] = useState<TripStop[]>([]);
  const [cloudExpenses, setCloudExpenses] = useState<TripExpense[]>([]);

  // Local Sandbox state (immediate evaluator access before sign-in)
  const [sandboxBundles, setSandboxBundles] = useState<TripBundle[]>(() => loadSandboxBundles());
  const [activeSandboxTripId, setActiveSandboxTripId] = useState<string>(() => {
    const bundles = loadSandboxBundles();
    const savedId = readStoredString(SANDBOX_ACTIVE_TRIP_KEY, '');
    if (savedId && bundles.some((b) => b.trip.id === savedId)) {
      return savedId;
    }
    return bundles[0]?.trip.id ?? '';
  });

  // Currency display override (defaults to active trip baseCurrency)
  const [displayCurrency, setDisplayCurrency] = useState<string>('INR');

  // Modals
  const [createTripOpen, setCreateTripOpen] = useState(false);
  const [joinTripOpen, setJoinTripOpen] = useState(false);
  const [joinCodeFromUrl, setJoinCodeFromUrl] = useState('');
  const [statusModalOpen, setStatusModalOpen] = useState(false);

  // Optional live FX rates fetched safely with deterministic fallback
  const [liveRates, setLiveRates] = useState<Record<string, number> | undefined>(undefined);

  // Day-by-day trip weather forecast state
  const [weatherState, setWeatherState] = useState<TripWeatherState | null>(null);
  const [weatherRetryTick, setWeatherRetryTick] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('join');
    if (code) {
      setJoinCodeFromUrl(code.toUpperCase());
      setJoinTripOpen(true);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    fetch('https://open.er-api.com/v6/latest/USD', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.result === 'success' && data.rates) {
          setLiveRates(data.rates as Record<string, number>);
        }
      })
      .catch(() => {
        // Fallback rates inside src/lib/currency.ts remain active
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  // Live clock ticker + instant refresh on tab focus / visibility change
  useEffect(() => {
    const syncNow = () => setNowMs(Date.now());
    const intervalId = window.setInterval(syncNow, 30000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncNow();
    };
    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Real-time cross-tab sync for guest sandbox mode
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'tripsplit_sandbox_bundles_v1') {
        setSandboxBundles(loadSandboxBundles());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // One-time onboarding profile & Rajasthan Demo seed on first sign-in
  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    setCloudLoading(true);

    (async () => {
      try {
        const profile = await ensureUserProfile(user);
        if (!profile.demoSeeded) {
          const existingCount = await fetchOneTimeTripCount(user.uid);
          if (existingCount === 0 && !cancelled) {
            const demoTripId = await seedRajasthanDemoToFirestore(user);
            if (!cancelled) {
              setActiveCloudTripId(demoTripId);
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          setErrorBanner(err instanceof Error ? err.message : 'Unable to initialize cloud profile.');
        }
      } finally {
        if (!cancelled) setCloudLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  useEffect(() => {
    writeStoredString(ACTIVE_TAB_KEY, activeTab);
  }, [activeTab]);

  useEffect(() => {
    if (activeSandboxTripId) {
      writeStoredString(SANDBOX_ACTIVE_TRIP_KEY, activeSandboxTripId);
    }
  }, [activeSandboxTripId]);

  useEffect(() => {
    if (activeCloudTripId) {
      writeStoredString(CLOUD_ACTIVE_TRIP_KEY, activeCloudTripId);
    }
  }, [activeCloudTripId]);

  // Subscribe to user trips when authenticated
  useEffect(() => {
    if (!authReady || !user) {
      setCloudTrips([]);
      return;
    }
    setCloudLoading(true);
    const unsub = subscribeUserTrips(
      user.uid,
      (trips) => {
        setCloudTrips(trips);
        setCloudLoading(false);
        setActiveCloudTripId((prev) => {
          if (prev && trips.some((t) => t.id === prev)) return prev;
          const stored = readStoredString(CLOUD_ACTIVE_TRIP_KEY, '');
          if (stored && trips.some((t) => t.id === stored)) return stored;
          return trips[0]?.id ?? '';
        });
      },
      (err) => {
        setCloudLoading(false);
        setErrorBanner(err.message);
      }
    );
    return unsub;
  }, [authReady, user?.uid]);

  // Subscribe to active trip details when authenticated
  useEffect(() => {
    if (!authReady || !user || !activeCloudTripId) {
      setCloudMembers([]);
      setCloudStops([]);
      setCloudExpenses([]);
      return;
    }
    const unsub = subscribeTripDetails(activeCloudTripId, {
      onMembers: setCloudMembers,
      onStops: setCloudStops,
      onExpenses: setCloudExpenses,
      onError: (err) => setErrorBanner(err.message),
    });
    return unsub;
  }, [authReady, user?.uid, activeCloudTripId]);

  const isCloudMode = Boolean(user);

  const activeTrip: Trip | null = useMemo(() => {
    if (isCloudMode) {
      return cloudTrips.find((t) => t.id === activeCloudTripId) ?? cloudTrips[0] ?? null;
    }
    const found = sandboxBundles.find((b) => b.trip.id === activeSandboxTripId) ?? sandboxBundles[0];
    return found?.trip ?? null;
  }, [isCloudMode, cloudTrips, activeCloudTripId, sandboxBundles, activeSandboxTripId]);

  const activeMembers = useMemo(() => {
    if (isCloudMode) return cloudMembers;
    const found = sandboxBundles.find((b) => b.trip.id === activeTrip?.id);
    return found?.members ?? EMPTY_MEMBERS;
  }, [isCloudMode, cloudMembers, sandboxBundles, activeTrip?.id]);

  const activeStops = useMemo(() => {
    if (isCloudMode) return cloudStops;
    const found = sandboxBundles.find((b) => b.trip.id === activeTrip?.id);
    return found?.stops ?? EMPTY_STOPS;
  }, [isCloudMode, cloudStops, sandboxBundles, activeTrip?.id]);

  const activeExpenses = useMemo(() => {
    if (isCloudMode) return cloudExpenses;
    const found = sandboxBundles.find((b) => b.trip.id === activeTrip?.id);
    return found?.expenses ?? EMPTY_EXPENSES;
  }, [isCloudMode, cloudExpenses, sandboxBundles, activeTrip?.id]);

  // Sync displayCurrency default when switching trips
  useEffect(() => {
    if (activeTrip?.baseCurrency) {
      setDisplayCurrency(activeTrip.baseCurrency);
    }
  }, [activeTrip?.id, activeTrip?.baseCurrency]);

  const analytics = useMemo(() => {
    if (!activeTrip) {
      return {
        totalSpend: 0,
        balances: [],
        settlements: [],
        categoryTotals: [],
        dayTotals: [],
      };
    }
    return computeTripAnalytics(
      activeMembers,
      activeExpenses,
      activeTrip.baseCurrency,
      liveRates
    );
  }, [activeTrip, activeMembers, activeExpenses, liveRates]);

  const isTripAdmin = useMemo(() => {
    if (!activeTrip) return false;
    if (!isCloudMode) return true; // Sandbox evaluator has admin controls
    if (activeTrip.ownerId === user?.uid) return true;
    const selfMember = activeMembers.find((m) => m.linkedUid === user?.uid);
    return selfMember?.role === 'admin';
  }, [activeTrip, isCloudMode, user?.uid, activeMembers]);

  const liveClock = useMemo(
    () => getLiveClockSnapshot(nowMs, activeTimeZone),
    [nowMs, activeTimeZone]
  );

  // --- Auth Handlers ---
  const handleSignIn = async (): Promise<void> => {
    setAuthBusy(true);
    setErrorBanner(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.';
      if (msg.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setErrorBanner(
          `Sign-in blocked on "${host}" (auth/unauthorized-domain). Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setErrorBanner(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setErrorBanner(null);
    await signOut(auth);
  };

  // --- Sandbox Mutation Helper ---
  const mutateSandboxBundle = (tripId: string, updater: (bundle: TripBundle) => TripBundle) => {
    setSandboxBundles((prev) => {
      const next = prev.map((b) => (b.trip.id === tripId ? updater(b) : b));
      saveSandboxBundles(next);
      return next;
    });
  };

  // --- Unified Trip Actions ---
  const handleCreateTrip = async (data: {
    name: string;
    adminName: string;
    origin: string;
    destination: string;
    startDate: string;
    endDate: string;
    baseCurrency: string;
    adminGender: GenderOption;
  }) => {
    setErrorBanner(null);
    if (isCloudMode && user) {
      const tripId = await createTripInFirestore({ user, ...data });
      setActiveCloudTripId(tripId);
      setActiveTab('overview');
      setViewMode('workspace');
    } else {
      const newBundle = buildNewSandboxBundle(data);
      setSandboxBundles((prev) => {
        const next = [newBundle, ...prev];
        saveSandboxBundles(next);
        return next;
      });
      setActiveSandboxTripId(newBundle.trip.id);
      setActiveTab('overview');
      setViewMode('workspace');
    }
  };

  const handleJoinTrip = async (data: {
    joinCode: string;
    name: string;
    gender: GenderOption;
  }) => {
    if (!user) return;
    const tripId = await joinTripByCodeInFirestore({
      joinCode: data.joinCode,
      user,
      name: data.name,
      gender: data.gender,
    });
    setActiveCloudTripId(tripId);
    setActiveTab('overview');
    setViewMode('workspace');
  };

  const handleSelectSavedTrip = (tripId: string) => {
    setErrorBanner(null);
    if (isCloudMode) {
      setActiveCloudTripId(tripId);
    } else {
      setActiveSandboxTripId(tripId);
    }
    setActiveTab('overview');
    setViewMode('workspace');
  };

  const handleDeleteTrip = async (trip: Trip) => {
    setErrorBanner(null);
    if (isCloudMode) {
      try {
        await deleteTripInFirestore(trip);
        const remaining = cloudTrips.filter((t) => t.id !== trip.id);
        if (activeCloudTripId === trip.id) {
          setActiveCloudTripId(remaining[0]?.id ?? '');
          if (remaining.length === 0) {
            setViewMode('opening');
          }
        }
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to remove trip.');
      }
    } else {
      const remaining = sandboxBundles.filter((b) => b.trip.id !== trip.id);
      saveSandboxBundles(remaining);
      setSandboxBundles(remaining);
      if (activeSandboxTripId === trip.id) {
        setActiveSandboxTripId(remaining[0]?.trip.id ?? '');
        if (remaining.length === 0) {
          setViewMode('opening');
        }
      }
    }
  };

  const handleLoadDemoTrip = async () => {
    setErrorBanner(null);
    if (isCloudMode && user) {
      setCloudLoading(true);
      try {
        const tripId = await seedRajasthanDemoToFirestore(user);
        setActiveCloudTripId(tripId);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to load demo trip.');
      } finally {
        setCloudLoading(false);
      }
    } else {
      const demo = buildRajasthanDemoBundle('demo_aman');
      setSandboxBundles((prev) => {
        const withoutDemo = prev.filter((b) => b.trip.id !== DEMO_TRIP_ID);
        const next = [demo, ...withoutDemo];
        saveSandboxBundles(next);
        return next;
      });
      setActiveSandboxTripId(demo.trip.id);
    }
  };

  const handleSaveStops = async (nextStops: TripStop[]) => {
    if (!activeTrip) return;
    setErrorBanner(null);
    const derivedDates = deriveTripDatesFromStops(
      nextStops,
      activeTrip.startDate,
      activeTrip.endDate
    );
    const datesChanged =
      derivedDates.startDate !== activeTrip.startDate ||
      derivedDates.endDate !== activeTrip.endDate;

    const prevDestStop = findFinalDestinationStop(activeStops);
    const nextDestStop = findFinalDestinationStop(nextStops);
    const destinationChanged =
      Boolean(nextDestStop?.location.trim()) &&
      nextDestStop!.location.trim() !== (prevDestStop?.location.trim() ?? '');
    const syncedDestination = destinationChanged
      ? nextDestStop!.location.trim().slice(0, 120)
      : undefined;

    const tripPatch =
      datesChanged || syncedDestination !== undefined
        ? {
            ...(datesChanged ? derivedDates : {}),
            ...(syncedDestination !== undefined ? { destination: syncedDestination } : {}),
          }
        : undefined;

    if (isCloudMode) {
      await syncStopsInFirestore(activeTrip.id, nextStops, activeStops, tripPatch);
      if (syncedDestination !== undefined) {
        void syncTripInviteDestinationInFirestore(activeTrip.joinCode, syncedDestination);
      }
    } else {
      mutateSandboxBundle(activeTrip.id, (b) => ({
        ...b,
        trip: tripPatch ? { ...b.trip, ...tripPatch } : b.trip,
        stops: nextStops,
      }));
    }
  };

  const handleUpdateTripDates = async (
    startDate: string,
    endDate: string,
    nextStops?: TripStop[]
  ) => {
    if (!activeTrip) return;
    setErrorBanner(null);
    const stopsToSave = nextStops ?? activeStops;
    if (isCloudMode) {
      await syncStopsInFirestore(activeTrip.id, stopsToSave, activeStops, {
        startDate,
        endDate,
      });
    } else {
      mutateSandboxBundle(activeTrip.id, (b) => ({
        ...b,
        trip: { ...b.trip, startDate, endDate },
        stops: stopsToSave,
      }));
    }
  };

  const handleUpdateTripDestination = async (nextDestination: string) => {
    if (!activeTrip) return;
    const cleanDest = nextDestination.trim().slice(0, 120);
    if (!cleanDest) return;
    setErrorBanner(null);

    const nextStops = applyDestinationToStops(
      activeStops,
      activeTrip.id,
      cleanDest,
      activeTrip.endDate,
      makeSafeId('stop')
    );

    if (isCloudMode) {
      await syncStopsInFirestore(activeTrip.id, nextStops, activeStops, {
        destination: cleanDest,
      });
      void syncTripInviteDestinationInFirestore(activeTrip.joinCode, cleanDest);
    } else {
      mutateSandboxBundle(activeTrip.id, (b) => ({
        ...b,
        trip: { ...b.trip, destination: cleanDest },
        stops: nextStops,
      }));
    }
  };

  const handleSaveExpense = async (expense: TripExpense, isNew: boolean) => {
    if (!activeTrip) return;
    setErrorBanner(null);
    if (isCloudMode) {
      await saveExpenseInFirestore(activeTrip.id, expense, isNew);
    } else {
      mutateSandboxBundle(activeTrip.id, (b) => ({
        ...b,
        expenses: isNew
          ? [...b.expenses, expense]
          : b.expenses.map((e) => (e.id === expense.id ? expense : e)),
      }));
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!activeTrip) return;
    setErrorBanner(null);
    if (isCloudMode) {
      await deleteExpenseInFirestore(activeTrip.id, expenseId);
    } else {
      mutateSandboxBundle(activeTrip.id, (b) => ({
        ...b,
        expenses: b.expenses.filter((e) => e.id !== expenseId),
      }));
    }
  };

  const handleSaveMember = async (member: TripMember, isNew: boolean) => {
    if (!activeTrip) return;
    setErrorBanner(null);
    if (isCloudMode) {
      await saveMemberInFirestore(activeTrip.id, member, isNew);
    } else {
      mutateSandboxBundle(activeTrip.id, (b) => ({
        ...b,
        members: isNew
          ? [...b.members, member]
          : b.members.map((m) => (m.id === member.id ? member : m)),
      }));
    }
  };

  const handleDeleteMember = async (memberId: string) => {
    if (!activeTrip) return;
    setErrorBanner(null);
    if (isCloudMode) {
      await deleteMemberInFirestore(activeTrip.id, memberId);
    } else {
      mutateSandboxBundle(activeTrip.id, (b) => ({
        ...b,
        members: b.members.filter((m) => m.id !== memberId),
      }));
    }
  };

  const handleUpdateMemberPreference = async (
    memberId: string,
    patch: Partial<Pick<TripMember, 'luxuryTier' | 'foodPreference' | 'extraCost'>>
  ) => {
    const existing = activeMembers.find((m) => m.id === memberId);
    if (!existing) return;
    await handleSaveMember({ ...existing, ...patch }, false);
  };

  const handleToggleTripStatus = async () => {
    if (!activeTrip) return;
    const nextStatus = activeTrip.status === 'active' ? 'closed' : 'active';
    setErrorBanner(null);
    if (isCloudMode) {
      await updateTripInFirestore(activeTrip.id, { status: nextStatus });
    } else {
      mutateSandboxBundle(activeTrip.id, (b) => ({
        ...b,
        trip: { ...b.trip, status: nextStatus },
      }));
    }
  };

  const tripList = isCloudMode ? cloudTrips : sandboxBundles.map((b) => b.trip);

  const activeWeatherState =
    weatherState && activeTrip && weatherState.tripId === activeTrip.id ? weatherState : null;

  const weatherTheme = useMemo(
    () => resolveWeatherTheme(activeWeatherState, activeTrip, activeStops, liveClock.todayDateKey),
    [activeWeatherState, activeTrip, activeStops, liveClock.todayDateKey]
  );

  const defaultAdminName = user?.displayName || user?.email?.split('@')[0] || '';
  const localCurrentUid =
    activeMembers.find((m) => m.role === 'admin')?.linkedUid ||
    activeTrip?.ownerId ||
    'local_admin';

  return (
    <div
      style={viewMode === 'workspace' ? weatherTheme.cssVars : undefined}
      className="min-h-screen ts-shell-bg text-slate-900 flex flex-col"
    >
      {viewMode === 'opening' ? (
        <OpeningPage
          trips={tripList}
          isCloudMode={isCloudMode}
          cloudLoading={cloudLoading}
          user={user}
          authBusy={authBusy}
          defaultAdminName={defaultAdminName}
          todayDateKey={liveClock.todayDateKey}
          errorBanner={errorBanner}
          onDismissError={() => setErrorBanner(null)}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onCreateTrip={handleCreateTrip}
          onSelectTrip={handleSelectSavedTrip}
          onDeleteTrip={handleDeleteTrip}
          onOpenJoinModal={() => setJoinTripOpen(true)}
          onLoadDemoTrip={handleLoadDemoTrip}
        />
      ) : (
        <>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-slate-900 focus:text-white focus:text-xs focus:font-semibold focus:rounded-lg"
          >
            Skip to main content
          </a>
          {activeTrip && (
            <TripWeatherLoader
              trip={activeTrip}
              stops={activeStops}
              retryTick={weatherRetryTick}
              onStateChange={setWeatherState}
            />
          )}
          <TopBar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            onGoHome={() => setViewMode('opening')}
            user={user}
            authLoading={authBusy}
            onSignIn={handleSignIn}
            onNewTrip={() => setCreateTripOpen(true)}
          />

          <WorkspaceToolbar
            tripList={tripList}
            activeTrip={activeTrip}
            isCloudMode={isCloudMode}
            isTripAdmin={isTripAdmin}
            sidebarCollapsed={sidebarCollapsed}
            displayCurrency={displayCurrency}
            weatherTheme={weatherTheme}
            user={user}
            onToggleSidebar={() => {
              if (window.innerWidth < 1024) {
                setMobileSidebarOpen(true);
              } else {
                setSidebarCollapsed((prev) => !prev);
              }
            }}
            onSelectTrip={(id) => {
              if (isCloudMode) setActiveCloudTripId(id);
              else setActiveSandboxTripId(id);
            }}
            onChangeCurrency={setDisplayCurrency}
            onNewTrip={() => setCreateTripOpen(true)}
            onOpenJoin={() => setJoinTripOpen(true)}
            onLoadDemo={handleLoadDemoTrip}
            onOpenStatusModal={() => setStatusModalOpen(true)}
            onSignOut={handleSignOut}
          />

          {/* Main Workspace with Persistent Saved Trips Sidebar */}
          <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-24 md:pb-8 flex items-start gap-6">
            <TripsSidebar
              trips={tripList}
              activeTripId={activeTrip?.id ?? ''}
              isCloudMode={isCloudMode}
              currentUserId={user?.uid}
              currentUserEmail={user?.email}
              mobileOpen={mobileSidebarOpen}
              desktopCollapsed={sidebarCollapsed}
              onCloseMobile={() => setMobileSidebarOpen(false)}
              onToggleDesktopCollapse={() => setSidebarCollapsed((c) => !c)}
              onSelectTrip={handleSelectSavedTrip}
              onDeleteTrip={handleDeleteTrip}
              onGoToOpening={() => setViewMode('opening')}
              onLoadDemoTrip={handleLoadDemoTrip}
            />

            <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 space-y-5 focus:outline-none">
              {errorBanner && (
                <div
                  role="alert"
                  className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start justify-between gap-3 text-xs text-red-900"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorBanner}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss error"
                    onClick={() => setErrorBanner(null)}
                    className="text-red-700 hover:text-red-900"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              {!isCloudMode && (
                <div className="px-4 py-3 bg-white/90 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    Viewing <strong className="text-slate-900">{activeTrip?.name || 'Guest Sandbox'}</strong> (saved locally in this browser across refreshes). Sign in with Google to sync trips across devices and collaborate live.
                  </span>
                  <button
                    type="button"
                    onClick={handleSignIn}
                    className="font-semibold ts-accent-text hover:underline whitespace-nowrap text-left sm:text-right ts-press"
                  >
                    Sign in to sync to Firestore →
                  </button>
                </div>
              )}

              {cloudLoading && !activeTrip ? (
                <div className="space-y-6 animate-pulse">
                  <div className="h-56 bg-white border border-slate-200 rounded-2xl" />
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="h-24 bg-white border border-slate-200 rounded-xl" />
                    <div className="h-24 bg-white border border-slate-200 rounded-xl" />
                    <div className="h-24 bg-white border border-slate-200 rounded-xl" />
                    <div className="h-24 bg-white border border-slate-200 rounded-xl" />
                  </div>
                </div>
              ) : !activeTrip ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
                  <Compass className="w-10 h-10 ts-accent-text mx-auto" />
                  <h2 className="text-xl font-semibold text-slate-900">Say hello to trips, with TripSplit</h2>
                  <p className="text-sm text-slate-600 max-w-md mx-auto">
                    Create a brand new multi-stop trip, join an existing group via code, or load the Rajasthan Trip demo.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setViewMode('opening')}
                      className="px-4 py-2.5 text-sm font-semibold text-white ts-accent-bg ts-press rounded-lg"
                    >
                      Plan a New Trip
                    </button>
                    <button
                      type="button"
                      onClick={handleLoadDemoTrip}
                      className="px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 ts-press rounded-lg"
                    >
                      Load Rajasthan Demo Trip
                    </button>
                  </div>
                </div>
              ) : (
                <div key={`${activeTrip.id}-${activeTab}`} className="tab-panel-enter">
                  {activeTab === 'overview' && (
                    <OverviewView
                      trip={activeTrip}
                      members={activeMembers}
                      stops={activeStops}
                      totalSpendBase={analytics.totalSpend}
                      balances={analytics.balances}
                      settlements={analytics.settlements}
                      displayCurrency={displayCurrency}
                      nowMs={nowMs}
                      activeTimeZone={activeTimeZone}
                      weatherState={activeWeatherState}
                      weatherTheme={weatherTheme}
                      customRates={liveRates}
                      onNavigate={setActiveTab}
                      onUpdateMemberPreference={handleUpdateMemberPreference}
                      onUpdateTripDestination={handleUpdateTripDestination}
                      onRefreshWeather={() => setWeatherRetryTick((t) => t + 1)}
                    />
                  )}

                  {activeTab === 'route' && (
                    <RoutePlannerView
                      trip={activeTrip}
                      stops={activeStops}
                      isClosed={activeTrip.status === 'closed'}
                      nowMs={nowMs}
                      activeTimeZone={activeTimeZone}
                      weatherState={activeWeatherState}
                      weatherTheme={weatherTheme}
                      onSaveStops={handleSaveStops}
                      onUpdateTripDates={handleUpdateTripDates}
                      onUpdateTripDestination={handleUpdateTripDestination}
                    />
                  )}

                  {activeTab === 'expenses' && (
                    <ExpensesView
                      trip={activeTrip}
                      members={activeMembers}
                      expenses={activeExpenses}
                      isAdmin={isTripAdmin}
                      isClosed={activeTrip.status === 'closed'}
                      currentUid={user?.uid ?? localCurrentUid}
                      displayCurrency={displayCurrency}
                      todayDateKey={liveClock.todayDateKey}
                      customRates={liveRates}
                      onSaveExpense={handleSaveExpense}
                      onDeleteExpense={handleDeleteExpense}
                    />
                  )}

                  {activeTab === 'members' && (
                    <MembersView
                      trip={activeTrip}
                      members={activeMembers}
                      isAdmin={isTripAdmin}
                      isClosed={activeTrip.status === 'closed'}
                      todayDateKey={liveClock.todayDateKey}
                      liveDateTimeInput={liveClock.localDateTimeInput}
                      onSaveMember={handleSaveMember}
                      onDeleteMember={handleDeleteMember}
                    />
                  )}

                  {activeTab === 'settlement' && (
                    <SettlementView
                      trip={activeTrip}
                      totalSpendBase={analytics.totalSpend}
                      balances={analytics.balances}
                      settlements={analytics.settlements}
                      categoryTotals={analytics.categoryTotals}
                      dayTotals={analytics.dayTotals}
                      isAdmin={isTripAdmin}
                      displayCurrency={displayCurrency}
                      weatherTheme={weatherTheme}
                      customRates={liveRates}
                      onToggleTripStatus={handleToggleTripStatus}
                    />
                  )}
                </div>
              )}
            </main>
          </div>

          <footer className="border-t ts-header-glass py-4 mb-14 md:mb-0">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
              <span>TripSplit — Deterministic multi-stop route &amp; expense settlement</span>
              <span>All splits, FX conversions, and debt simplification run deterministically</span>
            </div>
          </footer>
        </>
      )}

      <CreateTripModal
        open={createTripOpen}
        defaultAdminName={defaultAdminName}
        isSignedIn={Boolean(user)}
        onClose={() => setCreateTripOpen(false)}
        onSubmit={handleCreateTrip}
      />

      <JoinTripModal
        open={joinTripOpen}
        initialCode={joinCodeFromUrl}
        isSignedIn={Boolean(user)}
        defaultName={defaultAdminName}
        onClose={() => setJoinTripOpen(false)}
        onSignInFirst={() => {
          setJoinTripOpen(false);
          void handleSignIn();
        }}
        onSubmit={handleJoinTrip}
      />

      <TripStatusModal
        open={statusModalOpen}
        trip={activeTrip}
        onClose={() => setStatusModalOpen(false)}
        onConfirmToggle={handleToggleTripStatus}
        onAfterCloseTrip={() => setActiveTab('settlement')}
      />
    </div>
  );
}

