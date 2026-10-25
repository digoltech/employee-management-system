# Attendance corrections and transaction rollout

## Required database configuration

Deploy the frontend and API together. Attendance corrections, Attendance Master writes, and payroll writes now require MongoDB transactions: use Atlas, a replica set, or a supported sharded cluster. A standalone MongoDB server is not sufficient.

For a self-managed single-node replica set, configure `replication.replSetName` in mongod, initialize the replica set using the MongoDB administration tools, and include its name in the connection string, for example `mongodb://127.0.0.1:27017/ems?replicaSet=rs0`. Plan the database configuration change and take the normal deployment backup before upgrading production. This application does not change mongod configuration or initialize a production replica set automatically.

Startup checks `hello` for transaction support and creates the correction, audit and employee/month guard indexes. If the check fails, the API logs `[attendance mutations] Unavailable` and protected mutation endpoints return `503 TRANSACTIONS_REQUIRED`. There is no non-transactional fallback. Existing records are not rewritten: missing attendance revisions read as zero, and original baselines are preserved only when a record is first corrected.

## Workflow and data rules

- Employees submit check-in/out proposals for today or the previous 30 IST calendar days. A completely missed day requires both timestamps. Times must belong to the selected IST date and cannot be in the future. A reason must contain 10–1000 characters.
- One pending request per employee/date is enforced by a partial unique index. Employees can withdraw pending requests and submit again; approved, rejected and withdrawn requests remain in history.
- Admins approve the submitted proposal unchanged or reject it with a reason. Approval checks the current attendance ID and revision. A changed record produces `409 STALE_ATTENDANCE`; the employee must withdraw and resubmit, or the admin can reject the stale request.
- Existing break durations, leave, holiday and manual payroll overrides remain in effect. A request cannot change those policies. A missed day uses the existing scheduled-break policy and is labelled `admin_manual`, with no invented photo or GPS evidence.
- Direct admin edits require a reason and `expectedRevision`. They validate the complete resulting record, not just fields present in the request. Checkout cannot precede check-in, breaks cannot exceed the interval, and active breaks must end before correction.
- Selfie, GPS, identity and capture/acceptance metadata remain unchanged. The proof viewer distinguishes original evidence from effective attendance and exposes a paginated change history. A baseline created at the first correction does not claim to reconstruct earlier undocumented edits.
- Employees may read only their own corrections, audit history and monthly attendance. `isActive: false`, relieved and deleting accounts cannot log in, refresh sessions, use existing authenticated tokens, or issue/use QR credentials. A missing legacy `isActive` field is treated as active.

## Payroll serialization and recovery

Corrections and payroll writes update the same employee/month guard in their transaction. Paid payroll blocks request submission, approval and administrative attendance changes. Requests already pending when a period is paid can still be withdrawn or rejected.

Each applied correction atomically writes attendance, audit events, request status where applicable, and a durable `payrollPending` flag. An immediate background attempt recalculates unpaid payroll through the canonical payroll engine; startup and the five-minute worker retry failures. Recalculation and clearing the pending flag commit together. Payment is blocked with `409 PAYROLL_PENDING` while work remains. No email is sent by a correction approval.

Monitor the `attendanceperiods` collection for `payrollPending: true`, `updatedAt` and `lastError`, plus `[attendance recalculation]` log messages. Resolve the underlying database/calculation error and let the worker retry. Do not clear the pending flag manually to bypass payment protection. Successful attendance changes remain saved if downstream recalculation needs a retry.

The guard is shared across API processes. Rate limiter stores remain in-process, matching the existing deployment; a multi-instance deployment needs a shared limiter store if deployment-wide limits are required.

## API contract

All endpoints require the existing account Bearer token. QR credentials cannot access these APIs.

| Endpoint | Access / body |
| --- | --- |
| `POST /attendance/corrections` | Employee; `{ date: "YYYY-MM-DD", checkInTime?, checkOutTime?, reason }`; timestamps are UTC ISO strings |
| `GET /attendance/corrections` | Employee-owned or admin-filtered list; `page`, `limit`, `status`, `from`, `to`, admin-only `employeeId` or `employeeSearch` |
| `PATCH /attendance/corrections/:id/withdraw` | Owning employee; `{ expectedRevision }` |
| `POST /attendance/corrections/:id/decision` | Admin; `{ decision: "approved" | "rejected", expectedRevision, reason? }`; rejection requires a reason |
| `GET /attendance/:attendanceId/audit` | Owner/admin; `page`, `limit` |
| `PUT /attendance/update-attendance/:attendanceId` | Admin; existing time/break fields plus `reason`, `expectedRevision`; break duration remains milliseconds |
| `PATCH /reports/attendance-master/status` | Admin; existing employee/date/status fields plus `reason`, `expectedRevision` |
| `PATCH /reports/attendance-master/checkout` | Admin; existing employee/date/checkoutHour fields plus `reason`, `expectedRevision` |

List limits default to 25 and are capped at 100. Request `revision` is separate from the attendance `baseRevision`. Correction lists report current values, stale status, payroll lock and recalculation state. Attendance reads include separate presence/payroll-credit statuses and a server `asOf` time. Numeric monthly `totalWorkingMinutes` avoids parsing display strings.

## Request budgets

| Environment variable | Default, per minute |
| --- | --- |
| `GLOBAL_API_IP_LIMIT` | 3000 per IP, before authentication |
| `AUTHENTICATED_READ_LIMIT` | 240 per verified account |
| `AUTHENTICATED_WRITE_LIMIT` | 60 per verified account |
| `QR_IP_LIMIT` | 300 per IP |

Existing strict login/refresh and camera-capture limits remain in place. QR polling stops on expiry/completion, pauses while hidden, and backs off after failures while honoring `Retry-After`.

## Verification

Run `bun test --max-concurrency=1` in `backend` for the integration/regression suite. The correction and payroll suites use isolated `MongoMemoryReplSet` databases; they never use the configured application database. Run the frontend tests, targeted ESLint checks and `bun run build` before release.

The local-only `/test/browser/corrections.html` fixture mocks attendance APIs for employee submission, admin review, paid locks, proof and edit-reason dialogs. It contains synthetic data and is not a production entrypoint. Check desktop and phone layouts, keyboard access, original/effective evidence labels, approval/rejection, stale revisions, and deployment error feedback. Preserve the existing physical-device QR/camera/GPS verification checks.
