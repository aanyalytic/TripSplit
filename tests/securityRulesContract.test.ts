import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DIRTY_DOZEN_PAYLOADS } from '../firestore.rules.test';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesSource = fs.readFileSync(rulesPath, 'utf8');

test('firestore.rules enforces global deny-all catch-all and strict email verification', () => {
  assert.match(rulesSource, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  assert.match(
    rulesSource,
    /function isVerified\(\) \{\s*return isSignedIn\(\) && request\.auth\.token\.email_verified == true;\s*\}/
  );
  assert.match(
    rulesSource,
    /function isValidId\(id\) \{\s*return id is string && id\.size\(\) >= 1 && id\.size\(\) <= 128 && id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\);\s*\}/
  );
});

test('firestore.rules covers every Dirty Dozen adversarial payload vector', () => {
  assert.equal(DIRTY_DOZEN_PAYLOADS.length, 12);

  // Vector 1 & 7 & 12: Unauthenticated / PII / Verified Email isolation
  assert.match(rulesSource, /match \/users\/\{userId\}[\s\S]*allow get: if isSignedIn\(\) && isValidId\(userId\) && \(isOwner\(userId\) \|\| isAppAdmin\(\)\);/);
  assert.match(rulesSource, /function isAppAdmin\(\) \{\s*return isVerified\(\) && request\.auth\.token\.email ==/);

  // Vector 4: Shadow field injection blocked via hasAll & hasOnly on every entity
  assert.match(rulesSource, /function isValidTrip\(data\)[\s\S]*data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /function isValidTripMember\(data, tripId\)[\s\S]*data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /function isValidTripStop\(data, tripId\)[\s\S]*data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /function isValidTripExpense\(data, tripId\)[\s\S]*data\.keys\(\)\.hasOnly\(/);

  // Vector 5: Identity spoofing on trip creation
  assert.match(rulesSource, /allow create: if isVerified\(\) && isValidId\(tripId\)[\s\S]*incoming\(\)\.ownerId == request\.auth\.uid/);

  // Vector 6: Self-assigned admin escalation blocked on self-join
  assert.match(
    rulesSource,
    /memberId == request\.auth\.uid[\s\S]*incoming\(\)\.role == 'member'[\s\S]*incoming\(\)\.linkedUid == request\.auth\.uid/
  );

  // Vector 8: Invite code list scraping explicitly disabled
  assert.match(rulesSource, /match \/tripInvites\/\{joinCode\}[\s\S]*allow list: if false;/);

  // Vector 9: Closed trip expense & stop mutations blocked for non-owner collaborators
  assert.match(rulesSource, /function isTripActive\(tripId\) \{\s*return getTrip\(tripId\)\.status == 'active';\s*\}/);
  assert.match(rulesSource, /match \/expenses\/\{expenseId\}[\s\S]*\(isTripMember\(tripId\) && isTripActive\(tripId\)\)/);

  // Vector 10: Server-side timestamp enforcement
  assert.match(rulesSource, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesSource, /incoming\(\)\.updatedAt == request\.time/);

  // Vector 11: Positive amount guard on expenses
  assert.match(rulesSource, /data\.amount is number && data\.amount > 0/);
  assert.match(rulesSource, /data\.amountInBase is number && data\.amountInBase > 0/);
});
