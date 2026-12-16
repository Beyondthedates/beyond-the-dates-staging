# V89 mandatory final system-wide acceptance audit

Status: required, not executed or accepted. Run after all V84–V89 corrections, before payment integration or production launch. Staging only. No bank credentials, real charges, production changes or destructive tests on existing memorials. Use isolated fictional fixtures and roll back or clean up test-only records.

## Role matrix
- Anonymous visitor: published-only content, private media denial, NFC/QR route, candles, memory submission/moderation, share, navigation.
- Customer: simulated checkout, activation code, verification, account recovery, claim, duplicate claim rejection, onboarding.
- Memorial owner: every tab, explicit save/cancel, publish/unpublish, refresh persistence, photos/videos/voice, timeline/tree/resting place, related memorials, moderation, privacy, storage accounting, export.
- Contributor and legacy guardian: scoped permissions, invitation/revocation, ownership succession, cross-memorial denial.
- Employee: scoped finance/support/preservation and any authorized fulfillment functions, denial of other scopes and owner-only functions, immediate revocation, sign-out.
- Business owner: complete order-to-delivery rehearsal, matching NFC/QR, quarantine, QA, inventory, packing, notifications, warranty/replacement, finance, renewals, audit and recovery.
- Unauthorized user: direct API/RPC/storage attempts, guessed identifiers, cross-account reads/writes, private media, role escalation, tampered price and charge denial.

## Cross-cutting checks
- Every page and tab: spelling, punctuation, labels, icons, alignment, text wrap, contrast, keyboard focus, touch targets, empty/loading/error states, broken links and images.
- Browser: iPhone/iPad/desktop sizes, Safari where available, reload, back/forward, deep links, session expiry, sign-out, concurrent requests, slow/offline recovery, double taps, retry/idempotency, scroll position, saved vs unsaved input.
- Data integrity: before/after baseline counts, no orphaned records, storage byte accounting, no real customer records in training, test fixture cleanup, no secret exposure.
- Security: targeted RLS/RPC/storage authorization, advisor review, auth verification, leaked-password protection, backup retention, separate media backup and isolated restore drill.
- Notifications: in-app and simulated purchase events, moderation and candle notifications, opt-out, duplicate prevention; physical push and NFC require owner verification if not independently accessible.
- Performance: browser console/network errors, page loads, media playback, relevant database query performance, dependency failures.
- Payment gate: provider null, live and sandbox disabled, zero actual charges, no real outbound commerce messages. Production untouched.

## Evidence and release criteria
For each case record role, page/function, test steps, expected/actual, environment, result (PASS/FAIL/BLOCKED/NOT RUN), evidence, correction commit and retest. Re-run affected suites after each fix and full regression after the last change. No critical/high unresolved defects or unverified essential paths may be called launch-ready. Consolidate remaining physical/owner-only tests into one walkthrough. Record limitations honestly; no claim of zero future defects. Final payment integration and explicit launch approval remain separate gates.
