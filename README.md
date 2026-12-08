# TripSplit — Collaborative Multi-Stop Group Trip Planner & Smart Expense Settlement

**TripSplit** is a collaborative group trip planner, multi-stop itinerary builder, and deterministic expense settlement web application built for the **GDG IIT Patna × Hack2Skill** problem statement.

Instead of scattering routes across chat threads and calculating debts manually in spreadsheets, groups can plan multi-stop journeys with per-leg travel modes, collaborate as members join mid-trip or leave early, track shared and upfront expenses in multiple currencies, and close the trip to generate charts and a minimum-transaction settlement plan.

> **Instant Evaluator Access**: The app opens on a dedicated **"Say hello to trips, with TripSplit"** welcome page where you can create a new trip immediately or explore the pre-loaded **Rajasthan Heritage Circuit** demo and any saved trips in the side panel (persisted in `localStorage` in **Guest Sandbox**, with **Google Sign-In + Cloud Firestore** for real-time multi-user collaboration via shareable `?join=CODE` links). Click **`TripSplit`** in the top-left corner at any time inside a trip to return to the opening page.

---

## Table of Contents

1. [Core Requirements Coverage](#core-requirements-coverage)
2. [Highlighted Extra Features Implemented](#-highlighted-extra-features-implemented)
3. [How Late-Joiner, Early-Leaver, Rounding & Settlement Logic Works](#how-late-joiner-early-leaver-rounding--settlement-logic-works)
4. [Edge Cases Handled](#edge-cases-handled)
5. [Tech Stack & Architecture](#tech-stack--architecture)
6. [Setup Steps & Environment Variables](#setup-steps--environment-variables)
7. [Deployment](#deployment)
8. [Screenshots & UI Walkthrough](#screenshots--ui-walkthrough)

---

## Core Requirements Coverage

### 1. Trip & Group Management
- **Create & Join Trips**: Create trips with name, verified origin, verified destination, start/end dates, and base currency. Share an invite link (`?join=CODE`) or join code (`RAJ2026`, etc.) so collaborators can join at any time.
- **Join & Exit Timestamps**: Records each traveler's `joinedAt` date/time and allows marking members as left/inactive with an exact `leftAt` date/time (or reactivating them).
- **Role-Based Access Control (RBAC)**:
  - **Trip Admin (`admin`)**: Manages trip settings, closes/reopens the trip, adds/edits/removes members, manages roles, and overrides split participant eligibility.
  - **Member (`member`)**: Collaborates on routes/stops, logs expenses, edits their own preferences/exit status while the trip is active, and views live balances & settlements.
- **Real-Time Multi-User Sync & Guest Sandbox**:
  - **Signed-In Mode**: Real-time Cloud Firestore subscriptions (`onSnapshot`) keep trips, stops, members, and expenses synchronized across all connected collaborators, backed by `firestore.rules`.
  - **Guest Sandbox Mode**: Zero-friction offline/local evaluation persisted in `localStorage` across refreshes, with one-click demo reset.

### 2. Multi-Stop Route Planning
- **Unlimited Intermediate Stops**: Supports origin, destination, and any number of intermediate stops (hotels, sightseeing, restaurants, washroom halts, custom stops).
- **Full Route Editing**: Add, edit, delete, reorder (`Move Up` / `Move Down`), and **insert stops directly between any two existing legs** (`Insert Stop`).
- **Per-Leg Travel Modes**: Choose a travel mode for each consecutive leg: **Car**, **Cab / Taxi**, **Bus**, **Train**, **Flight**, **Bike / Two-Wheeler**, or **Walking**.
- **Rich Stop Metadata & Validation**: Each stop stores arrival/departure timestamps, auto-computed stay duration, and notes, with real-time sequential timeline validation (catching arrival-before-departure or overlapping leg errors and transit-time warnings).

### 3. Expense Tracking & Deterministic Splitting
- **Structured Expense Logging**: Record title, amount, currency, category (`stay`, `food`, `transport`, `activities`, `shopping`, `other`), date, single payer, split participants, and notes.
- **Split Modes**: **Equal**, **Exact Amounts**, and **Percentage** splits.
- **Upfront / Fixed Costs**: Flag advance bookings (hotels, SUV rentals, passes, tickets) with `isUpfront` and assign the exact participants responsible.
- **Exact Minor-Unit Arithmetic**: All calculations run in integer minor units (e.g., paise/cents) in deterministic TypeScript code—zero floating-point drift and zero LLM involvement in money math.

### 4. Live Balances
- Continuously displays each traveler's running **Paid**, **Consumed**, and **Net Balance** (`paid - consumed`) across the Overview, Expenses, and Settlement views.

### 5. End-of-Trip Analysis & Settlement
- **Close / Reopen Trip Lock**: Trip Admins can close the trip (`status: 'closed'`), locking route, member, and expense mutations in both the UI and `firestore.rules` (and can reopen if further edits are needed).
- **Visual Analytics & Reports**:
  - Total trip cost and per-person average spend
  - **Category-wise Spend Donut Chart** (custom responsive SVG breakdown)
  - **Day-wise Spend Trend Bar Chart**
  - **Paid vs. Consumed by Member** horizontal comparison chart
  - **Minimum-Transaction Settlement Plan** showing exact `From → To` transfers

---

## ✨ Highlighted Extra Features Implemented

All extra features listed below are live in the deployed application and require **zero external API keys**:

1. **"Say hello to trips, with TripSplit" Opening Page, Saved Trips Sidebar & Quick Home Return (`OpeningPage` & `TripsSidebar`)**
   - **Dedicated Welcome & Direct New-Trip Flow**: Every visit opens on a clean opening screen featuring custom scenic travel artwork and an inline **Start a New Trip** form (admin profile, verified worldwide origin & destination, dates, and base currency) that launches directly into the newly created trip without redirecting to an older trip.
   - **Persistent Saved Trips Side Panel & Trip Removal**: Past and ongoing trips stay neatly listed on the side—both on the opening page and inside the workspace via a collapsible desktop sidebar (and mobile drawer)—allowing you to explore any old trip again or permanently **Remove** it at any time (with inline confirmation, deleting both local sandbox data and Cloud Firestore trip records/subcollections).
   - **One-Click Return to the First Screen**: If you clicked into a saved trip to explore—or created a new trip and want to head back to the opening screen to re-explore or start fresh—just click **`TripSplit`** in the **top-left corner** of the app (or click **Opening Page** / **Plan New Trip** in the sidebar).

2. **Keyless Interactive OpenStreetMap Route Map (`OsmRouteMapPanel`)**
   - Renders numbered clickable stop pins (`01`, `02`, ...) on an interactive OpenStreetMap canvas using **Leaflet**.
   - Fetches real road polylines and per-leg distance/duration badges (`km` / time) via **OSRM** for driving legs (`car`, `cab`, `bus`, `bike`, `walking`) and renders clean dashed geodesic lines for `flight` and `train` legs.
   - Includes **Fit Route** controls, **Focus pin** actions from stop cards, interactive hover tooltips, and resilient Haversine fallback when road routing is unavailable.

3. **Verified Worldwide Location Autocomplete (`LocationAutocompleteInput`)**
   - Replaces arbitrary free-text places with a live debounced worldwide location picker backed by **Photon (OpenStreetMap)** with **Open-Meteo Geocoding** fallback.
   - Enforces verified place selection when creating trips, editing the final destination, or adding/editing route stops—preventing invalid or gibberish locations from breaking maps, weather, or regional benchmarks.

4. **Location-, Path- & Travel-Mode-Adjusted Upfront Budget Estimator (`estimator.ts`)**
   - Estimates each traveler's expected pre-trip stay and dining costs **before** spending begins, without forcing transport guesswork.
   - Dynamically weights regional cost-of-travel benchmarks across all route stops (plus dining-halt adjustments and leg travel modes), prorated by each traveler's active stay window (`nights` / `days`), **Stay Tier** (`budget`, `standard`, `luxury`), **Food Preference** (`veg`, `non-veg`, `vegan`, `jain`), and individual **Extra Cost** allocations.

5. **Percentage Split Mode (in addition to Equal & Exact)**
   - Users can split any expense by custom percentages (e.g., `30% / 30% / 40%`), validated to `100%` and allocated using **Hamilton's Largest Remainder Method** in integer minor units so shares always sum strictly to the bill total.

6. **39-Currency Multi-Currency Expense Entry & Live Display Conversion (`currency.ts`)**
   - Log any expense in **39 world currencies** (including `INR`, `USD`, `EUR`, `GBP`, `JPY`, `AED`, `SGD`, `THB`, `CHF`, `KWD`, etc. with currency-accurate minor-unit precision: `0`, `2`, or `3` decimals).
   - Automatically converts expenses into the trip's base currency and lets users switch the **Display Currency** live across the workspace via `open.er-api.com` (with a built-in deterministic fallback FX table if offline).

7. **Keyless 16-Day Stop-Matched Weather Forecast (`TripWeatherLoader` & `TripWeatherForecast`)**
   - Matches each trip day (`Day 1..N`) to the scheduled stop location for that date and fetches up to **16 days** of daily forecasts via **Open-Meteo** (`°C` / `°F` toggle, weather codes, min/max temperature, precipitation probability, wind speed, UV index, and concise travel advisories).

8. **Weather-Adaptive App-Wide Color Palette (`weatherTheme.ts`)**
   - Subtly adapts ambient surface washes, glass header/toolbar tints, hero card glows, and accent tokens (*Sunlit Sandstone*, *Coastal Aqua*, *Alpine Sky*, *Cozy Slate & Amber*, or *Verdant Emerald*) based on real-time itinerary weather and destination climate.

9. **Live Clock, Trip Progress Timeline & Real-Time Stop Statuses (`dateProgress.ts`)**
   - Displays a browser-timezone live clock, continuous + segmented day-by-day trip progress bar (`Passed`, `Today`, `Remaining`), and real-time stop states (`Active Now`, `in Xd`, `Completed`).

10. **Editable Trip Dates & Final Destination Sync**
    - Admins/collaborators can adjust trip start/end dates anytime (with an option to **proportionally shift all stop timestamps**) and update the final trip destination from Overview or Route Planner—automatically syncing stops, trip invites, weather forecasts, and upfront estimates.

11. **Quick Washroom & Restaurant Halts + Member Grouping Views**
    - One-click **Quick Washroom Halt** and **Quick Restaurant Halt** actions in the route planner for rapid mid-trip updates, plus member filtering/grouping by **All**, **Gender**, or **Active/Left Status**.

12. **Pre-Loaded Rajasthan Heritage Circuit Demo & Guest Sandbox**
    - Evaluators can explore a complete 6-day multi-stop route (`Delhi → Behror → Jaipur → Tonk Road → Pushkar → Udaipur`) with upfront, equal, exact, and percentage expenses immediately from the side panel, restore the demo anytime without losing custom trips, or sign in with Google to seed/create cloud-synced trips.

---

## How Late-Joiner, Early-Leaver, Rounding & Settlement Logic Works

All financial logic lives in [`src/lib/splitEngine.ts`](src/lib/splitEngine.ts) and [`src/lib/currency.ts`](src/lib/currency.ts) and executes **100% deterministically** using integer minor units (`Math.round(amount * 10^minorUnits)`).

### 1. Late-Joiner & Early-Leaver Eligibility (`isMemberEligibleOnDate`)
When creating or editing an expense on `expenseDateIso`:
- **Upfront / Fixed Costs (`isUpfront === true`)**: Eligible for all active members (or members without a `leftAt` exit marker), regardless of trip start date, so pre-booked hotels/rentals can be assigned before Day 1.
- **Standard Date-Scoped Expenses (`isUpfront === false`)**:
  - Compares timestamps (when both expense and `joinedAt`/`leftAt` include time) or `YYYY-MM-DD` calendar dates otherwise:
    - If `expenseDate < member.joinedAt`, the member is **automatically excluded** (e.g., a Day 4 joiner is not charged for Day 1–3 expenses).
    - If `!member.isActive && member.leftAt && expenseDate > member.leftAt`, the member is **automatically excluded** from expenses dated after their exit.
  - **Explicit Admin Override**: In `ExpensesView`, a Trip Admin can explicitly check/include an ineligible (early/late/left) member for a specific expense when an exception is agreed upon; an indicator flags overridden members transparently.

### 2. Rounding & Zero-Drift Conservation
- **Equal Split (`calculateEqualSplit`)**: Converts `totalAmount` to integer minor units `U` across `N` selected participants. Each participant gets `floor(U / N)` minor units, and the exact remainder `U % N` minor units is distributed `+1` unit to the earliest participants in list order.
- **Exact Split (`calculateExactSplit`)**: Converts every entry to integer minor units and enforces `sum(units) === totalUnits`, blocking submission with an exact discrepancy message if they differ.
- **Percentage Split (`calculatePercentageSplit`)**: Validates percentages total `100%` (±`0.05%` tolerance), computes exact minor-unit floors `floor(U * pct / 100)`, and distributes remaining units using **Hamilton's Largest Remainder Method** (tie-broken deterministically by participant index).
- **Multi-Currency Aggregation (`computeTripAnalytics`)**: Converts each expense into `baseCurrency` in integer minor units and applies largest-remainder conservation across its participant shares so `sum(paid) === sum(consumed)` and `sum(netBalance) === 0` holds universally.

### 3. Minimum-Transaction Debt Simplification (`simplifyDebtsGreedy`)
1. Computes each member's integer minor-unit net balance: `netUnits = paidUnits - consumedUnits`.
2. Separates members into **Creditors** (`netUnits > 0`, owed money) and **Debtors** (`netUnits < 0`, owe money), sorting both descending by magnitude (tie-broken deterministically by `memberId`).
3. Greedily matches the largest debtor with the largest creditor, emitting a transfer of `min(debtor.units, creditor.units)` and decrementing both until all balances reach `0`.
4. **Result**: Eliminates circular debts (`A → B → C → A` collapses to `0` or minimal direct transfers) and guarantees at most `M - 1` transactions for `M` non-zero participants.

---

## Edge Cases Handled

| Scenario (Section 5) | How TripSplit Handles It |
| :--- | :--- |
| **Person joins mid-trip** | `getEligibleMembersForExpense` automatically excludes them from expenses dated before their `joinedAt` date/time; Admins can still explicitly include them if needed. |
| **Person leaves early** | Marking a member inactive sets `leftAt`; expenses dated after `leftAt` automatically exclude them by default. |
| **Expense split among only some people** | Custom participant checklists allow splitting any bill among any subset of members; uninvolved members' `consumed` balances remain untouched. |
| **Same person pays and is part of the split** | Payer receives `+total` in `paid` and `-share` in `consumed`, so `netBalance` reflects only what others owe them (`total - ownShare`). |
| **Amounts that don't divide evenly** | Integer minor-unit allocation + largest-remainder distribution guarantees splits sum to the exact expense total down to the last paisa/cent. |
| **Circular debts (`A → B → C → A`)** | Netting `paid - consumed` per person followed by `simplifyDebtsGreedy` cancels cycles automatically and outputs minimal transfers. |
| **Two people editing at the same time** | Cloud Firestore atomic batches, per-document subcollections (`members`, `stops`, `expenses`), and `onSnapshot` listeners prevent data overwrite/corruption. |
| **New stop added between two existing stops** | `insertStopBetween` splices the stop at the target leg, normalizes sequential `order` indices, recalculates durations, and updates the live map & weather schedule for everyone. |
| **Travel mode changed between two stops** | Updating any stop's `travelMode` saves to Firestore/sandbox immediately, updates leg badges, refreshes route polylines on the OSM map, and updates the upfront estimator. |

---

## Tech Stack & Architecture

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Motion
- **Mapping & Geocoding (100% Keyless)**:
  - **Leaflet** + **OpenStreetMap** raster tiles for interactive map rendering
  - **OSRM** (`router.project-osrm.org`) for driving polylines & leg distances
  - **Photon** (`photon.komoot.io`) + **Open-Meteo Geocoding** for verified worldwide place autocomplete
- **Weather & FX (100% Keyless)**:
  - **Open-Meteo Forecast API** for up to 16-day stop-matched weather
  - **Open Exchange Rates** (`open.er-api.com`) with built-in deterministic FX fallback rates
- **Database, Auth & Security**:
  - **Firebase Authentication** (Google Sign-In)
  - **Cloud Firestore** with real-time listeners and strict validation/RBAC rules in [`firestore.rules`](firestore.rules)
  - **Local Guest Sandbox** (`localStorage`) for instant unauthenticated evaluation

### Project Structure

```text
├── firestore.rules                   # Strict RBAC, schema validation & closed-trip immutability rules
├── firebase-blueprint.json           # Firestore schema & entity definitions
├── firebase-applet-config.json       # Firebase client project configuration
├── vercel.json                       # Vite SPA routing rewrite config for Vercel
├── .env.example                      # Optional environment variable template
└── src/
    ├── App.tsx                       # Root workspace shell, Cloud/Sandbox sync, FX & live clock state
    ├── firebase.ts                   # Firebase Auth & Firestore SDK initialization
    ├── types/trip.ts                 # TypeScript interfaces for trips, members, stops, expenses & splits
    ├── components/
    │   ├── OpeningPage.tsx           # "Say hello to trips, with TripSplit" welcome page, new-trip form & saved trips panel
    │   ├── TripsSidebar.tsx          # Collapsible workspace side rail / mobile drawer to switch or remove trips anytime
    │   ├── TopBar.tsx                # Navigation tabs, top-left TripSplit home button & auth/new-trip actions
    │   ├── OverviewView.tsx          # Hero pulse, trip progress, upfront estimator & weather tabs
    │   ├── RoutePlannerView.tsx      # Multi-stop editor, quick halts, schedule validator & date/dest sync
    │   ├── OsmRouteMapPanel.tsx      # Keyless Leaflet + OSRM interactive multi-stop route map
    │   ├── LocationAutocompleteInput.tsx # Keyless verified worldwide location search dropdown
    │   ├── ExpensesView.tsx          # Expense feed, filters & Equal/Exact/Percentage split modal
    │   ├── MembersView.tsx           # Invite links/codes, role controls, join/leave timestamps & grouping
    │   ├── SettlementView.tsx        # Minimal settlement transfers & SVG/bar analytical charts
    │   ├── TripWeatherLoader.tsx     # Stop-to-day Open-Meteo weather fetcher & adaptive theme resolver
    │   ├── TripWeatherForecast.tsx   # 16-day stop-matched weather forecast UI
    │   ├── DestinationCorridorVisual.tsx # Route corridor header visual
    │   ├── TripModals.tsx            # Create Trip (verified places) & Join by Code modals
    │   └── GoogleSignInButton.tsx    # Google Auth trigger
    ├── lib/
    │   ├── splitEngine.ts            # Deterministic splits, date eligibility, rounding & greedy debt simplification
    │   ├── routeEngine.ts            # Stop ordering, leg insertion, date shifting & timeline validation
    │   ├── estimator.ts              # Regional, path & mode-adjusted upfront budget estimator
    │   ├── currency.ts               # 39-currency minor-unit math & deterministic FX converter
    │   ├── dateProgress.ts           # Live clock & trip day progress calculations
    │   ├── weatherTheme.ts           # Weather-adaptive UI palette engine
    │   ├── weatherSchedule.ts        # Day-to-stop weather mapping logic
    │   ├── destinationVisuals.ts     # Active stop/destination visual state resolver
    │   └── demoData.ts               # Pre-loaded Rajasthan Heritage Circuit demo bundle
    └── services/
        ├── tripService.ts            # Cloud Firestore CRUD/subscriptions + localStorage sandbox persistence
        ├── locationService.ts        # Keyless Photon + Open-Meteo geocoding search service
        └── weatherService.ts         # Keyless Open-Meteo weather client
```

---

## Setup Steps & Environment Variables

### Prerequisites
- **Node.js** `v18+` (recommended `v20+`) and `npm`

### Local Development

1. **Clone the repository and install dependencies**
   ```bash
   npm install
   ```

2. **Environment variables**
   Copy `.env.example` to `.env` if configuring optional runtime variables:
   ```bash
   cp .env.example .env
   ```
   - **No Google Maps, Weather, or Location API keys are needed.** Maps, place search, routing, weather forecasts, and currency rates are 100% keyless.
   - Firebase Web SDK configuration is stored in `firebase-applet-config.json`.
   - Optional variables in `.env.example`:
     - `APP_URL`: Public deployment URL (optional; client invite links automatically derive from `window.location.origin`).
     - `GEMINI_API_KEY`: Template placeholder only (not required by any core TripSplit workflow).

3. **Run the development server**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

4. **Type-check and build for production**
   ```bash
   npm run lint
   npm run build
   ```

---

## Deployment

The project includes [`vercel.json`](vercel.json) configured for Vite static SPA deployment with catch-all `index.html` rewrites (so `?join=CODE` invite URLs work cleanly on refresh):

- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`

Deploy directly to **Vercel**, **Netlify**, or **Firebase Hosting** (`firebase.rules` included for Firestore security deployment).

---

## Screenshots & UI Walkthrough

> _Add screenshots of your live deployment inside a `docs/screenshots/` folder (e.g., `overview.png`, `route-map.png`, `expenses.png`, `settlement.png`) and link them here before final submission._

| Workspace View | What It Shows |
| :--- | :--- |
| **Opening Page & Saved Trips** | **"Say hello to trips, with TripSplit"** greeting, direct New Trip composer with verified places, scenic road-trip artwork, and side panel to explore or remove saved trips anytime. (Click **`TripSplit`** in the top-left corner from any workspace view to return here.) |
| **Overview & Estimator** | Weather-adaptive hero banner, live trip progress bar, running balance pulse, Upfront Budget Estimator (stay tier, food preference, extra costs), and stop-matched 16-day weather forecast. |
| **Route & Stops** | Interactive keyless OpenStreetMap route map with numbered pins & OSRM road polylines, sequential stop timeline, per-leg travel modes, quick washroom/restaurant halts, mid-route stop insertion, and date/destination editors. |
| **Expenses & Splits** | Multi-currency expense ledger, category/upfront filters, late-joiner/early-leaver automatic filtering with Admin override, and Equal / Exact / Percentage split calculators. |
| **Members & Roles** | Shareable invite link & join code copy bar, Trip Admin vs. Member badges, join/exit timestamp tracking, active/left toggles, and gender/status grouping. |
| **Settlement & Insights** | Trip Close/Reopen control, Minimal Settlement Payments list, Paid vs. Consumed bar chart, Category-Wise Spend donut chart, and Day-Wise Spend trend chart. |
