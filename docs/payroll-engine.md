# Payroll engine and workspace

Payroll has one processing service: `backend/src/services/payrollEngine.js`.
HTTP handlers, attendance/leave changes, background retries and the legacy
salary-with-deductions action call that service. Do not calculate payroll in a
controller, report, component or model hook.

## Calculation and storage

- `computePayroll` gathers employee-month salary revisions, saved attendance
  flags, holidays, approved leave, late check-ins, loan schedules and allowances.
  It calculates a read-only preview unless persistence is explicitly requested
  by the processing path.
- `upsertPayroll` is the write boundary. It uses the employee/month transaction
  guard, rejects paid periods, saves Payroll, projects the linked Salary record,
  and retains the versioned calculation breakdown and manual overrides.
- `backend/src/utils/payrollCalculation.js` contains the shared pure arithmetic:
  currency rounding, earnings, deductions, net reconciliation, overtime rate,
  late penalties and attendance count validation. Frontend draft/display helpers
  import this module directly; Vite bundles it without database dependencies.
  Build the frontend from the repository checkout, with `backend/src/utils`
  available. The deployed frontend needs only its built `dist` artifacts.
- Payroll is the authoritative saved monthly ledger. Salary records hold
  contract revisions and legacy payslip projections. Linked Salary reads use
  the ledger amounts without rewriting old records. Loan and allowance CRUD
  endpoints manage inputs, not alternative payroll calculations.
- Net pay = gross earnings − deductions + explicit net adjustment. Half days
  and unpaid days reduce worked earnings and are never deducted a second time.
  Each complete group of three late check-ins deducts half a daily wage under
  the configured grouped rule. Mixed paid leave is allocated proportionally
  across eligible dates in each payroll month.

## Entry points and compatibility

Existing `/payroll` and `/salary` API URLs remain compatible. Preview,
breakdown, employee salary history, CSV/PDF reports and payslip rendering consume
the same amounts. Read-only requests never process payroll, create defaults,
change loan balances or send email. Paid and historical totals remain saved
authority; missing evidence and reconciliation differences are explicit.

The old `/admin/dashboard/payroll` page redirects to
`/admin/dashboard/salaries`, preserving query parameters. There is one workspace
with Month/Month range selection, filtered selection totals, Summary/All
components views and a review drawer. Manual adjustments and global payslip
branding are collapsed by default. Dated explanations open above the drawer.
Paid payroll is labelled locked; calculated rows are labelled not processed.

## Validation and rollout

Run backend payroll calculation, architecture and integration tests against a
temporary MongoDB replica set. Production processing requires transaction support
from the attendance period guard. Never weaken that guard to accommodate a
standalone test database. Frontend tests cover shared arithmetic, filters,
summaries, source labels and detailed columns. Build and lint both changed paths.
Browser checks cover both themes, mobile scrolling, details, keyboard focus,
row-specific month actions and the legacy redirect. Verify compact/full preview
PDFs and report totals, including printed watermarks.

Deploy backend and frontend together. No historical backfill or automatic
reprocessing is included. For existing unpaid records whose inputs or rules
changed, choose Recalculate, review the amounts and adjustments, then Save
payroll as unpaid (or explicitly mark paid). Saved previews stay authoritative
until that action. Paid periods remain locked.
