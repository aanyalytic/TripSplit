import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth, signInWithGoogle } from '../firebase';
import { getBrowserTimeZone, getLiveClockSnapshot } from '../lib/dateProgress';
import {
  buildNewSandboxBundle,
  formatAppErrorMessage,
  makeSafeId,
} from '../lib/tripHelpers';
import {
  applyDestinationToStops,
  deriveTripDatesFromStops,
  findFinalDestinationStop,
} from '../lib/routeEngine';
import { computeTripAnalytics } from '../lib/splitEngine';
import { buildRajasthanDemoBundle, DEMO_TRIP_ID } from '../lib/demoData';
import { resolveWeatherTheme } from '../lib/weatherTheme';
import {
  createTripInFirestore,
  deleteExpenseInFirestore,
  deleteMemberInFirestore,
  deleteTripInFirestore,
  ensureUserProfile,
  fetchOneTimeTripCount,
  joinTripByCodeInFirestore,
  loadSandboxBundles,
  saveExpenseInFirestore,
  saveMemberInFirestore,
  saveSandboxBundles,
  seedRajasthanDemoToFirestore,
  subscribeTripDetails,
  subscribeUserTrips,
  syncStopsInFirestore,
  syncTripInviteDestinationInFirestore,
  updateTripInFirestore,
} from '../services/tripService';
import {
  GenderOption,
  Trip,
  TripBundle,
  TripExpense,
  TripMember,
  TripStop,
} from '../types/trip';
import { ActiveTab } from '../components/TopBar';
import { TripWeatherState } from '../components/TripWeatherLoader';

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

export function useTripWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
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

  const [displayCurrency, setDisplayCurrency] = useState<string>('INR');
  const [createTripOpen, setCreateTripOpen] = useState(false);
  const [joinTripOpen, setJoinTripOpen] = useState(false);
  const [joinCodeFromUrl, setJoinCodeFromUrl] = useState('');
  const [statusModalOpen, setStatusModalOpen] = useState(false);

  const [liveRates, setLiveRates] = useState<Record<string, number> | undefined>(undefined);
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

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'tripsplit_sandbox_bundles_v1') {
        setSandboxBundles(loadSandboxBundles());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const currentUid = user?.uid ?? null;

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
          setErrorBanner(formatAppErrorMessage(err, 'Unable to initialize cloud profile.'));
        }
      } finally {
        if (!cancelled) setCloudLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, currentUid, user]);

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

  useEffect(() => {
    if (!authReady || !currentUid) {
      setCloudTrips([]);
      return;
    }
    setCloudLoading(true);
    const unsub = subscribeUserTrips(
      currentUid,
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
        setErrorBanner(formatAppErrorMessage(err, 'Unable to load trips from cloud.'));
      }
    );
    return unsub;
  }, [authReady, currentUid]);

  useEffect(() => {
    if (!authReady || !currentUid || !activeCloudTripId) {
      setCloudMembers([]);
      setCloudStops([]);
      setCloudExpenses([]);
      return;
    }
    const unsub = subscribeTripDetails(activeCloudTripId, {
      onMembers: setCloudMembers,
      onStops: setCloudStops,
      onExpenses: setCloudExpenses,
      onError: (err) => setErrorBanner(formatAppErrorMessage(err, 'Unable to sync trip updates.')),
    });
    return unsub;
  }, [authReady, currentUid, activeCloudTripId]);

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
    if (!isCloudMode) return true;
    if (activeTrip.ownerId === user?.uid) return true;
    const selfMember = activeMembers.find((m) => m.linkedUid === user?.uid);
    return selfMember?.role === 'admin';
  }, [activeTrip, isCloudMode, user?.uid, activeMembers]);

  const liveClock = useMemo(
    () => getLiveClockSnapshot(nowMs, activeTimeZone),
    [nowMs, activeTimeZone]
  );

  const handleSignIn = async (): Promise<void> => {
    setAuthBusy(true);
    setErrorBanner(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = formatAppErrorMessage(err, 'Google sign-in was cancelled or blocked.');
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
    try {
      await signOut(auth);
    } catch (err) {
      setErrorBanner(formatAppErrorMessage(err, 'Unable to sign out.'));
    }
  };

  const mutateSandboxBundle = (tripId: string, updater: (bundle: TripBundle) => TripBundle) => {
    setSandboxBundles((prev) => {
      const next = prev.map((b) => (b.trip.id === tripId ? updater(b) : b));
      saveSandboxBundles(next);
      return next;
    });
  };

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
        setErrorBanner(formatAppErrorMessage(err, 'Unable to remove trip.'));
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
        setErrorBanner(formatAppErrorMessage(err, 'Failed to load demo trip.'));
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
    try {
      await handleSaveMember({ ...existing, ...patch }, false);
    } catch (err) {
      setErrorBanner(formatAppErrorMessage(err, 'Unable to update member preference.'));
    }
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

  return {
    user,
    authBusy,
    nowMs,
    activeTimeZone,
    liveClock,
    viewMode,
    setViewMode,
    sidebarCollapsed,
    setSidebarCollapsed,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    activeTab,
    setActiveTab,
    errorBanner,
    setErrorBanner,
    cloudLoading,
    isCloudMode,
    tripList,
    activeTrip,
    activeMembers,
    activeStops,
    activeExpenses,
    displayCurrency,
    setDisplayCurrency,
    analytics,
    isTripAdmin,
    liveRates,
    weatherState: activeWeatherState,
    weatherTheme,
    weatherRetryTick,
    setWeatherState,
    triggerWeatherRefresh: () => setWeatherRetryTick((t) => t + 1),
    createTripOpen,
    setCreateTripOpen,
    joinTripOpen,
    setJoinTripOpen,
    joinCodeFromUrl,
    statusModalOpen,
    setStatusModalOpen,
    defaultAdminName,
    localCurrentUid,
    selectCloudOrSandboxTrip: (id: string) => {
      if (isCloudMode) setActiveCloudTripId(id);
      else setActiveSandboxTripId(id);
    },
    handleSignIn,
    handleSignOut,
    handleCreateTrip,
    handleJoinTrip,
    handleSelectSavedTrip,
    handleDeleteTrip,
    handleLoadDemoTrip,
    handleSaveStops,
    handleUpdateTripDates,
    handleUpdateTripDestination,
    handleSaveExpense,
    handleDeleteExpense,
    handleSaveMember,
    handleDeleteMember,
    handleUpdateMemberPreference,
    handleToggleTripStatus,
  };
}
