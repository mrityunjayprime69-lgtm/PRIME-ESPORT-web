# PRIME ESPORT Security Specification

## 1. Data Invariants
- Every document in `/admins/{uid}` is writable only by a verified Owner (`sbb521523@gmail.com` or existing `owner` role in `/admins`), and never via self-registration.
- Every `/users/{userId}` document isolates PII strictly to `request.auth.uid == userId` or verified staff. Users cannot self-assign privileged `role` values.
- Public CMS collections (`projects`, `services`, `technologyItems`, `companyTeam`, `newsPosts`) expose ONLY `status == 'published'` records to visitors.
- `/partners` exposes ONLY records where `status == 'published'` AND `verified == true`.
- `/registrations` and `/supportTickets` are strictly isolated to the owning user (`resource.data.userId == request.auth.uid`) or verified staff.
- `/contactMessages` accepts validated public creates (`status == 'new'`), while reads/updates/deletes are restricted to verified staff.
- `/auditLogs` is append-only (no client updates or deletes).
- All timestamps (`createdAt`, `updatedAt`) are verified against `request.time`.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. Self-elevation on `/users/{uid}` creation with `role: "owner"` -> **PERMISSION_DENIED**.
2. Shadow field injection on `/contactMessages` with `isAdmin: true` -> **PERMISSION_DENIED**.
3. Unverified email spoof trying to claim Owner access (`email_verified: false`) -> **PERMISSION_DENIED**.
4. Public read/list of `/projects` without `status == 'published'` -> **PERMISSION_DENIED**.
5. Public list of `/partners` including `verified: false` -> **PERMISSION_DENIED**.
6. Reading another user's `/users/{otherUid}` profile -> **PERMISSION_DENIED**.
7. Modifying another user's `/registrations/{regId}` status -> **PERMISSION_DENIED**.
8. Injecting oversized 2KB document ID on `/projects/{hugeId}` -> **PERMISSION_DENIED**.
9. Editing a closed `/supportTickets/{ticketId}` as non-staff user -> **PERMISSION_DENIED**.
10. Injecting fake `createdAt` timestamp on `/supportTickets` create -> **PERMISSION_DENIED**.
11. Mutating an existing `/auditLogs/{logId}` entry -> **PERMISSION_DENIED**.
12. Deleting a `/users/{uid}/notifications/{notifId}` or editing its `title` as a regular user -> **PERMISSION_DENIED**.
