# Cloud policy vision

2026-12-27: backend deployed to `policy-vision` on project `gdazgrcbkbsfqihkleve`.

The OpenAI secret is configured in Supabase. No API secret is included in this repository or public client. The live request to OpenAI returned HTTP 429 with `credit_balance_exhausted`. No OCR result was generated; real-photo accuracy, latency, and per-page cost remain **unverified**. Do not advertise this as a completed recognition fix. Existing App/Web local OCR has not been switched to this service.

## Request contract

POST `/functions/v1/policy-vision`, with a verified Supabase member bearer session. Owner QA can instead use an expiring, count-limited test grant; never bundle such a grant in the frontend. An anon/publishable project key alone cannot authorize inference.

JSON body contains `image` (JPEG/PNG/WebP base64 data URL, maximum 5.5 million characters), `consent: true`, `redacted: true`. Optional `documentContext: "application"` only when the user has confirmed the source is an application. The frontend must provide image cropping/redaction and consent before invoking this API; these booleans alone cannot detect personally identifying information.

The backend uses `store:false`, a fixed model, a 55-second timeout, 4,500 maximum output tokens, 3 attempts per verified member per UTC day, and a platform-wide cap of 30 attempts per UTC day. Failed upstream calls count as attempts; there is no automatic paid retry. Counters are atomic and only writable using the server service role. Test grants expire and are revocable. Counters contain no images or OCR text. Provider retention is governed by the API account's data controls; `store:false` is not a zero-retention guarantee.

Response carries structured rows, raw source evidence, nullable amounts/premiums, units, and uncertainties. Unfilled printed options are excluded by the draft adapter. Face amounts, plan numbers, and unit counts do not create claim benefit amounts. Applications are separate from active policies. Product/version-specific benefit formulas remain necessary for gap calculations.

## Validation

- Unit tests cover unit preservation, blank template options, unreadable values, malformed payloads, privacy switches, auth and paid retry boundaries.
- Remote access checks confirm anon/member cannot directly execute the service quota RPC or read private grants.
- Live QA used only a crop of the benefit table, excluding name, address, identifiers and receipt header. The crop and temporary token are excluded from source control.
- The temporary QA grant was revoked after the billing error. No repeated paid request will run until the account's billing issue is resolved.

## Remaining release work

After usable API credit is confirmed: repeat the approved redacted real-photo test, compare each row visually, add the reviewed cloud draft to the App's import flow with explicit consent and usable authentication, verify on iPhone, then publish. No TestFlight rebuild or new Site deployment was made for this backend-only change.


## 2027-01-01 staged queue update

The `policy-vision-jobs` and `policy-vision-worker` functions, private durable queue, Vault worker authentication, minute scheduler and hourly expiry cleanup have been deployed. Queue remains disabled; there are no submitted customer jobs. The gated web panel now supports per-page consent, stable request UUID after network errors, status recovery, explicit retry and draft review. It is not enabled for users and no new paid inference has run. See `docs/vision-jobs.md` for constraints and remaining accuracy/member/HTTP-load release gates.

## Funded real-photo QA, 2027-01-01

After the owner funded the existing API organization, one approved redacted-table request returned HTTP 200 (15.47 seconds end to end; provider 8.648 seconds). It produced five populated rows without the previous raw OCR garbage. This demonstrates service availability, not full accuracy. Product-name completion and handwritten premiums were incomplete; plan-code units were uncertain.

A second bounded real-photo request after the provenance/instruction update also returned HTTP 200 (41.05 seconds end to end; provider 34.734 seconds). It preserved a partial handwritten product name, uncertain premium characters and an unknown-unit plan code instead of completing them from product knowledge. A handwritten premium candidate remains unverified against the photo. Neither request establishes a success rate, a 60-second SLA, multi-user capacity or claim benefit correctness. The test grants were each revoked. No test image, customer identifier or extracted financial row has been committed.

Cloud drafts now preserve premium-cell raw text, reject a premium/raw mismatch, flag partial names and unknown units, and require explicit original-image review before import. These checks detect inconsistencies; matching raw and numeric outputs can still both misread the same pixel. No automatic correctness claim is made.

## Verified Google membership and administrator trial, 2027-01-01

Google sign-in completed on the hosted site and the owner has a verified member account. Supabase Site URL and exact web/native redirect allowlists are configured. No client secret is in source. Native iOS callback code is committed but has not yet been compiled or verified on a physical device.

The cloud panel is enabled for an administrator trial. The jobs endpoint now enforces `is_platform_staff` using the caller's verified JWT and fails closed on errors; changing a client flag cannot grant trial access. Existing per-page consent, temporary retention, queue/concurrency bounds and daily usage caps remain in force. This is not a public paid launch. General users retain local OCR and manual editing.

The end-to-end real-member image upload, worker completion, reviewed import, native callback and HTTP concurrency gates still need verification. Funded provider tests above do not establish 100% accuracy. No new real-photo request is claimed in this release.

## PDF intake and image sizing fix, 2027-01-01

The policy picker previously advertised PDF but accepted only image MIME types. PDF is now accepted, rendered locally into ordered JPEG pages (up to the remaining 12-page intake capacity), and then enters the same crop/OCR/review flow. Password-protected, corrupted, oversized and over-page-limit documents return actionable errors. CMaps and standard fonts are bundled with PDF.js. Browser QA imported a synthetic two-page PDF and displayed both pages. This is not verification of the owner's failed document or an iPhone device test.

Cloud uploads now decode and re-encode an image into bounded dimensions and a payload below the server size limit before submitting. Non-decodable formats fail explicitly. The main OCR button is labelled local recognition; cloud processing remains a separate consented administrator trial. No new recognition-accuracy or successful real-customer cloud-job claim is made.

## iPhone recognition entry clarification, 2027-01-02

The owner confirmed testing the iPhone local-recognition button. That path uses Apple Vision (or local Tesseract fallback), not cloud vision. The cloud panel now provides an in-context membership/login button, automatically synchronizes selected images/PDF pages, and blocks unsigned submission before encoding/upload. It never switches a local request to paid cloud processing automatically. User consent remains bound to the specific page and document type. These are navigation/validation fixes, not evidence of improved handwritten OCR accuracy.
