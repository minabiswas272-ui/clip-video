# Security Specification — ClipVault Firestore Rules

## 1. Data Invariants
1. User profile documents at `/users/{userId}` contain PII (`email`, `displayName`) and are readable/writable exclusively by the verified authenticated owner (`request.auth.uid == userId` and `request.auth.token.email_verified == true`). Listing `/users` is denied.
2. Saved videos at `/users/{userId}/savedVideos/{videoId}` require the parent `/users/{userId}` document to exist, require `videoId` to match a strict 11-character YouTube Video ID (`^[A-Za-z0-9_-]{11}$`), and require `ownerId == request.auth.uid`.
3. `createdAt`, `uid`, `ownerId`, and `videoId` are immutable once created. `createdAt` and `updatedAt` must equal `request.time`.
4. All URLs (`canonicalUrl`, `thumbnailUrl`) must match strict `https://www.youtube.com/watch?v=...` and `https://img.youtube.com/vi/...` patterns to block XSS or arbitrary external URL injection.
5. `allow list` on `/users/{userId}/savedVideos` explicitly enforces `resource.data.ownerId == request.auth.uid` on the server.
6. Scheduled downloads at `/users/{userId}/scheduledDownloads/{jobId}` require the parent `/users/{userId}` document to exist, `jobId` matching `^[a-zA-Z0-9_-]{8,64}$`, `ownerId == request.auth.uid`, valid `http(s)` or ClipVault `/api/...` URLs, bounded size limits, initial status `'scheduled'`, and terminal state locking once `status` is `'completed'` or `'canceled'`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write**: Any read/write with `request.auth == null`.
2. **Unverified email write**: Authenticated user with `email_verified: false` writing to `/users/{uid}`, `savedVideos`, or `scheduledDownloads`.
3. **Cross-user profile or queue read**: User A reading `/users/userB` or `/users/userB/scheduledDownloads/{jobId}`.
4. **Users collection scrape**: Any user running `list` on `/users`.
5. **Identity spoofing on create**: User A creating `/users/userA/savedVideos/{id}` or `/users/userA/scheduledDownloads/{jobId}` with `ownerId: "userB"`.
6. **Shadow / ghost field injection**: Creating a `savedVideos` or `scheduledDownloads` doc with an extra field `isAdmin: true` or `role: "admin"`.
7. **Orphaned subcollection write**: Creating `/users/userA/savedVideos/{id}` or `/users/userA/scheduledDownloads/{jobId}` when `/users/userA` does not exist.
8. **ID poisoning**: Writing to `/users/userA/savedVideos/invalid_long_id_over_11_chars` or `/users/userA/scheduledDownloads/bad!id`.
9. **XSS URL injection**: Creating `savedVideos` or `scheduledDownloads` with `sourceUrl: "javascript:alert(1)"` or `downloadUrl: "data:text/html,..."`.
10. **Client-forged timestamp**: Creating or updating with `createdAt` / `updatedAt` set to a client value instead of `request.time`.
11. **Terminal state mutation / immutable field mutation**: Updating a `scheduledDownloads` doc whose status is `'completed'`, or mutating `ownerId`, `id`, or `createdAt`.
12. **Oversized string / Denial of Wallet**: Creating `scheduledDownloads` with `title` > 240 chars, `estimatedSizeBytes` > 100GB, or invalid status/priority enum values.
