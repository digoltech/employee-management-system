# Private selfie attendance and mobile QR check-in

## Deployment

- Serve the frontend and API over HTTPS. Configure `VITE_BACKEND_URL` with the API's `/api/v1` URL and allow the frontend origin in the API's existing CORS configuration.
- Configure `ATTENDANCE_STORAGE_DIR` as a persistent absolute directory outside the repository and all static web roots. Give only the API service account access; do not expose it through nginx. Apply the request-size and proxy settings in `deploy/nginx-attendance.conf`.
- Deploy the frontend and backend together. Frontend hosting must return the SPA for `/mobile-check-in`, including direct visits from a QR scanner.
- Startup audits attendance duplicates and creates the unique employee/date attendance index and QR credential indexes. Check startup logs; selfie check-in stays unavailable if initialization fails. Existing attendance is never repaired or deleted automatically.
- Keep MongoDB and private photo storage available across service restarts. Existing scheduled photo cleanup retains photos for 90 days; identity snapshots, attendance time and GPS metadata remain afterward.

## QR contract

Authenticated employees request `POST /attendance/mobile-handoff` with their normal Bearer token. A successful issuance returns `{ token, expiresAt, serverTime }`. If attendance is already saved, it returns `{ checkedIn: true, checkInTime }` instead.

The PC renders `${frontendOrigin}/mobile-check-in#${token}`. The phone removes the fragment immediately after reading it and retains the credential in page memory only. Reloading requires scanning again. Never log authorization headers, issued tokens, QR payloads, or request/response bodies for these endpoints in proxies, APM tools, analytics, or error reporting.

Only the following endpoints accept `Authorization: CheckIn <token>`:

| Method | Path under `/attendance/mobile-handoff` | Purpose |
| --- | --- | --- |
| GET | `/status` | Minimal completion status, intended employee display identity, server time and expiry |
| POST | `/checkin-session` | Create a capture session bound to this credential |
| POST | `/checkin` | Submit the same validated multipart selfie/GPS fields as authenticated check-in |

Credentials contain 256 random bits; only SHA-256 hashes are stored. They expire after five minutes or at the next IST midnight, whichever comes first. Regeneration replaces the previous credential for the employee/date and invalidates its pending capture sessions. A short submission lease prevents regeneration while a check-in is saving; an abandoned lease recovers after two minutes.

Attendance creation is the authoritative single-use event. A credential can confirm its own saved status until expiry, but cannot create a second attendance or access account APIs. Repeating the successful submission returns minimal confirmation. The existing unique employee/date index protects concurrent submissions, including authenticated check-in on another device.

## Evidence and limitations

The shared check-in handler requires a valid camera JPEG and GPS evidence no older than 60 seconds. The server determines accepted attendance time. The image keeps the entire oriented selfie and appends a separate footer with a database identity snapshot, accepted time, captured-at time, GPS and accuracy. Employee/admin proof permissions apply equally to the image and metadata. Old evidence continues to work without identity snapshots.

Mobile browsers still require camera and location permission. Automatic startup has a manual retry button. No gallery upload, facial matching, liveness detection, or new geofence policy is added. Anyone holding an unexpired QR may use it; employees must keep their QR private. Browser GPS and camera capture alone cannot establish physical identity or prevent device spoofing.

## Verification

Run the relevant backend integration suite with isolated MongoDB and temporary photo storage:

```powershell
cd backend
bun test --max-concurrency=1 test/attendanceEvidence.test.js test/attendanceThreshold.test.js test/attendanceReportSource.test.js test/attendanceManualFullDay.test.js
```

Run `bun test test/selfieCapture.test.js` and `bun run build` from `frontend`. The development-only `/test/browser/selfie.html` fixture mocks all attendance requests and contains no real employee data. Its `?mobile#` variant accepts a synthetic credential consisting of 43 `a` characters; `?expired` exercises expired image metadata.

Before production rollout, verify on a physical iPhone/Safari and Android/Chrome: scan from a signed-in PC, permission denial and recovery, background/resume, capture/retake/submit, GPS timeout, QR expiry/regeneration, lost upload response, and PC completion polling. Check desktop/mobile proof zoom, keyboard focus, long identity text, and expired/missing photos. Avoid recording real credentials during QA.
