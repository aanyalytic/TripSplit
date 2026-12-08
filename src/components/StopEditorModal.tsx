import { Dispatch, FormEvent, SetStateAction } from 'react';
import { X } from 'lucide-react';
import { StopType, TravelMode } from '../types/trip';
import { TRAVEL_MODE_LABELS } from '../lib/routeEngine';
import { AccessibleModal } from './AccessibleModal';
import { LocationAutocompleteInput } from './LocationAutocompleteInput';

export const STOP_TYPE_LABELS: Record<StopType, string> = {
  origin: 'Origin',
  destination: 'Destination',
  hotel: 'Hotel / Stay',
  sightseeing: 'Sightseeing',
  washroom: 'Washroom Halt',
  restaurant: 'Restaurant',
  custom: 'Custom Stop',
};

export interface StopDraft {
  id: string;
  name: string;
  location: string;
  stopType: StopType;
  travelMode: TravelMode;
  arrivalTime: string;
  departureTime: string;
  notes: string;
}

interface StopEditorModalProps {
  open: boolean;
  editingStopId: string | null;
  insertAfterIndex: number | null;
  draft: StopDraft;
  setDraft: Dispatch<SetStateAction<StopDraft>>;
  editingInitialLocation: string;
  saving: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onSubmit: (e: FormEvent) => Promise<void>;
  onValidityChange: (valid: boolean) => void;
}

export function StopEditorModal({
  open,
  editingStopId,
  insertAfterIndex,
  draft,
  setDraft,
  editingInitialLocation,
  saving,
  errorMsg,
  onClose,
  onSubmit,
  onValidityChange,
}: StopEditorModalProps) {
  return (
    <AccessibleModal
      open={open}
      onClose={onClose}
      labelledBy="stop-modal-title"
      maxWidthClass="max-w-lg"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id="stop-modal-title" className="text-lg font-semibold text-slate-900">
          {editingStopId
            ? 'Edit Route Stop'
            : insertAfterIndex !== null
            ? 'Insert Stop Between Legs'
            : 'Add Route Stop'}
        </h3>
        <button
          type="button"
          aria-label="Close stop modal"
          onClick={onClose}
          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg ts-press"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="stop-type-select" className="block text-xs font-medium text-slate-700 mb-1">
              Stop Type
            </label>
            <select
              id="stop-type-select"
              value={draft.stopType}
              onChange={(e) => setDraft({ ...draft, stopType: e.target.value as StopType })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
            >
              {(Object.keys(STOP_TYPE_LABELS) as StopType[]).map((t) => (
                <option key={t} value={t}>
                  {STOP_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="stop-travel-mode" className="block text-xs font-medium text-slate-700 mb-1">
              Travel Mode to Stop
            </label>
            <select
              id="stop-travel-mode"
              value={draft.travelMode}
              onChange={(e) => setDraft({ ...draft, travelMode: e.target.value as TravelMode })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
            >
              {(Object.keys(TRAVEL_MODE_LABELS) as TravelMode[]).map((m) => (
                <option key={m} value={m}>
                  {TRAVEL_MODE_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="stop-title-input" className="block text-xs font-medium text-slate-700 mb-1">
            Stop Title
          </label>
          <input
            id="stop-title-input"
            type="text"
            required
            maxLength={120}
            placeholder="e.g., Amber Fort, Highway Washroom, Airport"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
          />
        </div>

        <div>
          <label htmlFor="stop-location-input" className="block text-xs font-medium text-slate-700 mb-1">
            Location (Verified Worldwide Place)
          </label>
          <LocationAutocompleteInput
            id="stop-location-input"
            maxLength={160}
            initialVerifiedValue={editingInitialLocation}
            placeholder="Type city, landmark, hotel, or place..."
            value={draft.location}
            onChange={(location) => setDraft((prev) => ({ ...prev, location }))}
            onSelectLocation={(opt) =>
              setDraft((prev) => ({
                ...prev,
                location: opt.label.slice(0, 160),
                name: prev.name.trim() ? prev.name : opt.name.slice(0, 120),
              }))
            }
            onValidityChange={onValidityChange}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="stop-arrival-time" className="block text-xs font-medium text-slate-700 mb-1">
              Arrival Date &amp; Time
            </label>
            <input
              id="stop-arrival-time"
              type="datetime-local"
              required
              value={draft.arrivalTime}
              onChange={(e) => setDraft({ ...draft, arrivalTime: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
            />
          </div>
          <div>
            <label htmlFor="stop-departure-time" className="block text-xs font-medium text-slate-700 mb-1">
              Departure Date &amp; Time
            </label>
            <input
              id="stop-departure-time"
              type="datetime-local"
              required
              value={draft.departureTime}
              onChange={(e) => setDraft({ ...draft, departureTime: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
            />
          </div>
        </div>

        <div>
          <label htmlFor="stop-notes-input" className="block text-xs font-medium text-slate-700 mb-1">
            Stay / Stop Notes
          </label>
          <textarea
            id="stop-notes-input"
            rows={3}
            maxLength={500}
            placeholder="Hotel confirmation, check-in details, parking, or meal notes..."
            value={draft.notes}
            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg min-h-[40px] ts-press"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-white ts-accent-bg ts-press disabled:opacity-50 rounded-lg min-h-[40px]"
          >
            {saving ? 'Saving...' : editingStopId ? 'Save Changes' : 'Add Stop'}
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}
