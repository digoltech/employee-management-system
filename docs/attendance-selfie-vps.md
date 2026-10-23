# Selfie check-in: VPS deployment and operations

Employees check in on a phone using the front camera and fresh browser GPS. Desktop attendance displays a locally generated QR code for the normal attendance URL. Signing in on the phone is required; QR codes contain no credentials. Browser device detection, location, timestamps and camera input are advisory and cannot prove identity or prevent virtual-camera/GPS spoofing. This feature does not perform face matching or biometric liveness detection.

## Deploy

Keep the Vercel frontend if desired; move the existing API from Render to your Linux VPS. Use Bun 1.3.6, MongoDB, a TLS reverse proxy, and a dedicated `ems` service account. Do not run both the Render API and VPS API as independent writers during cutover.

1. Install production dependencies in `backend` with `bun install --frozen-lockfile --production`. Sharp must be installed for the target Linux architecture; do not copy Windows `node_modules`. Install a sans-serif system font (e.g. `fonts-dejavu-core` on Debian/Ubuntu) for the photo footer.
2. Create `/var/lib/employee-management/attendance` owned by `ems:ems`, mode `0700`. Keep it outside the checkout, any public web root, and ephemeral deployment directories. Never alias it through Nginx. Files use mode `0600`.
3. Copy the application's existing backend environment variables into `/etc/employee-management.env` (mode `0600`) and set `ATTENDANCE_STORAGE_DIR=/var/lib/employee-management/attendance`, `PORT=8000`, and `CORS_ORIGIN` to the exact HTTPS frontend origin. Keep the existing MongoDB and JWT secrets so employee records and authentication remain valid. See `backend/src/middleware/security.js` for CORS parsing.
4. Install the example systemd unit and Nginx location below, substituting your checkout, Bun binary and API domain. Supply your normal TLS certificate configuration. Configure proxy trust for exactly one reverse proxy, matching the existing Express setting.
5. Start the API. Startup audits duplicates before creating the unique `{employee, date}` attendance index. If duplicate pairs exist, it logs up to 20 pairs and disables selfie check-in; it never deletes/merges records. Review those records explicitly, resolve them, and restart. Do not bypass the audit. Existing read, checkout and recess routes remain usable.
6. Verify storage permissions and native image stamping, then set Vercel `VITE_BACKEND_URL` to `https://YOUR_API_DOMAIN/api/v1` and rebuild/redeploy the frontend. Ensure the old API is stopped. Check in with a test employee before announcing the feature.

`deploy/employee-management.service` assumes Bun is installed at `/usr/local/bin/bun` and the checkout at `/opt/employee-management-system`. Adjust both to the VPS installation. Existing JWT and email settings remain required.

Camera and GPS need HTTPS (localhost is usable for development). Any reverse proxy/CDN `Permissions-Policy` must allow `camera=(self)` and `geolocation=(self)` on the frontend. No iframe embedding is needed. A webcam-less phone, denied permissions or unavailable GPS prevents check-in; there is no automatic desktop/gallery bypass.

## API contract

- `POST /api/v1/attendance/checkin-session`: employee bearer token; returns `sessionId`, `serverTime`, `expiresAt`. Session lifetime: five minutes. Per-employee limit: ten capture requests per minute, shared with check-in.
- `POST /api/v1/attendance/checkin`: employee bearer token; multipart fields `selfie` (one JPEG ≤5 MB), `sessionId`, `latitude`, `longitude`, `accuracy` (meters), `capturedAt`, `locationObservedAt` (ISO UTC strings). No JSON fallback. Image dimensions must be at least 240×240, and decoded pixels ≤16 million. Captures and locations must be within 60 seconds, within the session, with at most five seconds of future clock tolerance. The frontend corrects device timestamps using session server time.
- Success preserves the existing `{message, attendance, lateCheckIn, lateByMinutes}` response. Identical-session retries return the existing attendance. Other duplicate-day attempts return 409. Saved records contain no public photo URL.
- `GET /api/v1/attendance/:attendanceId/evidence`: owner/admin bearer token; returns status `available`, `expired` or `legacy`, check-in time, location/accuracy, capture time and expiry.
- `GET /api/v1/attendance/:attendanceId/evidence/image`: owner/admin bearer token; private JPEG, `Cache-Control: private, no-store`; 410 after expiry. Fetch authenticated blobs rather than putting bearer tokens in URLs.

Only check-in requires a selfie. GPS is recorded without a geofence or hard accuracy threshold; a warning appears above 100 m accuracy. Server time determines attendance, lateness, the IST stamp and the 90-day expiry. Client timestamps describe evidence freshness, not the official punch time.

## Retention and failure recovery

Photos expire exactly 90×24 hours after acceptance. The API denies access at the expiry instant even if physical cleanup has not run. Hourly cleanup and startup catch-up unlink expired photos and remove only their storage key; attendance time, coordinates, accuracy, capture time, session reference and all other attendance data remain.

Unlink failures are logged and retried hourly. An already missing file is treated as deleted. Uploads are memory-buffered with a 5 MB bound; crash-abandoned final images older than 24 hours are removed when no attendance references them. There are no temporary upload files. Photo access never exposes the storage directory. Employee deletion removes files before purging attendance and capture sessions; a failed deletion leaves the employee marked `deleting` for retry.

Attendance is committed only after image persistence. File failures return a retryable error and release the capture session. A process crash while a session is processing requires reopening the camera after checking attendance status. The unique employee/date database index prevents concurrent check-ins. A lost response can be retried with the same session; attendance remains the source of truth.

Late-arrival and payroll follow-ups have a persisted `pending` marker and retry every five minutes and on startup. Failures after attendance commit are logged without rejecting the accepted check-in. Watch `[check-in follow-up]` and `[attendance photos]` logs; investigate a growing pending queue or recurring unlink errors.

## Capacity, backups and monitoring

Budget `employee count × average stamped image bytes × 90`, plus filesystem headroom. For example, 100 employees at 200 KB per image use approximately 1.8 GB for 90 daily check-ins. Actual JPEG size varies. Check `df -h /var/lib/employee-management` and `du -sh /var/lib/employee-management/attendance`; alert at 80% filesystem usage. Disk-full errors must be fixed before employees can check in.

Back up MongoDB attendance metadata normally. Exclude `/var/lib/employee-management/attendance` from long-lived file backups, VM snapshots and replicated archives; otherwise deleted selfies would survive the intended retention. Any short-term photo backups must also expire no later than each photo's original 90-day deadline. After database restore, photos may be unavailable while time/location metadata remains intact.

## Verification

Run `bun run --cwd backend test` and `bun run --cwd frontend test`, targeted ESLint, and `bun run build`. Integration tests use a temporary MongoDB via `mongodb-memory-server`, never `MONGO_URL`. To use an existing MongoDB executable without downloading one, set `MONGOMS_SYSTEM_BINARY` to its absolute path and `MONGOMS_SYSTEM_BINARY_VERSION_CHECK=false`.

Before rollout, test Android Chrome and iPhone Safari on the real HTTPS frontend: permission allow/deny, preview/capture/retake, GPS timeout, poor accuracy, stale capture, background/foreground camera release, upload interruption, and proof access. Verify the PC QR opens the phone login/attendance flow and the PC updates within five seconds of successful check-in. On the Linux VPS, verify the stamped footer is legible and systemd restarts preserve photos. These physical-device and live-server checks cannot be replaced by emulated browser tests.

For repeatable local UI checks, start the Vite dev server and open `/test/browser/selfie.html`. This development-only fixture intercepts attendance API calls, supplies deterministic test GPS, and supports simulated location denial. Launch Chromium with `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` for an emulated camera. The fixture is not included in the production build.
