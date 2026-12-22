# DoseAnchor Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Tenant / PII Isolation**: Every document lives under `/users/{userId}` and stores `ownerId == request.auth.uid`. No signed-in user may ever read, list, create, update, or delete another user's profile, conditions, medications, dose logs, voice devices, or reminder events.
2. **Verified Email Requirement**: All create, update, and delete mutations require `request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` can never be mutated after creation; `createdAt == request.time` on create and `updatedAt == request.time` on update.
4. **Strict Keys & Bounds**: Shadow fields (`isAdmin`, `role`, extra keys) are rejected by `hasOnly(...)` on every entity create and `affectedKeys().hasOnly(...)` on every update action. All strings and arrays have bounded sizes.
5. **Path ID Hardening**: Single-document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters.
6. **Zero Unprotected Endpoints**: Default deny catch-all rejects all undefined collections. `allow list` verifies `resource.data.ownerId == request.auth.uid`.
7. **Immutable Audit Logs**: `reminderEvents` are append-only (or owner-deletable strictly for GDPR/DPDP account erasure), never updated in place.

## 2. The "Dirty Dozen" Malicious Payloads (Expected: PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B executes `get(/users/userA/medications/med1)` -> DENIED (`request.auth.uid != userId`).
2. **Cross-Tenant List**: User B queries `collection('users/userA/doseLogs')` -> DENIED (`ownerId != request.auth.uid`).
3. **Identity Spoofing on Create**: User A writes `/users/userA/conditions/c1` with `ownerId: "userB"` -> DENIED.
4. **Shadow Field Injection**: User A creates condition with extra field `isAdmin: true` -> DENIED (`hasOnly`).
5. **Unverified Email Write**: User A with `email_verified: false` creates `/users/userA` -> DENIED.
6. **ID Poisoning**: User A writes `/users/userA/conditions/<150-char-invalid$id>` -> DENIED (`isValidId`).
7. **Oversized Note Injection**: User A updates doseLog with 5,000-char `note` -> DENIED (`size() <= 500`).
8. **Client-Forged Timestamp**: User A creates medication with `createdAt: "2020-01-01"` -> DENIED (`request.time`).
9. **Immutable Key Tampering**: User A updates doseLog changing `idempotencyKey` or `localDate` -> DENIED (`affectedKeys().hasOnly`).
10. **Invalid Status Transition Enum**: User A updates doseLog `status: "verified_by_doctor"` -> DENIED (enum check).
11. **Unbounded Schedules Array**: User A creates medication with 12 schedules -> DENIED (`schedules.size() <= 6`).
12. **Audit Log Mutation**: User A calls `update` on `/users/userA/reminderEvents/e1` -> DENIED (`allow update: if false`).
