# Employee Management System | Roles and ownership

## Responsibility and approval boundaries

| Decision | Initiator | Accountable actor | Evidence and limits |
|---|---|---|---|
| Attendance correction | Employee with own punch | Admin reviews the latest attendance | Passed approval and owner/admin deletion checks. A correction leaves paid payroll unchanged. |
| Daily report | Employee on a checked-in date | Employee submits, admin reviews work | Passed draft, edit and checkout submission checks. |
| Leave | Employee | Admin reviews requests and configures rules | Payroll offset tested separately from approval UI. |
| Salary and payroll | Admin | Admin calculates and records payment | Employees have no payroll administration workflow. |
| Mobile check-in | Holder of a temporary QR link | Server validates token and attendance context | Browser fixture covers rendering only. |

The custom role catalogue does not create another login hierarchy. Check the actual route guard and employee identifier on each API. The browser role switch used a fixture. It does not establish server authorization.

The code enforces **two logged-in roles** (`admin`, `employee`) through `checkRole` on the API and `ProtectedRoute` in the app. A third actor, the **Public / Mobile** user, is not logged in. The custom `Role` module is not used for access control (see the Modules document, M3).

## 4.1 Who is who

| Role | How they sign in | Lands on | Sidebar |
| --- | --- | --- | --- |
| **Admin** | Email + password | `/admin/dashboard/home` | Home, Attendance, Manage Employees, Payroll Management, Leave Management, Tasks, Manage Holidays, Reports (3 tabs), Settings |
| **Employee** | Email or employee code + password | `/employee/dashboard/home` | Home, Attendance, History, Daily Work, Leaves, Holidays, Tasks, Settings |
| **Public / Mobile** | No password. Landing page visitors, or a phone using a short-lived QR token | `/`, `/mobile-check-in` | None |

## 4.2 Feature matrix

Legend: ✔ allowed, ✔ own = only their own data, ✖ not allowed.

| Feature | Admin | Employee | Public / Mobile |
| --- | --- | --- | --- |
| View landing page | ✔ | ✔ | ✔ |
| Log in, log out, reset password by OTP | ✔ | ✔ | ✔ (reset only) |
| Edit own profile and password | ✔ | ✔ own | ✖ |
| Add, edit, relieve, delete employees | ✔ | ✖ | ✖ |
| Upload employee documents | ✔ | ✖ | ✖ |
| Set an employee's check-in time | ✔ | ✖ | ✖ |
| Check in with selfie and GPS | ✖ | ✔ | ✔ (phone, token only) |
| Start and end recess, check out | ✖ | ✔ | ✖ |
| View attendance history | ✔ all | ✔ own | ✖ |
| View check-in photo evidence and audit | ✔ | ✔ own | ✖ |
| Edit an attendance record directly | ✔ | ✖ | ✖ |
| Request an attendance correction | ✖ | ✔ | ✖ |
| Approve or reject a correction | ✔ | ✖ | ✖ |
| Daily work report: write, edit, delete | ✖ | ✔ own | ✖ |
| Daily work report: read all, edit, comment | ✔ | ✖ | ✖ |
| Request leave | ✔ for staff | ✔ own | ✖ |
| Approve, reject, delete leave | ✔ | ✖ | ✖ |
| Manage leave templates and assign them | ✔ | ✖ | ✖ |
| View own leave template and balance | ✖ | ✔ | ✖ |
| Manage holiday templates and assign them | ✔ | ✖ | ✖ |
| View holiday timeline, redeem floating credit | ✖ | ✔ | ✖ |
| Set salary, bonuses, deductions | ✔ | ✖ | ✖ |
| Generate and email payslips | ✔ | ✖ | ✖ |
| Preview, process and view payroll | ✔ | ✖ | ✖ |
| Loans and advances, extra allowances | ✔ | ✖ (no screen) | ✖ |
| Create, edit, delete tasks | ✔ | ✖ | ✖ |
| Update status of a task assigned to them | ✖ | ✔ | ✖ |
| Comment on tasks | ✔ | ✔ | ✖ |
| Attendance, daily-work, attendance-master reports | ✔ | ✖ | ✖ |
| Company settings (attendance, payroll, payslip, master lists) | ✔ | ✖ | ✖ |
| Switch theme | ✔ | ✔ | ✖ |

**Known exceptions to the matrix.** An employee who calls the API directly can read all loans, allowances and any single task (Modules document, note 6). Employees also have API access to their own payslips and payroll records, but no screens for them.

## 4.3 Admin flow

```mermaid
flowchart TD
  L["Log in with email"] --> H["Home dashboard<br/>stats, department chart, leave chart,<br/>average hours, leave and holiday alerts"]

  H --> SET["Settings<br/>Profile, Security, Attendance rules, UI"]
  SET --> SET2["Also: payroll, payslip and master lists<br/>departments, designations"]

  H --> EM["Manage Employees"]
  EM --> EM1["Add employee"] --> EM2["Open profile<br/>Information, Leave Requests, Holidays"]
  EM2 --> EM3["Documents, check-in time,<br/>relieve or delete"]
  EM2 --> LT["Assign leave template"]
  EM2 --> HT["Assign holiday template"]

  H --> AT["Attendance"]
  AT --> AT1["Today by state<br/>checked in, checked out, present,<br/>absent, half day, on holiday"]
  AT1 --> AT2["View selfie and map evidence"]
  AT1 --> AT3["Edit record with reason"]
  AT --> AT4["Review correction requests"]
  AT4 --> AT5["Approve or reject"]

  H --> LV["Leave Management"]
  LV --> LV1["Approve or reject requests"]
  LV --> LV2["Create and assign leave templates"]

  H --> HO["Manage Holidays"]
  HO --> HO1["Create fixed or floating templates<br/>assign to employees"]

  H --> TK["Tasks"]
  TK --> TK1["Create and assign<br/>to person, department or designation"]
  TK1 --> TK2["Track status, comment"]

  H --> PY["Payroll Management"]
  PY --> SA["Salaries<br/>set structure, deductions"]
  PY --> PR["Payroll<br/>preview, adjust, process, history"]
  PR --> PS["Payslip<br/>view, email"]
  PY --> LN["Loans and allowances"]

  H --> RP["Reports"]
  RP --> RP1["Attendance Reports"]
  RP --> RP2["Daily Work Reports"]
  RP --> RP3["Attendance Master<br/>fix status or checkout"]
```

**Typical admin month:** set up employees, templates and salaries once. Each day, watch attendance and decide corrections and leave. At month end, preview payroll, adjust, process, and email payslips.

## 4.4 Employee flow

```mermaid
flowchart TD
  L["Log in with email or employee code"] --> PC{"Profile complete?"}
  PC -->|"No"| PF["Settings / Profile<br/>personal, professional, bank, identification"]
  PF --> H
  PC -->|"Yes"| H["Home<br/>today's status, quick actions"]

  H --> AT["Attendance"]
  AT --> AT1["Check in<br/>selfie + GPS, or scan QR on phone"]
  AT1 --> AT2["Recess start and end"]
  AT2 --> AT3["Check out"]
  AT3 --> DW["Daily Work<br/>write and submit report"]

  H --> HI["History<br/>monthly attendance"]
  HI --> HI1["See late, half day, absent"]
  HI1 --> HI2["Request a correction"]
  HI2 --> HI3["Track pending, approved,<br/>rejected, withdraw"]
  HI1 --> HI4["View photo evidence and audit trail"]

  H --> LV["Leaves"]
  LV --> LV1["See template and balance"]
  LV1 --> LV2["Apply for leave<br/>optional document"]
  LV2 --> LV3["Auto-approved or wait for admin"]

  H --> HO["Holidays"]
  HO --> HO1["Timeline of fixed holidays"]
  HO1 --> HO2["Redeem or cancel floating credit"]

  H --> TK["Tasks"]
  TK --> TK1["Open task, update status, comment"]

  H --> ST["Settings<br/>edit profile, theme"]
```

**Typical employee day:** open the app, check in with a selfie, take breaks, check out, and write the daily work report. Request leave or a correction when needed, and complete any assigned tasks.

## 4.5 Public / Mobile flow

```mermaid
flowchart TD
  V(["Visitor"]) --> LP["Landing page<br/>product story"]
  LP --> LG["Log in"]
  LG --> FP["Forgot password<br/>OTP then reset"]

  subgraph Mobile["Phone check-in, no password"]
    D["Employee on PC clicks<br/>Check in with phone"] --> QR["QR code, short-lived"]
    QR --> PH["Phone scans and opens /mobile-check-in"]
    PH --> CK["Capture selfie + GPS"]
    CK --> SV["Check-in saved for that employee only"]
    SV --> EX["QR expires or is replaced"]
  end
```

The token works for **one employee's check-in only**. It cannot reach any other page or API.

## 4.6 Access control: how it is enforced

```mermaid
flowchart LR
  R["Request"] --> T{"Valid access token?"}
  T -->|"No"| X1["401"]
  T -->|"Yes"| C{"Role in checkRole list?"}
  C -->|"No"| X2["403 Access denied"]
  C -->|"Yes"| O{"Own-data check<br/>in some controllers"}
  O -->|"Fails"| X3["403"]
  O -->|"Passes"| OK["Handler runs"]
```

- **Frontend:** `ProtectedRoute` allows a page only for its role. A wrong role goes back to `/login`. An employee with an incomplete profile may only open Home, Profile and Settings.
- **Backend:** `verifyToken` then `checkRole([...])` on each route. Some controllers also check ownership, for example `getPayrollByEmployee`.
