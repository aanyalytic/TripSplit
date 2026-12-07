# TripSplit Security Specification

## 1. Data Invariants
1. **User Isolation**: User profiles at `/users/{userId}` contain PII (`email`) and are strictly readable and writable only by the owner (`request.auth.uid == userId`) or verified bootstrapped admin.
2. **Trip Membership Gate**: Every `/trips/{tripId}` subcollection (`members`, `stops`, `expenses`) enforces the Master Gate against the parent trip document: only UIDs present in `get(/databases/$(database)/documents/trips/$(tripId)).data.memberUids` (or verified app admin) can read or write.
3. **Terminal Trip Lock**: Once a trip's `status` reaches `'closed'`, non-admin updates to trip metadata and subcollection mutations (adding/editing/deleting stops, expenses, or members) are denied; only the trip owner (`ownerId`) or verified app admin can reopen or adjust a closed trip.
4. **Role Escalation Prevention**: Self-joining a trip via `/tripInvites/{joinCode}` can only append `request.auth.uid` to `memberUids` on an `active` trip and create a `/members/{request.auth.uid}` document with `role == 'member'` and `linkedUid == request.auth.uid`. A user cannot self-assign `role == 'admin'` or overwrite `ownerId`.
5. **Strict Timestamps & Keys**: Every create and update enforces `hasAll` + `hasOnly` (or `affectedKeys().hasOnly(...)`), `request.time` for `createdAt`/`updatedAt`, bounded strings/arrays (`<= 50` members/splits), and `isValidId` regex guards (`^[a-zA-Z0-9_\-]+$`) on path IDs.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Trip Read**: `get /trips/rajasthan_demo` with `auth == null` -> `PERMISSION_DENIED`.
2. **Email Unverified Write**: `create /trips/t1` with `auth.token.email_verified == false` -> `PERMISSION_DENIED`.
3. **ID Poisoning**: `create /trips/../../etc/passwd` or 500-char ID -> `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection**: `create /trips/t1` with extra `isPremium: true` key -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Trip Creation**: `create /trips/t1` with `ownerId: "victim_uid"` != `request.auth.uid` -> `PERMISSION_DENIED`.
6. **Self-Assigned Admin Role on Join**: Self-joining `/trips/t1/members/attacker` with `role: "admin"` -> `PERMISSION_DENIED`.
7. **PII Blanket Read**: User B reading `/users/userA` -> `PERMISSION_DENIED`.
8. **Invite Scraping (`list`)**: `list /tripInvites` by signed-in user -> `PERMISSION_DENIED`.
9. **Closed Trip Expense Injection**: Member creating an expense under `/trips/t1/expenses/e1` when `t1.status == "closed"` -> `PERMISSION_DENIED`.
10. **Client-Spoofed Timestamp**: `create /trips/t1` with `createdAt: Timestamp(2020-01-01)` != `request.time` -> `PERMISSION_DENIED`.
11. **Unbounded Array / Value Poisoning**: `create /trips/t1/expenses/e1` with `amount: -500` or `title` > 140 chars or `splits.size() > 50` -> `PERMISSION_DENIED`.
12. **Email Spoofing Admin Bypass**: Request with `auth.token.email == "aanyadubey6506@gmail.com"` and `email_verified == false` attempting to read `/users/other` -> `PERMISSION_DENIED`.
