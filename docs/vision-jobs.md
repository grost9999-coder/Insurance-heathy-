# Durable recognition jobs — staged implementation, 2027-01-01

## What changed

A verified member submits one redacted page per job, with explicit cloud-processing AND temporary-retention consent. An idempotency UUID prevents duplicate submissions of the same request, and a fingerprint rejects reuse of a UUID for different input. The API derives ownership from Auth.getUser, never from a body field. Read, retry, cancel and forget operations are owner-scoped. All SQL RPCs and private tables deny anon/authenticated roles; only the authenticated Edge boundary has service access.

The durable Postgres queue accepts at most 3 retained input pages per member and 30 platform-wide, including failed pages. Admission is atomic. Workers claim at most 2 pages globally; a lease and fencing token prevent stale completion from overwriting a newer state. Each page can be attempted at most twice, with an explicit member retry. Billing failures cannot be retried through this API. A lost worker or ambiguous network timeout requires review: the provider may already have charged for the attempt. Exactly-once external billing is NOT claimed.

Success deletes the input immediately. Other input and result data expire after 24 hours, become unreadable immediately at expiry, and are physically deleted by an hourly cron (up to one additional hour). Supabase backups and provider retention are governed separately; this is not a zero-retention guarantee. The queue temporarily stores base64 in a private Postgres table, intentionally bounded for staging. Before raising the 30-page bound, move inputs to private object storage with verified lifecycle cleanup and direct signed uploads. No real customer images or PII belong in Git or test fixtures.

A dedicated random scheduler token is stored in Vault; its hash is server-only. No service-role API key is placed in cron SQL or the browser. pg_net is only the wake-up mechanism; the durable job table is authoritative. Cron calls one worker per minute, each processes one page. This is a conservative starting cadence, NOT a 100-user or 60-second SLA. Increasing it requires measured provider rate limits and paid quota decisions.

## Administrator trial and remaining release gates

- Google membership has been verified on the hosted site. Exact web/native redirect allowlists are configured.
- The cloud panel is enabled for a restricted administrator trial. The jobs Edge boundary checks the caller's server-side staff membership for every action and fails closed. This does not widen ordinary member access.
- Queue operations retain the bounds and consent described above. Real-member image upload, worker completion and reviewed import still require end-to-end verification before public release.
- Two funded redacted-photo provider tests succeeded (see cloud-vision-status.md). Handwriting remains uncertain; no success-rate or latency SLA is established.
- The synchronous QA route is not used by this panel. Retire it before public paid release.
- Run 10/50/100 real concurrent HTTP clients with queue age, latency, errors and cost metrics before increasing capacity. Synthetic SQL tests do not establish HTTP/provider capacity.
- Native iOS callback source is ready for Codemagic, but no new IPA or physical-device verification is claimed.

## API

POST `/functions/v1/policy-vision-jobs` with verified member bearer token.

`submit`: `{action,requestKey,image,documentContext,consent:true,redacted:true,retentionConsent:true}`. requestKey is a UUID retained by the client for upload retries; context is application/policy/endorsement/unknown. `get`: `{action:'get',id}`. `list`: `{action:'list'}`. `cancel`, `retry`, `forget`: `{action,id}`. Jobs return no input image or ownership fields. Never automatically attach a completed result to whichever customer happens to be open; require deliberate customer assignment and field review.

Errors distinguish queue full, disabled, idempotency conflict, API billing, rate limit, timeout, invalid output and lost worker. UI must display the server state instead of a fabricated percentage. Cancelling is allowed only before running; forgetting a running job discards local persistence of its eventual result but cannot recall an upstream request or charge.

## Validation

`node --test tests/vision-jobs.test.cjs`: executable SQL tests cover admission bounds, repeat submission, conflict, ownership, service-only access, two-worker cap, stale token rejection, lost lease review, explicit retry ceiling, successful input deletion and expired result hiding. 100 synthetic SQL submissions produce 30 accepted and 70 explicit queue-full responses; this is not an HTTP load test or real OCR test.
