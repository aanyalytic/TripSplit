import { AlertCircle, Compass, X } from 'lucide-react';
import { useTripWorkspace } from './hooks/useTripWorkspace';
import { TopBar } from './components/TopBar';
import { OverviewView } from './components/OverviewView';
import { RoutePlannerView } from './components/RoutePlannerView';
import { ExpensesView } from './components/ExpensesView';
import { MembersView } from './components/MembersView';
import { SettlementView } from './components/SettlementView';
import { CreateTripModal, JoinTripModal } from './components/TripModals';
import { TripWeatherLoader } from './components/TripWeatherLoader';
import { OpeningPage } from './components/OpeningPage';
import { TripsSidebar } from './components/TripsSidebar';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import { TripStatusModal } from './components/TripStatusModal';

export default function App() {
  const ws = useTripWorkspace();

  return (
    <div
      style={ws.viewMode === 'workspace' ? ws.weatherTheme.cssVars : undefined}
      className="min-h-screen ts-shell-bg text-slate-900 flex flex-col"
    >
      {ws.viewMode === 'opening' ? (
        <OpeningPage
          trips={ws.tripList}
          isCloudMode={ws.isCloudMode}
          cloudLoading={ws.cloudLoading}
          user={ws.user}
          authBusy={ws.authBusy}
          defaultAdminName={ws.defaultAdminName}
          todayDateKey={ws.liveClock.todayDateKey}
          errorBanner={ws.errorBanner}
          onDismissError={() => ws.setErrorBanner(null)}
          onSignIn={() => void ws.handleSignIn()}
          onSignOut={() => void ws.handleSignOut()}
          onCreateTrip={ws.handleCreateTrip}
          onSelectTrip={ws.handleSelectSavedTrip}
          onDeleteTrip={ws.handleDeleteTrip}
          onOpenJoinModal={() => ws.setJoinTripOpen(true)}
          onLoadDemoTrip={ws.handleLoadDemoTrip}
        />
      ) : (
        <>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-slate-900 focus:text-white focus:text-xs focus:font-semibold focus:rounded-lg"
          >
            Skip to main content
          </a>
          {ws.activeTrip && (
            <TripWeatherLoader
              trip={ws.activeTrip}
              stops={ws.activeStops}
              retryTick={ws.weatherRetryTick}
              onStateChange={ws.setWeatherState}
            />
          )}
          <TopBar
            activeTab={ws.activeTab}
            onSelectTab={ws.setActiveTab}
            onGoHome={() => ws.setViewMode('opening')}
            user={ws.user}
            authLoading={ws.authBusy}
            onSignIn={ws.handleSignIn}
            onNewTrip={() => ws.setCreateTripOpen(true)}
          />

          <WorkspaceToolbar
            tripList={ws.tripList}
            activeTrip={ws.activeTrip}
            isCloudMode={ws.isCloudMode}
            isTripAdmin={ws.isTripAdmin}
            sidebarCollapsed={ws.sidebarCollapsed}
            displayCurrency={ws.displayCurrency}
            weatherTheme={ws.weatherTheme}
            user={ws.user}
            onToggleSidebar={() => {
              if (window.innerWidth < 1024) {
                ws.setMobileSidebarOpen(true);
              } else {
                ws.setSidebarCollapsed((prev) => !prev);
              }
            }}
            onSelectTrip={ws.selectCloudOrSandboxTrip}
            onChangeCurrency={ws.setDisplayCurrency}
            onNewTrip={() => ws.setCreateTripOpen(true)}
            onOpenJoin={() => ws.setJoinTripOpen(true)}
            onLoadDemo={ws.handleLoadDemoTrip}
            onOpenStatusModal={() => ws.setStatusModalOpen(true)}
            onSignOut={ws.handleSignOut}
          />

          {/* Main Workspace with Persistent Saved Trips Sidebar */}
          <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-24 md:pb-8 flex items-start gap-6">
            <TripsSidebar
              trips={ws.tripList}
              activeTripId={ws.activeTrip?.id ?? ''}
              isCloudMode={ws.isCloudMode}
              currentUserId={ws.user?.uid}
              currentUserEmail={ws.user?.email}
              mobileOpen={ws.mobileSidebarOpen}
              desktopCollapsed={ws.sidebarCollapsed}
              onCloseMobile={() => ws.setMobileSidebarOpen(false)}
              onToggleDesktopCollapse={() => ws.setSidebarCollapsed((c) => !c)}
              onSelectTrip={ws.handleSelectSavedTrip}
              onDeleteTrip={ws.handleDeleteTrip}
              onGoToOpening={() => ws.setViewMode('opening')}
              onLoadDemoTrip={ws.handleLoadDemoTrip}
            />

            <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 space-y-5 focus:outline-none">
              {ws.errorBanner && (
                <div
                  role="alert"
                  className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start justify-between gap-3 text-xs text-red-900"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{ws.errorBanner}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss error"
                    onClick={() => ws.setErrorBanner(null)}
                    className="text-red-700 hover:text-red-900"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              {!ws.isCloudMode && (
                <div className="px-4 py-3 bg-white/90 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    Viewing <strong className="text-slate-900">{ws.activeTrip?.name || 'Guest Sandbox'}</strong> (saved locally in this browser across refreshes). Sign in with Google to sync trips across devices and collaborate live.
                  </span>
                  <button
                    type="button"
                    onClick={ws.handleSignIn}
                    className="font-semibold ts-accent-text hover:underline whitespace-nowrap text-left sm:text-right ts-press"
                  >
                    Sign in to sync to Firestore →
                  </button>
                </div>
              )}

              {ws.cloudLoading && !ws.activeTrip ? (
                <div className="space-y-6 animate-pulse">
                  <div className="h-56 bg-white border border-slate-200 rounded-2xl" />
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="h-24 bg-white border border-slate-200 rounded-xl" />
                    <div className="h-24 bg-white border border-slate-200 rounded-xl" />
                    <div className="h-24 bg-white border border-slate-200 rounded-xl" />
                    <div className="h-24 bg-white border border-slate-200 rounded-xl" />
                  </div>
                </div>
              ) : !ws.activeTrip ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
                  <Compass className="w-10 h-10 ts-accent-text mx-auto" aria-hidden="true" />
                  <h1 className="text-xl font-semibold text-slate-900">Say hello to trips, with TripSplit</h1>
                  <p className="text-sm text-slate-600 max-w-md mx-auto">
                    Create a brand new multi-stop trip, join an existing group via code, or load the Rajasthan Trip demo.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => ws.setViewMode('opening')}
                      className="px-4 py-2.5 text-sm font-semibold text-white ts-accent-bg ts-press rounded-lg"
                    >
                      Plan a New Trip
                    </button>
                    <button
                      type="button"
                      onClick={ws.handleLoadDemoTrip}
                      className="px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 ts-press rounded-lg"
                    >
                      Load Rajasthan Demo Trip
                    </button>
                  </div>
                </div>
              ) : (
                <div key={`${ws.activeTrip.id}-${ws.activeTab}`} className="tab-panel-enter">
                  {ws.activeTab === 'overview' && (
                    <OverviewView
                      trip={ws.activeTrip}
                      members={ws.activeMembers}
                      stops={ws.activeStops}
                      totalSpendBase={ws.analytics.totalSpend}
                      balances={ws.analytics.balances}
                      settlements={ws.analytics.settlements}
                      displayCurrency={ws.displayCurrency}
                      nowMs={ws.nowMs}
                      activeTimeZone={ws.activeTimeZone}
                      weatherState={ws.weatherState}
                      weatherTheme={ws.weatherTheme}
                      customRates={ws.liveRates}
                      onNavigate={ws.setActiveTab}
                      onUpdateMemberPreference={ws.handleUpdateMemberPreference}
                      onUpdateTripDestination={ws.handleUpdateTripDestination}
                      onRefreshWeather={ws.triggerWeatherRefresh}
                    />
                  )}

                  {ws.activeTab === 'route' && (
                    <RoutePlannerView
                      trip={ws.activeTrip}
                      stops={ws.activeStops}
                      isClosed={ws.activeTrip.status === 'closed'}
                      nowMs={ws.nowMs}
                      activeTimeZone={ws.activeTimeZone}
                      weatherState={ws.weatherState}
                      weatherTheme={ws.weatherTheme}
                      onSaveStops={ws.handleSaveStops}
                      onUpdateTripDates={ws.handleUpdateTripDates}
                      onUpdateTripDestination={ws.handleUpdateTripDestination}
                    />
                  )}

                  {ws.activeTab === 'expenses' && (
                    <ExpensesView
                      trip={ws.activeTrip}
                      members={ws.activeMembers}
                      expenses={ws.activeExpenses}
                      isAdmin={ws.isTripAdmin}
                      isClosed={ws.activeTrip.status === 'closed'}
                      currentUid={ws.user?.uid ?? ws.localCurrentUid}
                      displayCurrency={ws.displayCurrency}
                      todayDateKey={ws.liveClock.todayDateKey}
                      customRates={ws.liveRates}
                      onSaveExpense={ws.handleSaveExpense}
                      onDeleteExpense={ws.handleDeleteExpense}
                    />
                  )}

                  {ws.activeTab === 'members' && (
                    <MembersView
                      trip={ws.activeTrip}
                      members={ws.activeMembers}
                      isAdmin={ws.isTripAdmin}
                      isClosed={ws.activeTrip.status === 'closed'}
                      todayDateKey={ws.liveClock.todayDateKey}
                      liveDateTimeInput={ws.liveClock.localDateTimeInput}
                      onSaveMember={ws.handleSaveMember}
                      onDeleteMember={ws.handleDeleteMember}
                    />
                  )}

                  {ws.activeTab === 'settlement' && (
                    <SettlementView
                      trip={ws.activeTrip}
                      totalSpendBase={ws.analytics.totalSpend}
                      balances={ws.analytics.balances}
                      settlements={ws.analytics.settlements}
                      categoryTotals={ws.analytics.categoryTotals}
                      dayTotals={ws.analytics.dayTotals}
                      isAdmin={ws.isTripAdmin}
                      displayCurrency={ws.displayCurrency}
                      weatherTheme={ws.weatherTheme}
                      customRates={ws.liveRates}
                      onToggleTripStatus={ws.handleToggleTripStatus}
                    />
                  )}
                </div>
              )}
            </main>
          </div>

          <footer className="border-t ts-header-glass py-4 mb-14 md:mb-0">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
              <span>TripSplit — Deterministic multi-stop route &amp; expense settlement</span>
              <span>All splits, FX conversions, and debt simplification run deterministically</span>
            </div>
          </footer>
        </>
      )}

      <CreateTripModal
        open={ws.createTripOpen}
        defaultAdminName={ws.defaultAdminName}
        isSignedIn={Boolean(ws.user)}
        onClose={() => ws.setCreateTripOpen(false)}
        onSubmit={ws.handleCreateTrip}
      />

      <JoinTripModal
        open={ws.joinTripOpen}
        initialCode={ws.joinCodeFromUrl}
        isSignedIn={Boolean(ws.user)}
        defaultName={ws.defaultAdminName}
        onClose={() => ws.setJoinTripOpen(false)}
        onSignInFirst={() => {
          ws.setJoinTripOpen(false);
          void ws.handleSignIn();
        }}
        onSubmit={ws.handleJoinTrip}
      />

      <TripStatusModal
        open={ws.statusModalOpen}
        trip={ws.activeTrip}
        onClose={() => ws.setStatusModalOpen(false)}
        onConfirmToggle={ws.handleToggleTripStatus}
        onAfterCloseTrip={() => ws.setActiveTab('settlement')}
      />
    </div>
  );
}
