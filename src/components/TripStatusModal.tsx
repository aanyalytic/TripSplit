import { useState } from 'react';
import { Lock, Unlock, X } from 'lucide-react';
import { formatAppErrorMessage } from '../lib/tripHelpers';
import { Trip } from '../types/trip';
import { AccessibleModal } from './AccessibleModal';

interface TripStatusModalProps {
  open: boolean;
  trip: Trip | null;
  onClose: () => void;
  onConfirmToggle: () => Promise<void>;
  onAfterCloseTrip: () => void;
}

export function TripStatusModal({
  open,
  trip,
  onClose,
  onConfirmToggle,
  onAfterCloseTrip,
}: TripStatusModalProps) {
  const [updating, setUpdating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!trip) return null;

  const isClosing = trip.status === 'active';

  const handleConfirm = async () => {
    setUpdating(true);
    setErrorMsg(null);
    try {
      await onConfirmToggle();
      onClose();
      if (isClosing) {
        onAfterCloseTrip();
      }
    } catch (err) {
      setErrorMsg(formatAppErrorMessage(err, 'Unable to update trip status.'));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <AccessibleModal
      open={open}
      onClose={() => {
        if (!updating) {
          setErrorMsg(null);
          onClose();
        }
      }}
      labelledBy="trip-status-modal-title"
      maxWidthClass="max-w-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {isClosing ? (
            <Lock className="w-5 h-5 text-slate-800 shrink-0" aria-hidden="true" />
          ) : (
            <Unlock className="w-5 h-5 ts-accent-text shrink-0" aria-hidden="true" />
          )}
          <h3 id="trip-status-modal-title" className="text-base font-semibold text-slate-900">
            {isClosing ? 'Close Trip & Finalize Settlement?' : 'Reopen Trip for Edits?'}
          </h3>
        </div>
        <button
          type="button"
          aria-label="Close dialog"
          disabled={updating}
          onClick={onClose}
          className="p-1 text-slate-600 hover:text-slate-900 rounded-lg"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      <p className="text-xs text-slate-600 leading-relaxed">
        {isClosing
          ? `Closing "${trip.name}" locks route stops, member changes, and new expenses so the group can settle final transfers cleanly. You can reopen it later if needed.`
          : `Reopening "${trip.name}" unlocks stops, members, and the shared expense ledger for further edits.`}
      </p>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          disabled={updating}
          onClick={onClose}
          className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg ts-press min-h-[38px]"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={updating}
          onClick={() => void handleConfirm()}
          className={`px-4 py-2 text-xs font-semibold text-white rounded-lg ts-press min-h-[38px] ${
            isClosing ? 'bg-slate-900 hover:bg-slate-800' : 'ts-accent-bg'
          }`}
        >
          {updating
            ? 'Updating...'
            : isClosing
            ? 'Close Trip & View Settlement'
            : 'Confirm Reopen'}
        </button>
      </div>
    </AccessibleModal>
  );
}
