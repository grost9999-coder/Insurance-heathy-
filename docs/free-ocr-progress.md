# Free recognition and manual gap workflow

## Shipped source changes

- Local-only crop/90-degree rotation for each queued image. Original photo-library bytes are not changed. Crop rejects invalid/out-of-bounds/tiny regions, respects customer changes, and discards stale drafts when a working image changes.
- Native Apple Vision compares original and perspective-corrected document candidates, estimates residual text slope for table row grouping, and keeps tall vertical labels from absorbing unrelated rows. Failures retain the usable original candidate. This native change requires a successful iOS build and device testing; no Linux test proves Apple Vision recognition accuracy.
- The report's coverage names open a per-category review dialog. Users enter actual benefits across their policies, explicitly confirm completeness, or explicitly enter zero for absent coverage. Unknown values stay unknown.
- A single confirmed medical/day/cancer need can produce a gap without requiring unrelated needs to be confirmed. Saving refreshes both report tabs. Failed storage restores the original data.
- Clearing a rider premium now saves null rather than zero.

## Actual-photo evaluation (not an accuracy guarantee)

On 2026-12-27, a de-identified benefit-table crop was processed locally using RapidOCR 3.10.1 + ONNX Runtime 1.32.0, PP-OCRv6 small detection/recognition, CPU with two inference threads. The first measured inference took 3.28 seconds (not an iPhone or end-to-end App benchmark). It read some amount/plan fields but misread handwritten amounts, including a high-confidence premium token. Perspective compensation alone did not fix these errors. No percentage accuracy is claimed.

A follow-up model test was stopped by automatic safety review because a dependency attempted a Microsoft telemetry connection with an uninspectable payload. No further invocation of that dependency was performed. It has not been integrated into the released App or Site. No customer image/result/model/token is committed here. Apple Vision/local browser processing remains the delivered path; no funded cloud request is required by these changes.

## Release limits

Product names and face amounts still cannot establish every version's claim benefits. No new unverified 國華 benefit formula was added. This workflow makes verified manual benefits usable immediately; it does not claim that this old handwritten photograph can be imported accurately without review. No TestFlight installation is claimed until build/upload/device verification completes.

## Verification record

55 targeted tests passed. Browser UI QA using a fictitious policy confirmed that an entered daily benefit of NT$1,800 and confirmed goal of NT$3,000 yield a NT$1,200 gap, show an insufficient status, and render a matching planning direction without filling unrelated categories. Queued-image crop/rotation/cancellation and original-file preservation also pass UI tests.

The initial full regression run found two database-fixture failures (the newly deployed vision migration needs the existing Supabase service_role, absent from local test mocks) and a missing generated PDF runtime after a clean checkout. Fixtures now model the real service role; the pinned PDF/OCR assets were generated before rerunning the affected tests.

## Corrupted OCR rejection

A subsequent user report showed severe mixed-symbol garbage. The parser now rejects long, severely fragmented Chinese OCR independently of the engine confidence score; scattered insurer names or insurance words cannot create policy identity, riders, amounts, or benefits from that rejected text. The import button is disabled and the save handler independently refuses such a draft. Valid pages in the same batch remain reviewable. Replacing the raw transcription with readable, verified text and reparsing removes the rejection; merely editing a name or number does not.

This is a conservative corruption heuristic, not a recognition-accuracy certificate, and it does not repair the underlying handwritten-photo OCR. Engine scores are explicitly labelled as not accuracy percentages. No rejected transcription is saved into a customer record.

## Short garbage and engine routing follow-up

A user-supplied short fragmented sample (82 non-whitespace characters, no policy anchors) passed the previous length-based corruption check and produced only missing-field warnings. A bounded short-fragment check now marks that sample unusable, suppresses extraction, and disables import even when the engine confidence is high. Short valid Chinese product names, bare codes, and meaningful English policy text are covered by regression tests. This is a failure-classification fix, not an OCR accuracy improvement.

The import screen now names the engine actually selected: Apple Vision in a supported native runtime, otherwise local Tesseract. The public client still has no cloud image-model invocation. The deployed policy-vision backend and an API key alone do not connect the image model to this UI; the previous cloud quota/credit blocker remains unresolved by these edits. No external image inference or paid API test was run for this follow-up.
