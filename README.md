# TripSplit

A collaborative multi-stop trip planner, shared expense tracker, and deterministic settlement calculator built with React, TypeScript, Tailwind CSS, and Firebase.

## Features

- **Tabbed Workspace Navigation**: Organized across five clean sections — **Overview & Estimator**, **Route & Stops**, **Expenses & Splits**, **Members & Roles**, and **Settlement & Insights** — with a mobile thumb-zone bar and quick trip close/reopen controls.
- **Weather-Adaptive Color Themes**: Automatically shifts the subtle app-wide color palette (*Sunlit Sandstone*, *Coastal Aqua*, *Alpine Sky*, *Cozy Slate & Amber*, or *Verdant Emerald*) based on destination weather and itinerary forecasts.
- **Keyless Daily Weather Forecasts**: Fetches up to 16 days of daily temperature, precipitation probability, wind speed, UV index, and travel advisories matched to each day's stop using Open-Meteo Geocoding & Forecast APIs (no API keys required).
- **Interactive Keyless Route Map & Verified Place Search**: Renders numbered stop pins and OSRM road/direct route corridors on an interactive OpenStreetMap (Leaflet) canvas with no API keys required, backed by Photon (OpenStreetMap) + Open-Meteo verified worldwide location dropdowns, sequential timeline validation, quick halts, and editable destinations.
- **Location & Mode-Adjusted Upfront Estimator**: Estimates per-person stay, dining (veg/non-veg/mixed), and custom costs based on regional cost benchmarks, travel modes, stop intensity, and traveler luxury tiers — with no forced transport estimation.
- **Deterministic Expense Splitting & 39-Currency FX**: Supports equal, exact, and percentage splits, active join/leave date eligibility, upfront bill sharing, and deterministic currency conversion into the trip base currency and display currency.
- **Minimum-Transaction Settlement**: Simplifies group balances deterministically using greedy creditor-debtor matching, category breakdowns, and daily spend charts.
- **Guest Sandbox + Firebase Cloud Sync**: Instant local sandbox mode (`localStorage`) persisted across refreshes, plus Google sign-in for real-time collaborative trips backed by Cloud Firestore and role-based security rules.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Leaflet, Lucide Icons
- **Backend / Sync**: Firebase Authentication & Cloud Firestore (`firestore.rules`)
- **Integrations (100% Keyless)**:
  - OpenStreetMap tiles, Leaflet, and OSRM road routing
  - Photon (OpenStreetMap) & Open-Meteo Geocoding for verified worldwide location search
  - Open-Meteo 16-day Weather Forecast API
  - Open Exchange Rates fallback (`open.er-api.com`) with built-in deterministic FX table

## Getting Started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env` if running locally with optional server/OAuth settings:

   ```bash
   cp .env.example .env
   ```

   Firebase client configuration is stored in `firebase-applet-config.json`.

3. **Start the development server**

   ```bash
   npm run dev
   ```

   Runs on `http://localhost:3000`.

4. **Type-check & build for production**

   ```bash
   npm run lint
   npm run build
   ```

## Project Structure

- `src/App.tsx` — Root workspace shell, auth/cloud/sandbox sync, currency & live clock state
- `src/components/` — Tab views (`OverviewView`, `RoutePlannerView`, `ExpensesView`, `MembersView`, `SettlementView`), `TopBar`, modals, `OsmRouteMapPanel`, `LocationAutocompleteInput`, and weather forecast UI
- `src/lib/` — Deterministic math engines (`splitEngine.ts`, `estimator.ts`, `routeEngine.ts`, `currency.ts`, `dateProgress.ts`, `weatherTheme.ts`, `destinationVisuals.ts`)
- `src/services/` — Firestore/sandbox persistence (`tripService.ts`), keyless Open-Meteo weather (`weatherService.ts`), keyless Photon/OSM worldwide location lookup (`locationService.ts`)
- `firestore.rules` — Firestore security rules enforcing admin, member, and closed-trip immutability
