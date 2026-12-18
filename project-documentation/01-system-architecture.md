# Employee Management System | System architecture

The technical layout of the Employee Management System (EMS, branded "OneBranding"): what it is built with, how the parts connect, where data lives, how it is secured and how it is deployed. For step-by-step business flows see the System Flow document.

## 1.1 Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite, Tailwind CSS, React Router 7, Chart.js, Leaflet maps, QR codes (`qrcode`), React Toastify |
| Backend | Node-style JavaScript on Bun 1.3.6, Express 4, Mongoose 8 |
| Database | MongoDB (a replica set is needed for transactions) |
| Auth | JSON Web Tokens (access token plus refresh cookie), bcrypt password hashing |
| Validation | Zod schemas and express-validator |
| Files | multer for upload, sharp for image handling, private local disk for selfies |
| Email | Nodemailer over SMTP |
| Scheduling | node-cron, pinned to IST (Asia/Kolkata) |
| Quality | ESLint, Prettier, Husky hooks, commitlint, lint-staged, unit tests per package |

## 1.2 System context

```mermaid
flowchart TB
  subgraph Clients
    A["Admin browser"]
    E["Employee browser"]
    M["Employee phone<br/>(mobile check-in page)"]
  end
  subgraph Frontend["Frontend: React + Vite + Tailwind (Vercel)"]
    R["React Router<br/>ProtectedRoute by role"]
    AC["authContext<br/>token, role, profile-complete flag"]
  end
  subgraph Backend["Backend: Express API /api/v1 (VPS)"]
    MW["helmet, mongo-sanitize, hpp,<br/>rate limits, CORS"]
    AU["verifyToken then checkRole"]
    CT["Controllers (17 route groups)"]
    SV["Services and utils<br/>payroll engine, attendance policy,<br/>holiday credits, evidence"]
    CR["Scheduled jobs<br/>node-cron, IST"]
  end
  DB[("MongoDB<br/>33 models")]
  FS[("Private selfie storage<br/>ATTENDANCE_STORAGE_DIR")]
  SM["SMTP email<br/>OTP, payslips"]

  A --> R
  E --> R
  M --> R
  R --> AC
  R -->|"REST + JWT"| MW --> AU --> CT --> SV
  SV --> DB
  SV --> FS
  SV --> SM
  CR --> SV
```

## 1.3 Backend layers

```mermaid
flowchart LR
  RQ["HTTP request"] --> RT["Routes<br/>17 files, one per module"]
  RT --> MD["Middleware<br/>verifyToken, checkRole,<br/>validateZod, rate limiters,<br/>selfieUpload"]
  MD --> CO["Controllers<br/>20 files, request handling"]
  CO --> SE["Services<br/>payroll engine, attendance transactions,<br/>holiday credits, evidence, email"]
  CO --> UT["Utils<br/>attendance policy, payroll calculation,<br/>IST time helpers, leave allocation"]
  SE --> UT
  SE --> MO["Models<br/>33 Mongoose schemas"]
  CO --> MO
  MO --> DBX[("MongoDB")]
```

Folder map (`EMS/backend/src`): `routes`, `middleware`, `controllers`, `services` (with email `templates`), `utils`, `models`, `validations`, `config`.

## 1.4 Frontend structure

```mermaid
flowchart TD
  IDX["index.html + main"] --> CTX["Context providers<br/>auth, theme, location"]
  CTX --> RTR["router.jsx<br/>lazy-loaded pages"]
  RTR --> PUB["Public pages<br/>landing, login, password reset, mobile check-in"]
  RTR --> PR1["ProtectedRoute: admin"]
  RTR --> PR2["ProtectedRoute: employee"]
  PR1 --> AS["Admin sidebar + 15 pages"]
  PR2 --> ES["Employee sidebar + 9 pages"]
  AS --> SH["Shared components<br/>selfie check-in, correction dialogs,<br/>payroll tables, holiday timeline, maps"]
  ES --> SH
  SH --> API["REST calls to /api/v1"]
```

Folder map (`EMS/frontend/src`): `pages` (admin, employee, auth, home), `components`, `context`, `hooks`, `layout`, `routes`, `utils`.

## 1.5 Request lifecycle

```mermaid
sequenceDiagram
  participant U as Browser
  participant N as nginx
  participant X as Express middleware
  participant C as Controller
  participant S as Service
  participant D as MongoDB
  U->>N: HTTPS request with Bearer token
  N->>X: Proxy to port 8000
  X->>X: helmet, sanitize, hpp, CORS, rate limit
  X->>X: verifyToken then checkRole
  X->>X: validate body with Zod
  X->>C: Authorised request
  C->>S: Business rules
  S->>D: Read and write, in a transaction when needed
  D-->>S: Result
  S-->>C: Result
  C-->>U: JSON response
```

## 1.6 Data model

33 collections, grouped by area.

```mermaid
erDiagram
  EMPLOYEE ||--o{ ATTENDANCE : records
  EMPLOYEE ||--o{ ATTENDANCE_CORRECTION : requests
  ATTENDANCE ||--o{ ATTENDANCE_AUDIT : "is audited by"
  EMPLOYEE ||--o{ LATE_CHECK_IN : "is flagged by"
  EMPLOYEE ||--o{ DAILY_REPORT : writes
  EMPLOYEE ||--o{ TASK : "is assigned"
  TASK ||--o{ TASK_COMMENT : has
  ADMIN ||--o{ TASK : creates
```

```mermaid
erDiagram
  EMPLOYEE ||--o{ LEAVE : applies
  LEAVE_TEMPLATE ||--o{ LEAVE_TEMPLATE_ASSIGNMENT : "assigned through"
  EMPLOYEE ||--o{ LEAVE_TEMPLATE_ASSIGNMENT : has
  HOLIDAY_TEMPLATE ||--o{ TEMPLATE_ASSIGNMENT : "assigned through"
  EMPLOYEE ||--o{ TEMPLATE_ASSIGNMENT : has
  EMPLOYEE ||--o{ HOLIDAY_CREDIT : owns
  EMPLOYEE ||--o{ SALARY : has
  EMPLOYEE ||--o{ PAYROLL : "is paid by"
  PAYROLL ||--o{ PAYROLL_HISTORY : snapshots
  EMPLOYEE ||--o{ LOAN_ADVANCE : owes
  EMPLOYEE ||--o{ EXTRA_ALLOWANCE : receives
```

| Area | Collections |
| --- | --- |
| People | `Employee`, `EmployeeSequence`, `Admin`, `Role`, `EmployeeMasterOptions` |
| Attendance | `Attendance`, `AttendanceAudit`, `AttendanceCorrection`, `AttendancePeriod`, `CheckInSession`, `MobileCheckInHandoff`, `LateCheckIn`, `AdminAttendanceSettings`, `DailyReport` |
| Leave | `Leave`, `LeaveTemplate`, `LeaveTemplateAssignment`, `PayrollLeaveUse` |
| Holidays | `HolidayTemplate`, `TemplateAssignment`, `HolidayCredit`, `PredefinedHoliday`, `SelectedHoliday` |
| Pay | `Salary`, `Payroll`, `PayrollHistory`, `PayrollMonthSetting`, `PayrollSettings`, `PayslipSettings`, `LoanAdvance`, `ExtraAllowance` |
| Work | `Task`, `TaskComment` |

## 1.7 Security layers

| Layer | What it does |
| --- | --- |
| Transport | HTTPS through nginx. The app trusts one proxy hop |
| HTTP hardening | `helmet` headers, `x-powered-by` off, `hpp` for parameter pollution, `express-mongo-sanitize` for NoSQL injection |
| CORS | Allow-list from `CORS_ORIGIN`. Credentials allowed |
| Rate limiting | Global per-IP limit, strict limit on auth routes, per-user read limit, tighter limits on selfie capture and QR handoff |
| Authentication | Access token in the `Authorization` header. 7-day refresh token in an httpOnly cookie |
| Authorisation | `checkRole(['admin'])` or `checkRole(['employee'])` per route. Some controllers add ownership checks |
| Input validation | Zod schemas for auth and attendance, plus per-controller checks |
| Passwords | bcrypt hashes. OTP and reset tokens expire |
| Selfie privacy | Photos live outside the web root, are served only through authorised API calls, and are deleted after 90 days |
| Data integrity | MongoDB transactions and revision numbers for attendance edits, with audit records |

## 1.8 Deployment

```mermaid
flowchart LR
  DEV["Developer<br/>bun run dev"] --> GIT["Git repository<br/>Husky, commitlint, lint"]
  GIT --> VC["Vercel<br/>frontend build, publishes dist"]
  GIT --> VPS
  subgraph VPS["VPS"]
    NG["nginx<br/>HTTPS, 6 MB upload limit"] --> SD["systemd service<br/>bun src/index.js, port 8000"]
    SD --> PH[("Selfie directory<br/>outside the checkout")]
  end
  VC -->|"API calls"| NG
  SD --> MG[("MongoDB")]
  SD --> SMT["SMTP server"]
```

- **Frontend:** Vercel, project root `frontend`, built with Bun, all routes rewritten to `index.html`.
- **Backend:** a systemd service (`deploy/employee-management.service`) running as a restricted user, behind nginx (`deploy/nginx-attendance.conf`). The README also describes a Render deployment, which the VPS setup replaces when local selfie storage is used.
- **Environment variables:** `MONGO_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `PORT`, `EMAIL_*`, `CORS_ORIGIN`, `ATTENDANCE_STORAGE_DIR`.
- **Public addresses (from the README):** the app at `company.theonebranding.com` and the API at `apicompany.theonebranding.com`.

## 1.9 Background jobs and startup tasks

```mermaid
flowchart TD
  ST(["Server starts"]) --> DB1["Connect to MongoDB"]
  DB1 --> I1["Prepare attendance transactions<br/>and retry pending recalculations"]
  DB1 --> I2["Prepare selfie storage<br/>clean old photos, retry follow-ups"]
  DB1 --> I3["Register cron jobs"]
  DB1 --> I4["Resume interrupted employee deletions"]
  I3 --> J1["Every 5 min<br/>retry recalculations and check-in follow-ups"]
  I3 --> J2["Hourly<br/>delete selfies older than 90 days"]
  I3 --> J3["Daily 00:05 IST<br/>expire floating holiday credits"]
  RQ["First request of a new IST day"] --> J4["Year-boundary guard<br/>same expiry, as a safety net"]
```

| Schedule (IST) | Job | Purpose |
| --- | --- | --- |
| Every 5 minutes | `retryAttendanceRecalculations`, `retryCheckInFollowUps` | Finish work that failed after a saved check-in or correction |
| Hourly | `cleanupAttendancePhotos` | Delete selfies older than 90 days. Time, location and accuracy stay |
| Daily 00:05 | `expireStaleFloatingCredits` | Expire floating holiday credits whose dates have passed |
| First request of a new day | `yearBoundaryGuard` | Same expiry, triggered lazily as a safety net |
| On startup | `initializeAttendanceMutations`, `initializeAttendanceEvidence`, `resumePendingEmployeeDeletions` | Prepare transactions and photo storage, resume interrupted deletes |

## 1.10 Notes
- Corrections and audited admin edits need a MongoDB replica set.
- The `.env.example` says the port defaults to 5000. The code defaults to 8000.
- The README links to `docs/attendance-corrections.md` and `docs/attendance-selfie-vps.md`, which are missing from the repository.
