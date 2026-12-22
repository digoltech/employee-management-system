# Employee Management System | Complete module flows

Source-reviewed workflow reference for the current working tree, 21 December 2026. Follows the Traos module-flow format: entry/access, forward steps, conditions, backward/forward navigation, cancellation, errors, persistence and recovery. Existing uncommitted application edits were read but not changed. Earlier documentation/test records are historical; this task did not rerun application tests or access real employees, cameras, payroll or email.

## Shared navigation and save rules

Admin and Employee are the enforced roles. A visible link, local token or named Role record cannot grant server access. Protected routes redirect unauthenticated/wrong-role users to `/login`; an employee with an incomplete profile is limited to Home/Profile/Settings until completed. API errors must be distinguished from frontend redirects.

Form Back, browser Back and modal Close are different. Standard forms retain values while mounted; employee creation explicitly keeps a browser draft. Closing a modal does not roll back completed requests, uploaded files, email delivery or payroll processing. After an ambiguous timeout, reload the authoritative record before repeating a write. No general six-month restore policy exists in EMS.

## 1. Login, refresh and logout

**Entry:** `/login`; admin email or employee email/code. Authentication controller and active employment checks govern access.

```mermaid
flowchart TD
  A["Email/code and password"] --> V{"Valid eligible account?"}
  V -->|No| A
  V -->|Yes| S["Access token and refresh cookie"]
  S --> R["Role workspace and profile gate"]
  R --> E{"Access token expires?"}
  E -->|Refresh succeeds| R
  E -->|Refresh fails / logout| L["Clear session and return to login"]
```

| Condition/action                                | Forward result                                                          | Return/recovery                                                                        |
| ----------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Correct credentials and eligible employee/admin | Save client access state and refresh cookie; resolve role workspace     | Invalid/inactive/relieved/deleting account stays at sign-in with error                 |
| Employee profile incomplete                     | Home prompts profile completion; allowed profile/settings routes remain | Browsing another protected module redirects back; changing browser role is ineffective |
| Token expiry                                    | Auth context attempts refresh using cookie                              | Failed refresh requires login; do not treat old local state as valid authorization     |
| Logout                                          | Clear authentication state/cookie through logout path                   | Returning with browser Back must still satisfy API authentication                      |

**Sources:** [auth controller](../backend/src/controllers/authController.js), [auth context](../frontend/src/context/authContext.jsx), [route guard](../frontend/src/routes/protectedRoute.jsx).

## 2. Forgotten password and OTP recovery

```mermaid
flowchart LR
  A["Forgot-password email"] --> O["Receive and enter OTP"]
  O --> V{"Valid unexpired OTP?"}
  V -->|No| O
  V -->|Yes| R["Time-limited reset authorization"]
  R --> P["Set new password"]
  P --> L["Return to login"]
```

The recovery pages request an email code, verify it, then submit a new password under reset authorization. The controller sets OTP expiry to 15 minutes and reset authorization to ten minutes after verification. Wrong/expired data produces an error; restart the request when its authorization is no longer usable. Back changes the UI/page, not those server deadlines. A sent message or password successfully changed is not undone by leaving the page. Rate limits and normal login checks still apply.

**Sources:** [auth controller](../backend/src/controllers/authController.js), [recovery pages](../frontend/src/pages/auth), [auth routes](../backend/src/routes/authRoute.js).

## 3. Workspace home, profile and navigation

```mermaid
flowchart LR
  A["Role dashboard"] --> P{"Profile complete?"}
  P -->|No| E["Edit required personal/job details"]
  E --> S["Save and refresh profile state"]
  S --> A
  P -->|Yes| M["Open permitted operational module"]
  M -->|Navigation / Back| A
```

Home loads current summaries and entry actions, with separate admin and employee shells. Employee profile/settings expose personal, professional, bank and identification information as implemented. Save validates server fields and reloads profile completeness; invalid fields remain on the form. Browser Back leaves the route unless its component has explicit URL-state handling; it is not an unsaved-change confirmation. Appearance/theme changes are separate from payroll or employee-master changes.

**Sources:** [router](../frontend/src/routes/router.jsx), [profile](../frontend/src/pages/profile.jsx), [auth/profile state](../frontend/src/context/authContext.jsx), [employee controller](../backend/src/controllers/employeeController.js).

## 4. Employee creation and onboarding draft

**Entry/access:** Admin → Employees → Add. The current wizard has Basic Details, Work Assignment, Compliance & Contact, Payroll Setup, Review & Submit.

```mermaid
flowchart TD
  A["Basic details"] --> B["Work assignment"]
  B --> C["Compliance and contact"]
  C --> P["Payroll setup"]
  P --> R["Review and submit"]
  R -->|Back/edit| B
  R --> V{"Required fields valid?"}
  V -->|No| A
  V -->|Yes| S["Create employee and generated code"]
```

Current form/step are saved in localStorage and reflected in the step query using replacement navigation. Back or selecting an earlier stage preserves the mounted draft; reload can resume the stored draft. Browser Back therefore does not necessarily mean one stage backward. Field errors stop progression or final save; duplicate/invalid identity remains an API error. EmployeeSequence provides the employee code. Onboarding states distinguish draft, onboarding-complete, payroll-ready and active readiness. Master-option managers may persist department/designation changes independently; later Cancel cannot undo those writes. An employee is not created merely by reaching Review.

**Sources:** [creation wizard](../frontend/src/pages/admin/dashboard/employees/addEmployee/index.jsx), [employee service/controller](../backend/src/controllers/employeeController.js), [employee routes](../backend/src/routes/employeeRoute.js).

## 5. Employee profile, documents, relieve and deletion

```mermaid
flowchart TD
  A["Employee profile and tabs"] --> E["Edit details or documents"]
  E -->|Save| S["Validate and persist"]
  E -->|Cancel| A
  A --> R["Relieve employee"]
  A --> D["Confirm delete"]
  D --> Q["Mark deleting and disable login"]
  Q --> C["Resumable dependent-data and photo cleanup"]
```

Profile tabs show information, leave and holiday context. Update validates personal/job/bank/ID fields; invalid values remain errors rather than silently making payroll-ready. Document add/remove requests are independent of an unsaved text form. Relieve sets employment status/date and blocks normal employee access under eligibility rules. Delete first marks `deleting`/inactive, then removes linked data/photos through resumable cleanup; retries can resume using the existing ID. This is not a reversible archive or a Traos-style restore window. Leaving a progress/error screen does not reactivate the employee or roll back completed cleanup.

**Sources:** [profile UI](../frontend/src/pages/admin/dashboard/employees/employeeProfile/index.jsx), [employee controller/cascade](../backend/src/controllers/employeeController.js), [evidence storage](../backend/src/services/attendanceEvidenceService.js).

## 6. Named roles CRUD and actual permission boundary

```mermaid
flowchart LR
  A["Admin role records"] --> F["Name, description, permissions and active flag"]
  F --> V{"Valid CRUD request?"}
  V -->|No| F
  V -->|Yes| S["Save role record"]
  F -->|Cancel| A
  S --> B["Operational guards still use admin/employee"]
```

Role model/routes provide create/list/view/edit/delete. The stored permissions array is not used by `checkRole` to grant feature access. Do not describe saving a role as activating a custom RBAC workspace. Admin/employee routing and API checks remain authoritative. Close/Back abandons unsaved fields, while a completed role CRUD request remains saved. Deleting a role record is not the same operation as revoking an employee login or deleting that employee.

**Sources:** [role routes](../backend/src/routes/roleRoute.js), [role controller](../backend/src/controllers/roleController.js), [fixed-role middleware](../backend/src/middleware/checkRole.js).

## 7. Camera/GPS check-in and proof

**Entry/access:** Employee Attendance → Check in. Requires camera-ready secure context, current capture session and location evidence.

```mermaid
flowchart TD
  A["Open selfie check-in"] --> C["Request capture session and camera/GPS"]
  C --> V{"Permissions and fresh capture valid?"}
  V -->|No| E["Explain blocked/stale evidence; retry capture"]
  E --> C
  V -->|Yes| P["Preview selfie and submit"]
  P -->|Retake| C
  P --> S["Persist one daily attendance record"]
  S --> F["Durable follow-ups and status refresh"]
```

Camera denial, missing device, insecure origin, busy camera and invalid/stale capture have separate recovery messages. Retake opens a new capture; selecting arbitrary old files is not the intended capture flow. Server validates session, photo/signature/size and location fields and rejects duplicate daily check-in. Closing releases client camera resources; it does not erase a successfully stored attendance row. Follow-up work such as capture consumption/lateness uses durable retry so a follow-up failure need not reject a saved check-in. Evidence images are private and subject to the image-retention process; timestamps/location are separate data.

**Sources:** [selfie UI](../frontend/src/components/selfieCheckIn.jsx), [attendance controller](../backend/src/controllers/attendanceController.js), [evidence service](../backend/src/services/attendanceEvidenceService.js), [follow-ups](../backend/src/services/checkInFollowUpService.js).

## 8. Desktop-to-phone QR check-in

```mermaid
flowchart LR
  A["Desktop issues QR handoff"] --> P["Phone opens token-scoped page"]
  P --> V{"Token live and employee eligible?"}
  V -->|No| N["Replace QR or restart on desktop"]
  V -->|Yes| C["Fresh phone camera/GPS capture"]
  C --> S["Submit and revalidate handoff"]
  S --> D["Desktop status observes completion"]
```

The token authorizes only its employee check-in, not general account access. Phone capture obtains a handoff-scoped session and validates again at submit; expiry/replacement/consumption can invalidate a previously opened page. Issue/status/capture/check-in endpoints have IP and employee rate limits. A fresh QR is the recovery for an expired handoff; reopening a consumed QR must not issue another attendance event. Cancel on phone/desktop does not undo a completed check-in. If polling or connectivity fails, inspect attendance status before issuing another attempt.

**Sources:** [handoff UI](../frontend/src/components/mobileCheckInHandoff.jsx), [phone page](../frontend/src/pages/mobileCheckIn.jsx), [handoff service](../backend/src/services/mobileCheckInHandoffService.js), [attendance routes](../backend/src/routes/attendanceRoute.js).

## 9. Recess, daily-work prerequisite and check-out

```mermaid
flowchart TD
  A["Checked in"] --> B["Start recess with location"]
  B --> E["End recess with location"]
  E --> W["Save meaningful daily report"]
  A --> W
  W --> C{"Check-out prerequisites satisfied?"}
  C -->|No| W
  C -->|Yes| S["Check out; calculate worked/break time and day credit"]
```

Start recess requires check-in and no ongoing recess; End requires a live recess. Repeated/invalid state returns an error without creating another break. Check-out requires check-in, no previous checkout and an existing meaningful daily report (not missing/`N/A`). Correct the report rather than retrying checkout unchanged. Service calculations use configured working-day thresholds and recess data; concurrent attendance revision conflict requires refresh. Successful checkout saves time/classification and daily-report submission-related work; closing the UI afterward cannot reopen the working day. Camera proof and recess/checkout location actions are distinct requests.

**Sources:** [attendance controller](../backend/src/controllers/attendanceController.js), [attendance UI](../frontend/src/pages/employee/dashboard/attendance/index.jsx), [daily reports](../backend/src/controllers/dailyReportController.js), [time policy](../backend/src/utils/attendancePolicy.js).

## 10. Attendance correction request and review

```mermaid
flowchart TD
  A["Employee proposes date/times and reason"] --> P["Pending correction"]
  P -->|Withdraw/delete allowed pending request| W["Request closed/removed"]
  P --> R["Admin reviews current attendance and revisions"]
  R --> D{"Decision"}
  D -->|Reject| J["Record reason and decision"]
  D -->|Approve| S["Transactional mutation and audit"]
  S --> F["Payroll-credit follow-up/retry"]
```

Requests for a missing attendance record need sufficient proposed times. Decision/deletion uses request revision and approval also uses attendance revision/ID; another tab/edit can make the request stale. Refresh and compare current data before retrying approval. Approval uses MongoDB transaction support, so a replica-set deployment is required. Cancel/close review leaves a pending request unchanged; successful approval/rejection is not reversed by Back. Deleting a pending request has an explicit browser confirmation. Payroll follow-up may run/retry after the core attendance transaction; a follow-up error is not permission to approve the same request twice.

**Sources:** [correction UI](../frontend/src/components/attendanceCorrections.jsx), [correction controller](../backend/src/controllers/attendanceCorrectionController.js), [mutation service](../backend/src/services/attendanceMutationService.js), [transaction service](../backend/src/services/attendanceTransactionService.js).

## 11. Admin attendance edits, reasons and audit

```mermaid
flowchart LR
  A["Open attendance row"] --> E["Inspect proof and audit"]
  E --> F["Edit permitted times/status with reason"]
  F --> V{"Current revision and valid day/time?"}
  V -->|No| R["Refresh and correct"]
  R --> F
  V -->|Yes| S["Save mutation, new revision and audit"]
```

Admin edits use the dedicated mutation path rather than rewriting display totals. A reason and expected revision protect traceability/concurrent changes. Invalid time ordering/day boundaries or stale data block save; audit/evidence viewing is read-only. Escape/Close in the native attendance dialog is blocked while its `busy` prop is true; there is no generic backdrop-click handler in that wrapper. An audit entry or accepted change persists after closing. Payroll recalculation follows service policy; it does not authorize bypassing paid-month restrictions elsewhere.

**Sources:** [attendance dialog](../frontend/src/components/attendanceDialog.jsx), [edit reason](../frontend/src/components/attendanceEditReason.jsx), [audit UI](../frontend/src/components/attendanceAudit.jsx), [mutation service](../backend/src/services/attendanceMutationService.js).

## 12. Attendance history, summaries and absence classification

```mermaid
flowchart LR
  A["Choose date/month and employee scope"] --> Q["Load attendance and calendar context"]
  Q --> R["Present, absent, half-day and holiday views"]
  R --> D["Open proof/location/detail"]
  D -->|Close / Back| R
  R -->|Change filter| A
```

Admin summaries and employee monthly history combine attendance with employment dates, approved leave and holiday exclusions. An absent-day count is not simply every date without a check-in. Calendar/status tabs, search and date/month navigation select different datasets; keep their scope with an export or handoff. Evidence/location dialogs do not mutate time. Fetch failure can be retried; empty results require checking filters/eligibility before concluding an employee is absent. Location/image retention differ, so an expired photo does not imply the underlying time record was removed.

**Sources:** [summary controller](../backend/src/controllers/attendanceSummaryController.js), [absence helper](../backend/src/utils/employeeAbsentDays.js), [employee history](../frontend/src/pages/employee/dashboard/history/index.jsx), [admin attendance](../frontend/src/pages/admin/dashboard/attendance/index.jsx).

## 13. Late check-in and deduction visibility

```mermaid
flowchart LR
  A["Saved check-in"] --> P["Compare predefined time and grace policy"]
  P --> L["Record/update lateness follow-up"]
  L --> R["Filter period and employee report"]
  R --> D["Compute payroll-policy deduction"]
  D --> B["Review payroll breakdown"]
```

Each employee can have a predefined check-in time; attendance/payroll settings govern grace and penalty rules. The lateness report and deduction endpoint are separate from editing attendance. Correcting source attendance can update related lateness through mutation/follow-up logic. Read-only date filters and Back do not waive a penalty. A displayed deduction is part of calculation context, not evidence of a separate cash transaction. After a source correction, reload the report/breakdown rather than manually changing the final payroll total.

**Sources:** [late routes](../backend/src/routes/lateCheckInRoute.js), [late controller](../backend/src/controllers/lateCheckInController.js), [check-in follow-up](../backend/src/services/checkInFollowUpService.js), [payroll calculations](../backend/src/utils/payrollCalculation.js).

## 14. Daily work reports, drafts and checkout submission

```mermaid
flowchart TD
  A["Choose own work date"] --> C{"Check-in exists?"}
  C -->|No| E["Report creation denied"]
  C -->|Yes| F["Write/update daily work"]
  F --> S["Save draft before checkout"]
  S --> O["Checkout submits existing report"]
  O --> R["Admin reads/edits/comments; employee history"]
```

Daily reports are date-linked, not arbitrary task comments. Create/upsert requires check-in; whether the row is draft/submitted depends on checkout state. Own edits/deletion and admin edit/comment endpoints have different permissions. Save is explicit; leaving an unsaved textarea does not guarantee preservation. A meaningful report is required for checkout. A saved/submitted report or email trigger is not undone by closing its editor. Invalid date/missing report or ownership errors stay on the originating screen; refresh after uncertain writes before creating a duplicate report.

**Sources:** [daily controller](../backend/src/controllers/dailyReportController.js), [daily validation](../backend/src/validations/dailyReportValidation.js), [employee daily UI](../frontend/src/pages/employee/dashboard/dailyWork), [attendance checkout](../backend/src/controllers/attendanceController.js).

## 15. Leave application and approval

```mermaid
flowchart TD
  A["Choose template or special leave"] --> F["Dates, reason and required document"]
  F --> V{"Assigned policy and valid dates?"}
  V -->|No| F
  V -->|Yes| P{"Template auto-approves?"}
  P -->|Yes| S["Approved leave and attendance/payroll effects"]
  P -->|No| R["Pending admin review"]
  R -->|Approve| S
  R -->|Reject| J["Rejected state"]
```

Employees request own leave; admin can create on behalf of an eligible employee. Template leave requires an assigned template, valid balance/rules and any required document; special leave has its own path. Approval allocates quota/paid/unpaid days and synchronizes affected attendance/payroll context. Changing/deleting an existing leave is not merely hiding a row: service recalculations apply. Cancel before submit leaves no leave record, but already uploaded document storage may be independent. Wrong dates/template/locked-period conflicts require correction; a pending row is not approved paid leave.

**Sources:** [leave controller](../backend/src/controllers/leaveController.js), [leave routes](../backend/src/routes/leaveRoute.js), [attendance/leave sync](../backend/src/utils/attendanceLeaveSync.js), [allocation rules](../backend/src/utils/payrollLeaveAllocation.js).

## 16. Leave templates and assignments

```mermaid
flowchart LR
  A["Admin template policy"] --> V["Validate allocation, period and options"]
  V --> S["Save template"]
  S --> E["Assign/unassign employees"]
  E --> B["Employee template and balance"]
  B --> L["Leave request or payroll use"]
```

Monthly/yearly allocation, carry-forward, effective date, paid-leave status, encashment, document requirement and auto-approval drive subsequent workflows. Saving the policy is separate from assigning it to an employee. Back from an assignment dialog does not undo an already saved template. Existing allocation/payroll use must be considered when changing assignments; do not interpret an empty balance view as a missing policy without checking effective dates. Invalid requests remain on form/API error path. Template deletion/unassignment is not employee deletion.

**Sources:** [template routes](../backend/src/routes/leaveTemplateRoute.js), [template controller](../backend/src/controllers/leaveTemplateController.js), [template helper](../backend/src/utils/leaveTemplateUtils.js).

## 17. Fixed holidays, yearly templates and assignment

```mermaid
flowchart LR
  A["Admin yearly holiday template"] --> H["Configure fixed/floating holiday entries"]
  H --> S["Save template"]
  S --> E["Assign eligible employees"]
  E --> T["Employee timeline and calendar"]
  T --> P["Attendance/payroll classification"]
```

Template configuration, predefined/selected dates and employee assignment are distinct operations. Admin can assign/unassign selected employees; profile and yearly timeline show effective holidays. Fixed days influence paid holiday classification and absence exclusions. Canceling the assignment picker does not remove a saved template or prior assignments. A later save can affect payroll-sensitive dates; respect service lock validation. Empty timeline can reflect year/filter/assignment selection rather than a failed save.

**Sources:** [holiday routes](../backend/src/routes/holidayRoute.js), [template service](../backend/src/services/holidayTemplateService.js), [assignment service](../backend/src/services/holidayAssignmentService.js), [timeline UI](../frontend/src/components/holidayTimeline.jsx).

## 18. Floating holiday credit redemption and cancellation

```mermaid
flowchart TD
  A["Own available holiday credit"] --> D["Choose target date"]
  D --> V{"Ownership, calendar, expiry and payroll valid?"}
  V -->|No| D
  V -->|Yes| S["Redeem credit"]
  S --> C{"Cancel redemption allowed?"}
  C -->|Yes| R["Return eligible credit/calendar state"]
  C -->|Locked/expired| E["Keep posted state; report error"]
```

Service checks owned/available credit, source holiday/template validity and expiry, target-date rules, Sunday exclusion, absence/approved-leave/fixed-holiday clashes and paid payroll lock. A source holiday date can make a credit expire; do not assume it remains usable until year end merely because a yearly template exists. Cancellation has its own eligibility/lock checks. Close the date picker before submit to leave state unchanged; after redemption, use the supported cancellation action rather than browser Back. Deadline/paid-month errors require reviewing calendar/payroll state.

**Sources:** [credit service](../backend/src/services/holidayCreditService.js), [holiday payroll locks](../backend/src/services/holidayPayrollService.js), [employee holiday page](../frontend/src/pages/employee/dashboard/holidays/index.jsx).

## 19. Salary structure, revisions and payslips

```mermaid
flowchart LR
  A["Admin salary profile"] --> F["Base salary, effective date and revision reason"]
  F --> V{"Eligible employee and valid revision?"}
  V -->|No| F
  V -->|Yes| S["Save salary structure/history"]
  S --> P["Generate/preview payslip"]
  P --> E["Download/print or send email"]
```

Salary configuration differs from a processed monthly payroll. Review effective dates and breakdown deductions before generating documents. Generation, HTML preview and sending email have separate endpoints/outcomes; email failure does not establish that salary saving failed. Employee own-payslip APIs exist, but the current employee route list has no dedicated payslip workspace. Do not invent a self-service screen. Back from an editor abandons unsaved changes, not previously saved revisions or payslips. Paid-month data must use the service's locked snapshot behavior rather than arbitrary history editing.

**Sources:** [salary routes](../backend/src/routes/salaryRoute.js), [salary controller](../backend/src/controllers/salaryController.js), [salary UI](../frontend/src/pages/admin/dashboard/salaries/index.jsx), [payslip helper](../backend/src/utils/payslipUtils.js).

## 20. Payroll preview, breakdown and month switches

```mermaid
flowchart LR
  A["Choose month/year and employee scope"] --> R["Load preview or saved payroll"]
  R --> B["Inspect attendance/leave/penalty/extras breakdown"]
  B --> E["Correct source records or eligible month setting"]
  E --> R
  B --> P["Preview payslip with explicit unprocessed confirmation"]
```

Preview is an estimate, not a paid record. Breakdown combines salary source, attendance credit, approved leave/holidays, lateness, overtime, loan installments, allowances and settings. Direct day-count overrides (`fullDays`, `halfDays`, `paidLeaves`, `unpaidDays`) are rejected: fix source records. Per-employee month settings include the overtime switch and obey paid-period rules. Unprocessed payslip preview requires explicit confirmation and remains a preview. Cancel/Back or downloading it does not process payroll. Filter/API errors remain on the selected period; refresh after correcting sources.

**Sources:** [payroll controller](../backend/src/controllers/payrollController.js), [engine](../backend/src/services/payrollEngine.js), [breakdown](../backend/src/utils/payrollBreakdown.js), [payroll overview](../frontend/src/components/payrollOverview.jsx).

## 21. Payroll processing, paid lock and history

```mermaid
flowchart TD
  A["Reviewed payroll period"] --> S{"Already paid?"}
  S -->|Yes| L["Locked; inspect saved history"]
  S -->|No| C["Process single or eligible batch"]
  C --> U{"Requested status?"}
  U -->|Unpaid/default| D["Save unpaid result"]
  U -->|Paid| P["Save paid snapshot and salary link"]
  P --> E["Payslip email and history"]
```

The controller defaults processing status to `unpaid`; processing is not automatically payment. A requested paid result triggers paid-snapshot/payslip work. Already-paid single payroll is rejected with a lock conflict. Batch processing must be reconciled from returned per-employee results; do not assume one click guarantees every employee was processed/emailed. Month/year and employee readiness are validated. Closing a progress UI cannot undo a saved salary/payroll/history row. After an uncertain response, inspect saved status and history before repeating. Attendance follow-up and payroll recalculation do not imply unrestricted editing of a paid period.

**Sources:** [processing controller](../backend/src/controllers/payrollController.js), [engine](../backend/src/services/payrollEngine.js), [payroll routes](../backend/src/routes/payrollRoute.js), [payroll table](../frontend/src/components/payrollTable.jsx).

## 22. Loans and advances

```mermaid
flowchart LR
  A["Admin employee finance context"] --> F["Loan/advance and installment terms"]
  F --> V{"Valid employee, amounts and dates?"}
  V -->|No| F
  V -->|Yes| S["Save loan/advance"]
  S --> P["Payroll calculation considers installment"]
  S --> E["Edit/delete through finance action"]
```

Record amount/date/type, installment/tenure and status, then review its effect in payroll. Save/edit/delete are separate from actual transfer to an employee. Cancel before submit does not create a loan; closing after success does not reverse it or a processed month. Read endpoints are token-protected but are not a substitute for assessing ownership checks in each controller; the employee UI has no loan workspace. Do not document menu absence as API enforcement. Check returned history after ambiguous saves rather than duplicating the principal.

**Sources:** [loan routes](../backend/src/routes/loanAdvanceRoute.js), [loan controller](../backend/src/controllers/loanAdvanceController.js), [loan model](../backend/src/models/loanAdvanceSchema.js).

## 23. Extra allowances and attendance sync

```mermaid
flowchart LR
  A["Employee/month allowance view"] --> C{"Manual or attendance sync?"}
  C -->|Manual| F["Enter allowance and reason/details"]
  C -->|Sync| T["Derive eligible attendance extras"]
  F --> V["Validate month and paid lock"]
  T --> V
  V --> S["Save and refresh payroll preview"]
```

Manual create/update/delete and sync-from-attendance use admin mutation guards. Paid-month changes are blocked where the controller enforces lock; change the correct source and period rather than overwriting paid totals. Synchronization is a real save, not a dry preview. Back/cancel leaves unsaved manual values only; it does not remove synced records. Token-protected listing and the absence of an employee screen must not be confused with per-record authorization. Reload after sync/error before repeating to understand which allowances exist.

**Sources:** [allowance routes](../backend/src/routes/extraAllowanceRoute.js), [allowance controller](../backend/src/controllers/extraAllowanceController.js), [payroll calculation](../backend/src/utils/payrollCalculation.js).

## 24. Task allocation, employee status and comments

```mermaid
flowchart TD
  A["Admin creates task and target"] --> V["Validate person/department/designation"]
  V --> S["Save assignment"]
  S --> E["Eligible employee opens own task"]
  E --> U["Update permitted status"]
  E --> C["Add comment"]
  C --> R["Reload discussion"]
  U --> R
```

Admin controls create/edit/delete; employee status route is distinct from admin edit. Title, due date, priority and target determine work allocation. Status options include pending, in-progress, completed and cancelled. Comments are separate writes by authorized readers/participants; closing a detail editor does not undo an already-added comment. Wrong recipient/invalid task/status returns an error; reload current state before retrying. Browser Back returns to the task list/history; it is not a task-status rollback.

**Sources:** [task routes](../backend/src/routes/taskRoute.js), [task controller](../backend/src/controllers/taskController.js), [employee task UI](../frontend/src/pages/employee/dashboard/tasks), [admin tasks](../frontend/src/pages/admin/dashboard/tasks).

## 25. Reports and Attendance Master edits

```mermaid
flowchart LR
  A["Admin reports and filters"] --> T["Attendance, daily-work or master tab"]
  T --> R["Inspect row and employee/day context"]
  R --> E["Authorized status/checkout/payroll-attendance action"]
  E --> V["Validate reason, scope and current state"]
  V --> S["Persist and reload report"]
  R -->|Back/filter| A
```

Attendance Reports, Daily Work Reports and Attendance Master answer different questions. Master-grid edits are operational writes, unlike filtering/exporting. Preserve employee/date/month and classification basis when comparing totals; absent days and unpaid leave can already reduce earnings and should not be deducted twice. Canceling an edit before submit leaves data unchanged; a successful status/checkout or payroll-attendance mutation remains after switching tabs. Loading/empty/error states require filter/source review rather than fabricated zeroes.

**Sources:** [report routes](../backend/src/routes/reportRoute.js), [report controller](../backend/src/controllers/reportController.js), [report UI](../frontend/src/pages/admin/dashboard/reports/index.jsx), [summary controller](../backend/src/controllers/attendanceSummaryController.js).

## 26. Settings, theme and background recovery

```mermaid
flowchart LR
  A["Admin/employee settings"] --> P["Profile/security or permitted policy form"]
  P --> V["Validate and save specific settings"]
  V --> F["Future attendance/payroll calculations"]
  A --> U["Local theme/presentation settings"]
  J["Scheduled jobs and request guards"] --> R["Expiry, evidence cleanup and retry work"]
```

Attendance thresholds/grace/break policy, payroll penalties/overtime/tax, payslip settings and employee master options have distinct endpoints. Saving one tab does not atomically save every tab. Profile/security edits differ from local UI theme changes. Employee settings do not grant admin policy management. Leaving unsaved text does not save it; completed policy updates can affect later calculations and need operational review.

Scheduled work handles floating-credit expiry, image cleanup and durable follow-ups/deletion recovery as implemented. A running web page is not required for server cron work, but the server/scheduler must run. Email acceptance is not inbox delivery; image deletion does not erase attendance timestamps. This documentation did not execute jobs or validate production scheduling.

**Sources:** [admin routes/settings](../backend/src/routes/adminRoute.js), [settings UI](../frontend/src/pages/admin/dashboard/settings/index.jsx), [scheduled jobs](../backend/src/services/scheduledJobs.js), [follow-up worker](../backend/src/services/checkInFollowUpService.js), [deletion recovery](../backend/src/controllers/employeeController.js).

## Back, Escape, backdrop and saved-effect reference

| Surface                               | Back/Cancel/X                                          | Escape                                            | Backdrop                             | Saved effects                                                           |
| ------------------------------------- | ------------------------------------------------------ | ------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------- |
| Shared Modal                          | Calls parent `onClose`                                 | Workspace modal explicitly closes and traps focus | Calls `onClose`                      | No universal busy guard; parent decides; completed requests remain      |
| AttendanceDialog                      | Child actions invoke provided close                    | Prevents default and closes only when not busy    | No explicit wrapper click-to-dismiss | Attendance/correction commits persist                                   |
| Employee creation                     | Prior stages preserve draft; navigation leaves page    | No universal page Escape policy                   | Inline page, not a backdrop          | localStorage draft and independently saved master options can remain    |
| Selfie capture                        | Close stops local camera flow; Retake restarts capture | Follows hosting dialog                            | Follows hosting dialog               | Saved check-in/evidence and server follow-ups remain                    |
| Correction deletion                   | Browser confirmation accepts/declines                  | Browser-owned behavior                            | Browser-owned behavior               | Decline does not delete; revision validation still applies after accept |
| Payroll/payslip detail                | Close returns to table/profile                         | Hosting control policy                            | Hosting control policy               | Preview/download is not paid processing; paid saves are not undone      |
| Ordinary inline settings/report forms | Route Back leaves; explicit Save posts                 | No shared page-level cancel                       | Not applicable                       | No universal autosave/rollback                                          |

## Scope, exceptions and verification

This guide covers all 19 feature families in the existing module inventory, splitting compound flows into 26 operational sections. It documents current exceptions: Role.permissions is not enforced, payroll processing defaults unpaid, checkout requires meaningful daily work, floating-credit validity is more specific than year-end, and employee deletion is resumable destructive cleanup. These are not Traos tenancy/subscription/restore flows.

Sources were reviewed from the current working tree, including existing employee/admin UI changes. The first four documentation files and their exports are preserved; use this guide where older workflow summaries differ. [Exporter instructions](tools/README.md) and [artifact validation](tools/module-flow-validation.json) identify generated checks. Source inspection and document rendering are not live payroll, camera/provider or production acceptance.
