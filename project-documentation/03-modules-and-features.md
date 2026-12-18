# Employee Management System | Modules and features

## Verification by module

18 December 2026 · Bun passed **38 frontend tests in 15 files** and **18 backend tests in 6 files**. The backend used isolated MongoDB 8.0.11 instances including replica sets. Chromium rendered both attendance fixtures. Switching the corrections fixture from employee to admin exposed the review filters. Its calls are mocked.

Each passing entry covers only the stated scenario. Code-reviewed entries still need a runtime check. No live payroll, camera upload or employee account was used.

| Module | Frontend | Backend |
|---|---|---|
| 01 · Authentication | Passed · landing content | Code-reviewed |
| 02 · Employees | Passed · profile validation | Passed · profile validation |
| 03 · Roles | Code-reviewed | Code-reviewed |
| 04 · Attendance | Passed · history and selfie helpers | Passed · absence rules and checkout |
| 05 · Mobile check-in | Selfie fixture only | Code-reviewed |
| 06 · Corrections | Passed · component and role switch | Passed · approval and deletion scope |
| 07 · Summary | Passed · summary cells | Code-reviewed |
| 08 · Late check-in | Code-reviewed | Code-reviewed |
| 09 · Daily reports | Code-reviewed | Passed · draft and submit |
| 10 · Leave | Code-reviewed | Passed · payroll offset only |
| 11 · Templates | Code-reviewed | Code-reviewed |
| 12 · Holidays | Passed · timeline | Passed · absent-day exclusion |
| 13 · Salary | Passed · salary filters | Code-reviewed |
| 14 · Payroll | Passed · arithmetic and table | Passed · paid record and overtime rules |
| 15 · Loans | Code-reviewed | Code-reviewed |
| 16 · Allowances | Code-reviewed | Code-reviewed |
| 17 · Tasks | Code-reviewed | Code-reviewed |
| 18 · Reports | Code-reviewed | Code-reviewed |
| 19 · Settings | Code-reviewed | Code-reviewed |

The system has **19 modules**. Each one lists its purpose, features, users, screens, and a short technical appendix (API base path, models, services). All API paths start with `/api/v1`.

**Role key:** **A** = Admin, **E** = Employee, **P** = Public (no login).

## Module map

```mermaid
mindmap
  root((EMS))
    People
      M1 Authentication
      M2 Employee Management
      M3 Roles - not enforced
    Time
      M4 Attendance
      M5 Mobile Check-in
      M6 Attendance Corrections
      M7 Attendance Summary
      M8 Late Check-in
      M9 Daily Work Reports
    Leave and Holidays
      M10 Leave
      M11 Leave Templates
      M12 Holidays
    Money
      M13 Salary and Payslips
      M14 Payroll
      M15 Loans and Advances
      M16 Extra Allowances
    Work
      M17 Tasks
      M18 Reports
    Platform
      M19 Admin Settings
      Landing page
      Background jobs
```

---

## M1. Authentication
**Purpose:** log in, stay logged in, and recover a lost password. **Users:** A, E, P.
**Features**
- Login with email or employee code. Admins use email only.
- Short-lived access token. A 7-day refresh token is kept in an httpOnly cookie, and the app refreshes it automatically.
- Logout.
- Forgot password: email OTP, then verify OTP, then set a new password. A success email is sent.
- Inactive, relieved or deleting employees cannot log in.
- Rate limits on every auth endpoint.

**Screens:** `/login`, `/forgot-password`, `/verify-otp`, `/reset-password`.
**Technical:** `/auth` (`login`, `forgot-password`, `verify-otp`, `reset-password`, `refresh-token`, `logout`). Models: `Admin`, `Employee`. Middleware: `verifyToken`, `checkRole`, `validateZod`.

## M2. Employee Management
**Purpose:** the employee master record and its lifecycle. **Users:** A (full), E (own profile).
**Features**
- Add an employee, with an auto-generated employee code (`EmployeeSequence`).
- Profile data: personal, job (department, designation, type, location, joined date), bank, ID numbers (Aadhaar, PAN), address, emergency contact.
- Onboarding status: `draft`, `onboarding_complete`, `payroll_ready`, `active`.
- Employment status: `active`, `relieved`, `deleting`.
- Upload and remove documents (offer letter, Aadhaar, PAN, other).
- Set each person's predefined check-in time (default 09:30).
- Relieve an employee. Delete an employee, with a resumable background cascade.
- Employee self-service: view and update own profile. The app forces an incomplete profile to be finished before most pages open.
- Admin employee profile page with tabs: Information, Leave Requests, Holidays.

**Screens:** Admin `employees`, `employees/add`, `employees/:id`. Employee `profile`.
**Technical:** `/employee` (`add`, `all`, `find`, `update/:id?`, `my-profile`, `add-checkin-time`, `:id/documents`, `delete/:id?`, `:id/relieve`). Models: `Employee`, `EmployeeSequence`. Rule helper: `employeeEligibility`.

## M3. Roles (present, not enforced)
**Purpose:** a CRUD for named roles with a permissions list. **Users:** A.
**Features:** create, list, view, edit and delete roles (name, description, permissions, active flag).
**Gap:** access control uses only the fixed values `admin` and `employee`. No code checks `Role.permissions`, so this module does not change what anyone can do.
**Technical:** `/roles`. Model: `Role`.

## M4. Attendance
**Purpose:** record each working day with proof. **Users:** E (act), A (view, edit).
**Features**
- **Check-in** with a fresh phone-camera selfie and GPS. A capture session prevents reused or stale photos. One check-in per day.
- **Recess (break)** start and end, with locations, and total break minutes.
- **Check-out** calculates working time and marks a full day, half day or short day, using admin attendance settings.
- Late and early-leave flags, using the person's predefined check-in time plus the grace period.
- **Evidence:** selfie, location and accuracy are viewable by the employee and admin. Photos are private and expire after 90 days. Time, location and accuracy are kept.
- **Admin edit** of any attendance record, with a mandatory reason and an audit trail.
- Live status: current state (checked in, on recess, checked out).
- Employee history: monthly attendance view.

**Screens:** Employee `attendance`, `history`. Admin `attendance` (tabs by state: checked in, checked out, present, absent, half day, on holiday).
**Technical:** `/attendance` (`checkin-session`, `checkin`, `checkout`, `start-recess`, `end-recess`, `status`, `update-attendance/:id`, `:id/evidence`, `:id/audit`). Models: `Attendance`, `AttendanceAudit`, `AttendancePeriod`, `CheckInSession`. Services: `attendanceEvidenceService`, `attendanceMutationService`, `attendanceTransactionService`, `checkInFollowUpService`. Utils: `attendancePolicy`, `attendanceTimeUtils`.

## M5. Mobile Check-in
**Purpose:** let desktop users check in with a phone camera. **Users:** E, P (token-based).
**Features**
- A signed-in desktop user generates a QR code.
- The phone opens `/mobile-check-in` without a password. A short-lived token authorises only the check-in for that employee.
- The QR expires, can be replaced, and is revalidated just before saving. Strict per-IP and per-employee rate limits apply.

**Technical:** `/attendance/mobile-handoff` (`POST` issue, `GET status`, `checkin-session`, `checkin`). Models: `MobileCheckInHandoff`, `CheckInSession`. Service: `mobileCheckInHandoffService`.

## M6. Attendance Corrections
**Purpose:** a controlled way to fix a wrong attendance record. **Users:** E (request), A (decide).
**Features**
- Employee proposes new check-in and check-out times with a reason, and can withdraw a pending request.
- Admin approves or rejects. Approval runs in a database transaction and uses revision numbers to catch conflicting edits.
- Full audit trail, viewable by both sides.
- Payroll credit is recalculated afterwards, with automatic retries.
- Needs MongoDB transactions, which means a replica set.

**Technical:** `/attendance/corrections` (`POST`, `GET`, `PATCH :id/withdraw`, `DELETE :id`, `POST :id/decision`). Models: `AttendanceCorrection`, `AttendanceAudit`.

## M7. Attendance Summary
**Purpose:** attendance numbers for dashboards and lists. **Users:** A (all), E (own monthly and absent days).
**Features**
- Daily attendance for a date, present list, absentee list, half-day list.
- Per-employee absence and half-day lists.
- Monthly attendance for one employee.
- Average working hours by weekday.
- Admin Home charts: department split, leave chart, average working hours, leave and holiday alerts.

**Technical:** `/attendance-summary` (`date`, `monthly`, `absentee-list`, `present-list`, `employee-absentee-list`, `my-absent-days`, `employee-halfdays-list`). Util: `employeeAbsentDays`.

## M8. Late Check-in
**Purpose:** track lateness and its pay cost. **Users:** A, E.
**Features:** lateness report, and the deduction amount for a period. Each late check-in is recorded automatically at check-in, with minutes late. Penalty rules (grace, blocks, percent or fixed) come from payroll settings.
**Technical:** `/late-checkins` (`find`, `deduction`). Model: `LateCheckIn`.

## M9. Daily Work Reports
**Purpose:** what each employee did each day. **Users:** E (write), A (read, edit, comment).
**Features:** create, draft and submit a report for a date. Edit or delete your own. Admin lists reports, views by employee, edits a report and adds an admin comment. Records who created or changed each report.
**Screens:** Employee `daily-work`. Admin Reports tab "Daily Work Reports".
**Technical:** `/daily-reports`. Model: `DailyReport`. Validation: `dailyReportValidation`.

## M10. Leave
**Purpose:** request and approve time off. **Users:** E (request), A (approve, also create for staff).
**Features**
- Two kinds: **template leave** (counts against a balance) and **special leave**.
- Employee sees balance, history and status. Optional supporting document upload.
- If the template has auto-approve, the leave is approved at once. Otherwise it is pending until an admin approves or rejects.
- Approval splits days into quota, paid and unpaid, and syncs attendance as leave.
- Admin can raise a leave on behalf of an employee, change status, or delete.

**Screens:** Employee `leaves`. Admin `leaves`, `leaves/assign`.
**Technical:** `/leaves` (`create`, `employee-leaves/:id?`, `GET /`, `update/:leaveId`, `delete/:leaveId`). Model: `Leave`. Util: `attendanceLeaveSync`, `payrollLeaveAllocation`.

## M11. Leave Templates
**Purpose:** leave policy as reusable templates. **Users:** A (manage), E (view own).
**Features:** auto-allocation count and period (monthly or yearly), carry-forward, effective date, encashment allowed, document required, auto-approve, counts as paid leave. Assign and unassign templates to employees. Employee sees their own template and balance.
**Technical:** `/leave-templates` (`templates`, `employees`, `assign`, `unassign`, `my-template`). Models: `LeaveTemplate`, `LeaveTemplateAssignment`, `PayrollLeaveUse`. Util: `leaveTemplateUtils`.

## M12. Holidays
**Purpose:** company holidays and floating holiday credits. **Users:** A (manage), E (view, redeem).
**Features**
- Holiday templates by year, of two types: **fixed** (set dates) and **floating** (employee picks the day).
- Predefined and selected holidays. Bulk assign or unassign to employees.
- Floating credits can be redeemed for a date and cancelled, unless that payroll month is locked. Unused credits expire at year end.
- Holiday timeline for employees. Admin sees who is on holiday today.
- Holiday days are paid in payroll.

**Screens:** Employee `holidays`. Admin `holidays`, plus the Holidays tab on an employee profile.
**Technical:** `/holidays` (`templates`, `templates/:id/assign`, `me/templates`, `me/timeline`, credits redeem and cancel). Models: `HolidayTemplate`, `TemplateAssignment`, `HolidayCredit`, `PredefinedHoliday`, `SelectedHoliday`. Services: `holidayTemplateService`, `holidayAssignmentService`, `holidayCreditService`, `holidayPayrollService`.

## M13. Salary and Payslips
**Purpose:** salary structure and the payslip document. **Users:** A (manage), E (read own payslips).
**Features:** set base salary with effective date and revision reason. Bonuses, deductions, late and absence deductions. Deduction detail pages (absent days, half days, late check-ins, overall calculation). Generate, preview and email payslips. Payslip templates (default "Classic Ledger") and payslip settings. The API lets an employee read their own payslips (`my-payslips`), but **no employee screen uses it yet**. Payslips reach employees by email.
**Screens:** Admin `salaries`, `salaries/:id`.
**Technical:** `/salary` (`add/:employeeId`, `find/:employeeId`, `my-payslips`, `generate/:employeeId`, `:salaryId/send-email`, `deductions`). Models: `Salary`, `PayslipSettings`. Util: `payslipUtils`, `payrollSalarySource`, `payrollSalaryView`.

## M14. Payroll
**Purpose:** the monthly pay run. **Users:** A.
**Features**
- **Preview** and detailed **breakdown** per employee before paying.
- Inputs: attendance credit (full, half, leave, absent, holiday), approved paid leave, late penalties, overtime, loan installments, extra allowances, leave encashment, professional tax.
- Per-month employee setting and paid-leave offset against late penalties.
- **Process** one employee or everyone, which makes the month's record `paid` and writes a history snapshot.
- Paid payslip is emailed. History view with filters.
- Paid months are locked against changes that would alter them.
- Correcting attendance after payment triggers a payroll recompute.

**Screens:** Admin `payroll` (and Payroll Management in the sidebar).
**Technical:** `/payroll` (`preview`, `breakdown/:id`, `month-setting/:id`, `process/:id`, `process-all`, `GET /`, `employee/:id`, `payslip/:id`, `history`). Models: `Payroll`, `PayrollHistory`, `PayrollMonthSetting`, `PayrollSettings`, `PayrollLeaveUse`. Service: `payrollEngine`. Utils: `payrollCalculation`, `payrollBreakdown`, `payrollDayClassification`.

## M15. Loans and Advances
**Purpose:** money lent to staff and repaid through payroll. **Users:** A (screens exist only in the admin app).
**Features:** record a loan or advance (amount, date, installment type, monthly installment, tenure, status). The monthly installment is deducted in payroll.
**Technical:** `/loan-advances`. Model: `LoanAdvance`.

## M16. Extra Allowances
**Purpose:** additional payments such as Sunday compensation. **Users:** A (screens exist only in the admin app).
**Features:** create, edit and delete allowances. Sync allowances from attendance for a month. Changes to a paid month are blocked.
**Technical:** `/extra-allowances` (includes `sync-from-attendance`). Model: `ExtraAllowance`.

## M17. Tasks
**Purpose:** assign and track work. **Users:** A (create, edit, delete), E (update own status).
**Features:** task with title, priority (low, medium, high), due date, and target (a person, a department or a designation). Status: pending, in-progress, completed, cancelled. Employees update status on their tasks. Comments from both sides.
**Screens:** Admin `tasks`. Employee `tasks`.
**Technical:** `/tasks` (`mine`, `:id/status`, `:id/comments`). Models: `Task`, `TaskComment`.

## M18. Reports
**Purpose:** admin analysis views. **Users:** A.
**Features:** three tabs. **Attendance Reports**, **Daily Work Reports**, **Attendance Master** (a day-by-day grid with status, where admin can fix a status or checkout time and flag payroll status).
**Technical:** `/reports` (`attendance-master`, `payroll-attendance/status`, master status and checkout updates).

## M19. Admin Settings and Platform
**Purpose:** configure the whole company. **Users:** A.
**Features**
- Settings tabs: Profile, Security (change password), Attendance Settings, UI (theme).
- Attendance settings: late-by minutes, working hours, full-day hours, half-day hours, minimum absent hours, maximum late check-ins, break window.
- Payroll settings: overtime, penalty rules, professional tax, extras.
- Payslip settings and employee master options (departments, designations).
- Employee Settings page: tabs Personal Info, Professional Info, Bank Info, Identification, UI (theme).
- Dark and light theme, public landing page (OneBranding story), and the background jobs listed in the System Architecture document.

**Technical:** `/admin` (`my-profile`, `update-profile`, `update-password`, `get-attendance-settings`, `update-attendance-settings`, `payslip-settings`, `payroll-settings`, `employee-master-options`). Models: `Admin`, `AdminAttendanceSettings`, `PayrollSettings`, `PayslipSettings`, `EmployeeMasterOptions`.

---

## Notes and gaps found while documenting
1. **Roles module is not enforced** (M3). Only `admin` and `employee` matter.
2. The README links to `docs/attendance-corrections.md` and `docs/attendance-selfie-vps.md`, which are **missing** from the repository.
3. The README describes both Render and VPS hosting. The VPS is used when local selfie storage is on.
4. `backend/.env.example` says the port defaults to 5000. The code defaults to 8000.
5. Corrections and audited admin edits need a MongoDB replica set (transactions).
6. **Possible data exposure (confirmed in code):** `GET /loan-advances` and `GET /extra-allowances` need a login but no role check, and their controllers do not limit results to the caller. Any logged-in employee who calls the API directly can read every employee's loans and allowances. `GET /tasks/:taskId` also has no role or ownership check. The employee app has no screen for these, so normal use never shows it. Recommend a fix.
7. Employees have **no screen for payslips, loans or allowances**, although the payslip API exists.
