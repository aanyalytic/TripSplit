import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { buildRajasthanDemoBundle } from '../lib/demoData';
import {
  GenderOption,
  Trip,
  TripBundle,
  TripExpense,
  TripMember,
  TripStop,
} from '../types/trip';

const SANDBOX_STORAGE_KEY = 'tripsplit_sandbox_bundles_v1';

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function makeJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'TRP';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function clampStr(val: string | undefined | null, maxLen: number, fallback = ''): string {
  const str = (val ?? fallback).trim();
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function clampCurrency(code: string | undefined): string {
  const cleaned = (code ?? 'INR').toUpperCase().replace(/[^A-Z]/g, '');
  return cleaned.length === 3 ? cleaned : 'INR';
}

function formatLocalDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// --- Local Sandbox Persistence (Guest / Pre-Sign-In Mode) ---

export function loadSandboxBundles(): TripBundle[] {
  try {
    const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (raw === null) {
      const initial = [buildRajasthanDemoBundle('demo_aman')];
      saveSandboxBundles(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as TripBundle[];
    if (!Array.isArray(parsed)) {
      const initial = [buildRajasthanDemoBundle('demo_aman')];
      saveSandboxBundles(initial);
      return initial;
    }
    return parsed;
  } catch {
    return [buildRajasthanDemoBundle('demo_aman')];
  }
}

export function saveSandboxBundles(bundles: TripBundle[]): void {
  try {
    localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(bundles));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

export function resetSandboxBundles(): TripBundle[] {
  const fresh = [buildRajasthanDemoBundle('demo_aman')];
  saveSandboxBundles(fresh);
  return fresh;
}

// --- Firestore User Profile & One-Time Demo Seed ---

export async function ensureUserProfile(user: User): Promise<{ demoSeeded: boolean }> {
  const userPath = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Traveler', 80, 'Traveler'),
        email: clampStr(user.email || 'user@example.com', 160, 'user@example.com'),
        demoSeeded: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { demoSeeded: false };
    }
    const data = snap.data();
    return { demoSeeded: Boolean(data?.demoSeeded) };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function seedRajasthanDemoToFirestore(user: User): Promise<string> {
  const tripId = makeSafeId('rajasthan');
  const joinCode = `RAJ${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const demo = buildRajasthanDemoBundle(user.uid);

  try {
    // Batch 1: Trip + Invite + 3 Members (5 docs)
    const batch1 = writeBatch(db);
    const tripRef = doc(db, 'trips', tripId);
    batch1.set(tripRef, {
      name: clampStr(demo.trip.name, 120),
      origin: clampStr(demo.trip.origin, 120),
      destination: clampStr(demo.trip.destination, 120),
      startDate: demo.trip.startDate,
      endDate: demo.trip.endDate,
      baseCurrency: clampCurrency(demo.trip.baseCurrency),
      status: 'active',
      joinCode,
      ownerId: user.uid,
      memberUids: [user.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch1.set(doc(db, 'tripInvites', joinCode), {
      tripId,
      tripName: clampStr(demo.trip.name, 120),
      origin: clampStr(demo.trip.origin, 120),
      destination: clampStr(demo.trip.destination, 120),
      baseCurrency: clampCurrency(demo.trip.baseCurrency),
      ownerId: user.uid,
      active: true,
      createdAt: serverTimestamp(),
    });

    for (const member of demo.members) {
      batch1.set(doc(db, `trips/${tripId}/members`, member.id), {
        tripId,
        name: clampStr(member.name, 80),
        role: member.role,
        gender: member.gender,
        joinedAt: member.joinedAt,
        leftAt: member.leftAt || '',
        isActive: member.isActive,
        linkedUid: member.role === 'admin' ? user.uid : '',
        luxuryTier: member.luxuryTier,
        foodPreference: member.foodPreference,
        extraCost: member.extraCost,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch1.commit();

    // Batch 2: 6 Stops + User demoSeeded flag (7 docs)
    const batch2 = writeBatch(db);
    for (const stop of demo.stops) {
      batch2.set(doc(db, `trips/${tripId}/stops`, stop.id), {
        tripId,
        order: stop.order,
        name: clampStr(stop.name, 120),
        location: clampStr(stop.location, 160),
        stopType: stop.stopType,
        travelMode: stop.travelMode,
        arrivalTime: stop.arrivalTime,
        departureTime: stop.departureTime,
        stayDurationMinutes: stop.stayDurationMinutes,
        notes: clampStr(stop.notes, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch2.update(doc(db, 'users', user.uid), {
      displayName: clampStr(user.displayName || 'Traveler', 80, 'Traveler'),
      demoSeeded: true,
      updatedAt: serverTimestamp(),
    });
    await batch2.commit();

    // Batch 3: 6 Expenses (6 docs)
    const batch3 = writeBatch(db);
    for (const exp of demo.expenses) {
      batch3.set(doc(db, `trips/${tripId}/expenses`, exp.id), {
        tripId,
        title: clampStr(exp.title, 140),
        amount: exp.amount,
        currency: clampCurrency(exp.currency),
        amountInBase: exp.amountInBase,
        category: exp.category,
        date: exp.date,
        paidByMemberId: exp.paidByMemberId,
        splitType: exp.splitType,
        isUpfront: exp.isUpfront,
        includedMemberIds: exp.includedMemberIds.slice(0, 50),
        splits: exp.splits.slice(0, 50),
        notes: clampStr(exp.notes, 500),
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch3.commit();

    return tripId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `trips/${tripId}`);
  }
}

// --- Firestore Subscriptions ---

export function subscribeUserTrips(
  uid: string,
  onData: (trips: Trip[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = 'trips';
  const q = query(
    collection(db, path),
    where('memberUids', 'array-contains', uid),
    limit(25)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const withTime = snapshot.docs.map((d) => {
        const data = d.data();
        const createdMs =
          typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : 0;
        const trip: Trip = {
          id: d.id,
          name: data.name,
          origin: data.origin,
          destination: data.destination,
          startDate: data.startDate,
          endDate: data.endDate,
          baseCurrency: data.baseCurrency,
          status: data.status,
          joinCode: data.joinCode,
          ownerId: data.ownerId,
          memberUids: data.memberUids || [],
        };
        return { trip, createdMs };
      });
      withTime.sort((a, b) => b.createdMs - a.createdMs);
      onData(withTime.map((x) => x.trip));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeTripDetails(
  tripId: string,
  callbacks: {
    onMembers: (members: TripMember[]) => void;
    onStops: (stops: TripStop[]) => void;
    onExpenses: (expenses: TripExpense[]) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const membersPath = `trips/${tripId}/members`;
  const stopsPath = `trips/${tripId}/stops`;
  const expensesPath = `trips/${tripId}/expenses`;

  const unsubMembers = onSnapshot(
    query(collection(db, membersPath), limit(50)),
    (snap) => {
      const members: TripMember[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          tripId: data.tripId,
          name: data.name,
          role: data.role,
          gender: data.gender,
          joinedAt: data.joinedAt,
          leftAt: data.leftAt || '',
          isActive: Boolean(data.isActive),
          linkedUid: data.linkedUid || '',
          luxuryTier: data.luxuryTier || 'standard',
          foodPreference: data.foodPreference || 'veg',
          extraCost: Number(data.extraCost || 0),
        };
      });
      callbacks.onMembers(members);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, membersPath);
      } catch (e) {
        callbacks.onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );

  const unsubStops = onSnapshot(
    query(collection(db, stopsPath), orderBy('order', 'asc'), limit(100)),
    (snap) => {
      const stops: TripStop[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          tripId: data.tripId,
          order: Number(data.order ?? 0),
          name: data.name,
          location: data.location,
          stopType: data.stopType,
          travelMode: data.travelMode,
          arrivalTime: data.arrivalTime,
          departureTime: data.departureTime,
          stayDurationMinutes: Number(data.stayDurationMinutes ?? 0),
          notes: data.notes || '',
        };
      });
      callbacks.onStops(stops);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, stopsPath);
      } catch (e) {
        callbacks.onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );

  const unsubExpenses = onSnapshot(
    query(collection(db, expensesPath), limit(200)),
    (snap) => {
      const expenses: TripExpense[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            tripId: data.tripId,
            title: data.title,
            amount: Number(data.amount),
            currency: data.currency,
            amountInBase: Number(data.amountInBase),
            category: data.category,
            date: data.date,
            paidByMemberId: data.paidByMemberId,
            splitType: data.splitType,
            isUpfront: Boolean(data.isUpfront),
            includedMemberIds: data.includedMemberIds || [],
            splits: data.splits || [],
            notes: data.notes || '',
            createdByUid: data.createdByUid,
          };
        })
        .sort((a, b) => a.date.localeCompare(b.date));
      callbacks.onExpenses(expenses);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, expensesPath);
      } catch (e) {
        callbacks.onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );

  return () => {
    unsubMembers();
    unsubStops();
    unsubExpenses();
  };
}

// --- Firestore Trip Mutations ---

export async function createTripInFirestore(params: {
  user: User;
  name: string;
  adminName?: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  baseCurrency: string;
  adminGender: GenderOption;
}): Promise<string> {
  const tripId = makeSafeId('trip');
  const joinCode = makeJoinCode();
  const currency = clampCurrency(params.baseCurrency);
  const resolvedAdminName = clampStr(
    params.adminName?.trim() ||
      params.user.displayName ||
      params.user.email?.split('@')[0] ||
      'Trip Admin',
    80
  );

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'trips', tripId), {
      name: clampStr(params.name, 120),
      origin: clampStr(params.origin, 120),
      destination: clampStr(params.destination, 120),
      startDate: params.startDate,
      endDate: params.endDate,
      baseCurrency: currency,
      status: 'active',
      joinCode,
      ownerId: params.user.uid,
      memberUids: [params.user.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'tripInvites', joinCode), {
      tripId,
      tripName: clampStr(params.name, 120),
      origin: clampStr(params.origin, 120),
      destination: clampStr(params.destination, 120),
      baseCurrency: currency,
      ownerId: params.user.uid,
      active: true,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, `trips/${tripId}/members`, params.user.uid), {
      tripId,
      name: resolvedAdminName,
      role: 'admin',
      gender: params.adminGender,
      joinedAt: `${params.startDate}T08:00`,
      leftAt: '',
      isActive: true,
      linkedUid: params.user.uid,
      luxuryTier: 'standard',
      foodPreference: 'veg',
      extraCost: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Initial origin and destination stops
    batch.set(doc(db, `trips/${tripId}/stops`, makeSafeId('stop')), {
      tripId,
      order: 0,
      name: `${clampStr(params.origin, 80)} Departure`,
      location: clampStr(params.origin, 160),
      stopType: 'origin',
      travelMode: 'car',
      arrivalTime: `${params.startDate}T08:00`,
      departureTime: `${params.startDate}T08:30`,
      stayDurationMinutes: 30,
      notes: 'Trip origin departure point.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, `trips/${tripId}/stops`, makeSafeId('stop')), {
      tripId,
      order: 1,
      name: `${clampStr(params.destination, 80)} Arrival`,
      location: clampStr(params.destination, 160),
      stopType: 'destination',
      travelMode: 'car',
      arrivalTime: `${params.endDate}T12:00`,
      departureTime: `${params.endDate}T18:00`,
      stayDurationMinutes: 360,
      notes: 'Primary trip destination.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return tripId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `trips/${tripId}`);
  }
}

export async function joinTripByCodeInFirestore(params: {
  joinCode: string;
  user: User;
  name: string;
  gender: GenderOption;
}): Promise<string> {
  const code = params.joinCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!code || code.length < 4) {
    throw new Error('Please enter a valid join code (at least 4 characters).');
  }

  const invitePath = `tripInvites/${code}`;
  let tripId = '';
  try {
    const inviteSnap = await getDoc(doc(db, 'tripInvites', code));
    if (!inviteSnap.exists()) {
      throw new Error(`No trip found matching join code "${code}".`);
    }
    const inviteData = inviteSnap.data();
    if (!inviteData.active) {
      throw new Error(`Join code "${code}" is no longer active.`);
    }
    tripId = inviteData.tripId;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('No trip found') || error.message.includes('no longer active'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, invitePath);
  }

  const tripPath = `trips/${tripId}`;
  try {
    const tripSnap = await getDoc(doc(db, 'trips', tripId));
    if (!tripSnap.exists()) {
      throw new Error('The linked trip no longer exists.');
    }
    const tripData = tripSnap.data();
    const existingUids: string[] = tripData.memberUids || [];
    if (existingUids.includes(params.user.uid)) {
      return tripId;
    }
    if (tripData.status !== 'active') {
      throw new Error('This trip is closed and cannot accept new members.');
    }

    const joinedAt = formatLocalDateTime(new Date());
    const batch = writeBatch(db);
    batch.update(doc(db, 'trips', tripId), {
      memberUids: [...existingUids, params.user.uid],
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, `trips/${tripId}/members`, params.user.uid), {
      tripId,
      name: clampStr(params.name || params.user.displayName || 'Traveler', 80),
      role: 'member',
      gender: params.gender,
      joinedAt,
      leftAt: '',
      isActive: true,
      linkedUid: params.user.uid,
      luxuryTier: 'standard',
      foodPreference: 'veg',
      extraCost: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return tripId;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('closed') || error.message.includes('no longer exists'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, tripPath);
  }
}

export async function updateTripInFirestore(
  tripId: string,
  patch: Partial<Pick<Trip, 'name' | 'origin' | 'destination' | 'startDate' | 'endDate' | 'baseCurrency' | 'status'>>
): Promise<void> {
  const path = `trips/${tripId}`;
  try {
    const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.name !== undefined) cleanPatch.name = clampStr(patch.name, 120);
    if (patch.origin !== undefined) cleanPatch.origin = clampStr(patch.origin, 120);
    if (patch.destination !== undefined) cleanPatch.destination = clampStr(patch.destination, 120);
    if (patch.startDate !== undefined) cleanPatch.startDate = patch.startDate;
    if (patch.endDate !== undefined) cleanPatch.endDate = patch.endDate;
    if (patch.baseCurrency !== undefined) cleanPatch.baseCurrency = clampCurrency(patch.baseCurrency);
    if (patch.status !== undefined) cleanPatch.status = patch.status;
    await updateDoc(doc(db, 'trips', tripId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveMemberInFirestore(tripId: string, member: TripMember, isNew: boolean): Promise<void> {
  const path = `trips/${tripId}/members/${member.id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, `trips/${tripId}/members`, member.id), {
        tripId,
        name: clampStr(member.name, 80),
        role: member.role,
        gender: member.gender,
        joinedAt: member.joinedAt,
        leftAt: member.leftAt || '',
        isActive: member.isActive,
        linkedUid: member.linkedUid || '',
        luxuryTier: member.luxuryTier,
        foodPreference: member.foodPreference,
        extraCost: Math.max(0, Number(member.extraCost || 0)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, `trips/${tripId}/members`, member.id), {
        name: clampStr(member.name, 80),
        role: member.role,
        gender: member.gender,
        joinedAt: member.joinedAt,
        leftAt: member.leftAt || '',
        isActive: member.isActive,
        linkedUid: member.linkedUid || '',
        luxuryTier: member.luxuryTier,
        foodPreference: member.foodPreference,
        extraCost: Math.max(0, Number(member.extraCost || 0)),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteMemberInFirestore(tripId: string, memberId: string): Promise<void> {
  const path = `trips/${tripId}/members/${memberId}`;
  try {
    await deleteDoc(doc(db, `trips/${tripId}/members`, memberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncTripInviteDestinationInFirestore(
  joinCode: string,
  destination: string
): Promise<void> {
  if (!joinCode) return;
  try {
    await updateDoc(doc(db, 'tripInvites', joinCode), {
      destination: clampStr(destination, 120),
    });
  } catch {
    // Non-owner collaborators cannot edit tripInvites; ignore gracefully
  }
}

export async function syncStopsInFirestore(
  tripId: string,
  nextStops: TripStop[],
  previousStops: TripStop[],
  tripPatch?: { startDate?: string; endDate?: string; destination?: string }
): Promise<void> {
  const path = `trips/${tripId}/stops`;
  try {
    const batch = writeBatch(db);
    const nextIds = new Set(nextStops.map((s) => s.id));
    const prevIds = new Set(previousStops.map((s) => s.id));

    for (const prev of previousStops) {
      if (!nextIds.has(prev.id)) {
        batch.delete(doc(db, path, prev.id));
      }
    }

    for (const stop of nextStops) {
      const ref = doc(db, path, stop.id);
      if (prevIds.has(stop.id)) {
        batch.update(ref, {
          order: stop.order,
          name: clampStr(stop.name, 120),
          location: clampStr(stop.location, 160),
          stopType: stop.stopType,
          travelMode: stop.travelMode,
          arrivalTime: stop.arrivalTime,
          departureTime: stop.departureTime,
          stayDurationMinutes: Math.max(0, Math.round(stop.stayDurationMinutes)),
          notes: clampStr(stop.notes, 500),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          tripId,
          order: stop.order,
          name: clampStr(stop.name, 120),
          location: clampStr(stop.location, 160),
          stopType: stop.stopType,
          travelMode: stop.travelMode,
          arrivalTime: stop.arrivalTime,
          departureTime: stop.departureTime,
          stayDurationMinutes: Math.max(0, Math.round(stop.stayDurationMinutes)),
          notes: clampStr(stop.notes, 500),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (
      tripPatch &&
      (tripPatch.startDate !== undefined ||
        tripPatch.endDate !== undefined ||
        tripPatch.destination !== undefined)
    ) {
      const patchPayload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (tripPatch.startDate !== undefined) patchPayload.startDate = tripPatch.startDate;
      if (tripPatch.endDate !== undefined) patchPayload.endDate = tripPatch.endDate;
      if (tripPatch.destination !== undefined) {
        patchPayload.destination = clampStr(tripPatch.destination, 120);
      }
      batch.update(doc(db, 'trips', tripId), patchPayload);
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveExpenseInFirestore(
  tripId: string,
  expense: TripExpense,
  isNew: boolean
): Promise<void> {
  const path = `trips/${tripId}/expenses/${expense.id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, `trips/${tripId}/expenses`, expense.id), {
        tripId,
        title: clampStr(expense.title, 140),
        amount: expense.amount,
        currency: clampCurrency(expense.currency),
        amountInBase: expense.amountInBase,
        category: expense.category,
        date: expense.date,
        paidByMemberId: expense.paidByMemberId,
        splitType: expense.splitType,
        isUpfront: expense.isUpfront,
        includedMemberIds: expense.includedMemberIds.slice(0, 50),
        splits: expense.splits.slice(0, 50),
        notes: clampStr(expense.notes, 500),
        createdByUid: expense.createdByUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, `trips/${tripId}/expenses`, expense.id), {
        title: clampStr(expense.title, 140),
        amount: expense.amount,
        currency: clampCurrency(expense.currency),
        amountInBase: expense.amountInBase,
        category: expense.category,
        date: expense.date,
        paidByMemberId: expense.paidByMemberId,
        splitType: expense.splitType,
        isUpfront: expense.isUpfront,
        includedMemberIds: expense.includedMemberIds.slice(0, 50),
        splits: expense.splits.slice(0, 50),
        notes: clampStr(expense.notes, 500),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteExpenseInFirestore(tripId: string, expenseId: string): Promise<void> {
  const path = `trips/${tripId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, `trips/${tripId}/expenses`, expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchOneTimeTripCount(uid: string): Promise<number> {
  const path = 'trips';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('memberUids', 'array-contains', uid), limit(5))
    );
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteTripInFirestore(trip: Trip): Promise<void> {
  const tripPath = `trips/${trip.id}`;
  try {
    // Delete subcollections BEFORE deleting the parent trip doc so firestore.rules
    // isTripOwner(tripId) checks continue to resolve while removing child documents.
    const subcollections = ['members', 'stops', 'expenses'] as const;
    const refsToDelete = [];

    for (const sub of subcollections) {
      const snap = await getDocs(collection(db, `trips/${trip.id}/${sub}`));
      for (const d of snap.docs) {
        refsToDelete.push(d.ref);
      }
    }

    const CHUNK_SIZE = 400;
    for (let i = 0; i < refsToDelete.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const ref of refsToDelete.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    const finalBatch = writeBatch(db);
    if (trip.joinCode) {
      const inviteRef = doc(db, 'tripInvites', trip.joinCode);
      const inviteSnap = await getDoc(inviteRef);
      if (inviteSnap.exists()) {
        finalBatch.delete(inviteRef);
      }
    }
    finalBatch.delete(doc(db, 'trips', trip.id));
    await finalBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, tripPath);
  }
}
