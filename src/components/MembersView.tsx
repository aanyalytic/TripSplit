import { FormEvent, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  FoodPreference,
  GenderOption,
  LuxuryTier,
  MemberRole,
  Trip,
  TripMember,
} from '../types/trip';
import { formatAppErrorMessage, makeSafeId } from '../lib/tripHelpers';
import { AccessibleModal } from './AccessibleModal';

interface MembersViewProps {
  trip: Trip;
  members: TripMember[];
  isAdmin: boolean;
  isClosed: boolean;
  todayDateKey: string;
  liveDateTimeInput: string;
  onSaveMember: (member: TripMember, isNew: boolean) => Promise<void>;
  onDeleteMember: (memberId: string) => Promise<void>;
}

const GENDER_LABELS: Record<GenderOption, string> = {
  female: 'Female',
  male: 'Male',
  'non-binary': 'Non-Binary',
  'prefer-not-to-say': 'Prefer not to say',
};

export function MembersView({
  trip,
  members,
  isAdmin,
  isClosed,
  todayDateKey,
  liveDateTimeInput,
  onSaveMember,
  onDeleteMember,
}: MembersViewProps) {
  const [groupMode, setGroupMode] = useState<'all' | 'gender' | 'status'>('all');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TripMember | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<MemberRole>('member');
  const [gender, setGender] = useState<GenderOption>('female');
  const [joinedAt, setJoinedAt] = useState(`${trip.startDate}T08:00`);
  const [luxuryTier, setLuxuryTier] = useState<LuxuryTier>('standard');
  const [foodPreference, setFoodPreference] = useState<FoodPreference>('veg');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Mark-left modal state
  const [leavingMember, setLeavingMember] = useState<TripMember | null>(null);
  const [leftAtInput, setLeftAtInput] = useState(liveDateTimeInput);

  const shareUrl = `${window.location.origin}?join=${encodeURIComponent(trip.joinCode)}`;

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      // Fallback ignored
    }
  };

  const openAddMemberModal = () => {
    setEditingMember(null);
    setName('');
    setRole('member');
    setGender('female');
    setJoinedAt(`${trip.startDate}T08:00`);
    setLuxuryTier('standard');
    setFoodPreference('veg');
    setAddOpen(true);
  };

  const openEditMemberModal = (member: TripMember) => {
    setEditingMember(member);
    setName(member.name);
    setRole(member.role);
    setGender(member.gender);
    setJoinedAt(member.joinedAt.slice(0, 16) || `${trip.startDate}T08:00`);
    setLuxuryTier(member.luxuryTier);
    setFoodPreference(member.foodPreference);
    setAddOpen(true);
  };

  const handleSaveMemberForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setActionError(null);
    try {
      if (editingMember) {
        await onSaveMember(
          {
            ...editingMember,
            name: name.trim(),
            role,
            gender,
            joinedAt,
            luxuryTier,
            foodPreference,
          },
          false
        );
      } else {
        const member: TripMember = {
          id: makeSafeId('mem'),
          tripId: trip.id,
          name: name.trim(),
          role,
          gender,
          joinedAt,
          leftAt: '',
          isActive: true,
          linkedUid: '',
          luxuryTier,
          foodPreference,
          extraCost: 0,
        };
        await onSaveMember(member, true);
      }
      setName('');
      setEditingMember(null);
      setAddOpen(false);
    } catch (err) {
      setActionError(formatAppErrorMessage(err, 'Unable to save member.'));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmLeave = async (e: FormEvent) => {
    e.preventDefault();
    if (!leavingMember) return;
    setSaving(true);
    setActionError(null);
    try {
      await onSaveMember(
        {
          ...leavingMember,
          isActive: false,
          leftAt: leftAtInput,
        },
        false
      );
      setLeavingMember(null);
    } catch (err) {
      setActionError(formatAppErrorMessage(err, 'Unable to update member status.'));
    } finally {
      setSaving(false);
    }
  };

  const handleReactivate = async (member: TripMember) => {
    setSaving(true);
    setActionError(null);
    try {
      await onSaveMember({ ...member, isActive: true, leftAt: '' }, false);
    } catch (err) {
      setActionError(formatAppErrorMessage(err, 'Unable to reactivate member.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRole = async (member: TripMember) => {
    if (!isAdmin || isClosed) return;
    setSaving(true);
    setActionError(null);
    try {
      await onSaveMember(
        { ...member, role: member.role === 'admin' ? 'member' : 'admin' },
        false
      );
    } catch (err) {
      setActionError(formatAppErrorMessage(err, 'Unable to update member role.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMember = async (memberId: string) => {
    setDeletingId(memberId);
    setActionError(null);
    try {
      await onDeleteMember(memberId);
    } catch (err) {
      setActionError(formatAppErrorMessage(err, 'Unable to remove member.'));
    } finally {
      setDeletingId(null);
    }
  };

  const groupedMembers = useMemo(() => {
    if (groupMode === 'gender') {
      const groups: { title: string; items: TripMember[] }[] = [];
      (['female', 'male', 'non-binary', 'prefer-not-to-say'] as GenderOption[]).forEach((g) => {
        const items = members.filter((m) => m.gender === g);
        if (items.length > 0) {
          groups.push({ title: `${GENDER_LABELS[g]} (${items.length})`, items });
        }
      });
      return groups;
    }
    if (groupMode === 'status') {
      const active = members.filter((m) => m.isActive);
      const inactive = members.filter((m) => !m.isActive);
      const groups: { title: string; items: TripMember[] }[] = [];
      if (active.length > 0) groups.push({ title: `Active Travelers (${active.length})`, items: active });
      if (inactive.length > 0) groups.push({ title: `Left / Inactive (${inactive.length})`, items: inactive });
      return groups;
    }
    return [{ title: `All Trip Travelers (${members.length})`, items: members }];
  }, [groupMode, members]);

  return (
    <div className="space-y-6">
      {actionError && (
        <div
          role="alert"
          className="p-3 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-2 text-xs text-red-800"
        >
          <span>{actionError}</span>
          <button
            type="button"
            aria-label="Dismiss member error"
            onClick={() => setActionError(null)}
            className="text-red-700 hover:text-red-900 p-1"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Share Join Code & Invite Link */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900">Group Members &amp; Invites</h2>
          <p className="text-xs text-slate-500">
            Share the join code or link so collaborators join with an automatic timestamp. Mark members inactive from a specific date to exclude them from later splits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono tabular-nums font-semibold text-slate-900">
            Code: {trip.joinCode}
          </div>
          <button
            type="button"
            onClick={() => handleCopy(trip.joinCode, 'code')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg min-h-[40px]"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-green-700" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
            {copiedCode ? 'Copied Code' : 'Copy Code'}
          </button>
          <button
            type="button"
            onClick={() => handleCopy(shareUrl, 'link')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg min-h-[40px]"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-green-700" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
            {copiedLink ? 'Copied Link' : 'Copy Invite Link'}
          </button>
          {isAdmin && !isClosed && (
            <button
              type="button"
              onClick={openAddMemberModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white ts-accent-bg ts-press rounded-lg min-h-[40px]"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Member
            </button>
          )}
        </div>
      </div>

      {/* Grouping Segmented Bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            aria-pressed={groupMode === 'all'}
            onClick={() => setGroupMode('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              groupMode === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Members
          </button>
          <button
            type="button"
            aria-pressed={groupMode === 'gender'}
            onClick={() => setGroupMode('gender')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              groupMode === 'gender' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Group by Gender
          </button>
          <button
            type="button"
            aria-pressed={groupMode === 'status'}
            onClick={() => setGroupMode('status')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              groupMode === 'status' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active / Left
          </button>
        </div>
      </div>

      {/* Member Groups */}
      {members.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-900">No members in this trip yet</p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedMembers.map((group) => (
            <div key={group.title} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700">
                {group.title}
              </div>
              <div className="divide-y divide-slate-100">
                {group.items.map((m) => (
                  <div
                    key={m.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">{m.name}</span>
                        <span className="text-xs text-slate-500">·</span>
                        <span
                          className={`text-xs font-medium ${
                            m.role === 'admin' ? 'ts-accent-text' : 'text-slate-600'
                          }`}
                        >
                          {m.role === 'admin' ? 'Trip Admin' : 'Member'}
                        </span>
                        <span className="text-xs text-slate-500">·</span>
                        <span className="text-xs text-slate-600">{GENDER_LABELS[m.gender]}</span>
                        <span className="text-xs text-slate-500">·</span>
                        {(() => {
                          const joinDay = (m.joinedAt || '').slice(0, 10);
                          const isScheduledLater = m.isActive && joinDay > todayDateKey;
                          return (
                            <span
                              className={`text-xs font-medium ${
                                !m.isActive
                                  ? 'text-amber-700'
                                  : isScheduledLater
                                  ? 'text-sky-700'
                                  : 'text-green-700'
                              }`}
                            >
                              {!m.isActive
                                ? `Left ${m.leftAt ? m.leftAt.replace('T', ' ') : ''}`
                                : isScheduledLater
                                ? `Scheduled (joins ${joinDay})`
                                : 'Active'}
                            </span>
                          );
                        })()}
                      </div>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        Joined {m.joinedAt.replace('T', ' ')} · Tier: {m.luxuryTier} · Food: {m.foodPreference}
                      </p>
                    </div>

                    {isAdmin && !isClosed && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => openEditMemberModal(m)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg min-h-[36px]"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleToggleRole(m)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg min-h-[36px]"
                        >
                          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                          {m.role === 'admin' ? 'Make Member' : 'Make Admin'}
                        </button>

                        {m.isActive ? (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => {
                              setLeavingMember(m);
                              setLeftAtInput(liveDateTimeInput);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg min-h-[36px]"
                          >
                            <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                            Mark Left
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleReactivate(m)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-green-800 bg-green-50 border border-green-200 hover:bg-green-100 rounded-lg min-h-[36px]"
                          >
                            Reactivate
                          </button>
                        )}

                        {members.length > 1 && (
                          <button
                            type="button"
                            disabled={saving || deletingId === m.id}
                            aria-label={`Remove ${m.name}`}
                            onClick={() => void handleDeleteMember(m.id)}
                            className="p-2 text-red-600 hover:text-red-800 hover:bg-red-50 disabled:opacity-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Member Modal */}
      <AccessibleModal
        open={addOpen}
        onClose={() => {
          setEditingMember(null);
          setAddOpen(false);
        }}
        labelledBy="member-modal-title"
        maxWidthClass="max-w-md"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id="member-modal-title" className="text-lg font-semibold text-slate-900">
            {editingMember ? `Edit ${editingMember.name}` : 'Add Trip Member'}
          </h3>
          <button
            type="button"
            aria-label="Close member modal"
            onClick={() => {
              setEditingMember(null);
              setAddOpen(false);
            }}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg ts-press"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={handleSaveMemberForm} className="space-y-4">
          <div>
            <label htmlFor="member-full-name" className="block text-xs font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              id="member-full-name"
              type="text"
              required
              maxLength={80}
              placeholder="e.g., Priya Sharma"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg ts-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="member-role" className="block text-xs font-medium text-slate-700 mb-1">
                Role
              </label>
              <select
                id="member-role"
                value={role}
                onChange={(e) => setRole(e.target.value as MemberRole)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label htmlFor="member-gender" className="block text-xs font-medium text-slate-700 mb-1">
                Gender
              </label>
              <select
                id="member-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as GenderOption)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
              >
                {(Object.keys(GENDER_LABELS) as GenderOption[]).map((g) => (
                  <option key={g} value={g}>
                    {GENDER_LABELS[g]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="member-joined-at" className="block text-xs font-medium text-slate-700 mb-1">
              Join Date &amp; Time
            </label>
            <input
              id="member-joined-at"
              type="datetime-local"
              required
              value={joinedAt}
              onChange={(e) => setJoinedAt(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="member-luxury-tier" className="block text-xs font-medium text-slate-700 mb-1">
                Stay Tier
              </label>
              <select
                id="member-luxury-tier"
                value={luxuryTier}
                onChange={(e) => setLuxuryTier(e.target.value as LuxuryTier)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
              >
                <option value="budget">Budget</option>
                <option value="standard">Standard</option>
                <option value="luxury">Luxury</option>
              </select>
            </div>
            <div>
              <label htmlFor="member-food-pref" className="block text-xs font-medium text-slate-700 mb-1">
                Food Pref
              </label>
              <select
                id="member-food-pref"
                value={foodPreference}
                onChange={(e) => setFoodPreference(e.target.value as FoodPreference)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white ts-input"
              >
                <option value="veg">Vegetarian</option>
                <option value="non-veg">Non-Vegetarian</option>
                <option value="vegan">Vegan</option>
                <option value="jain">Jain</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setEditingMember(null);
                setAddOpen(false);
              }}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white ts-accent-bg ts-press rounded-lg"
            >
              {saving ? 'Saving...' : editingMember ? 'Save Changes' : 'Add Member'}
            </button>
          </div>
        </form>
      </AccessibleModal>

      {/* Mark Member Left Modal */}
      <AccessibleModal
        open={Boolean(leavingMember)}
        onClose={() => setLeavingMember(null)}
        labelledBy="leave-member-modal-title"
        maxWidthClass="max-w-md"
      >
        {leavingMember && (
          <>
            <div className="flex items-center justify-between gap-2">
              <h3 id="leave-member-modal-title" className="text-lg font-semibold text-slate-900">
                Mark {leavingMember.name} as Left / Inactive
              </h3>
              <button
                type="button"
                aria-label="Close member exit modal"
                onClick={() => setLeavingMember(null)}
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg ts-press"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Expenses dated after this exit date/time will automatically exclude {leavingMember.name} by default (unless explicitly included by an Admin).
            </p>
            <form onSubmit={handleConfirmLeave} className="space-y-4">
              <div>
                <label htmlFor="member-exit-at" className="block text-xs font-medium text-slate-700 mb-1">
                  Exit Date &amp; Time
                </label>
                <input
                  id="member-exit-at"
                  type="datetime-local"
                  required
                  value={leftAtInput}
                  onChange={(e) => setLeftAtInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg ts-input"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLeavingMember(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg"
                >
                  {saving ? 'Updating...' : 'Confirm Exit'}
                </button>
              </div>
            </form>
          </>
        )}
      </AccessibleModal>
    </div>
  );
}
