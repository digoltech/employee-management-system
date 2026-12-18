# Employee Management System | System flow

How the Employee Management System (EMS, branded "OneBranding") works end to end, step by step. For the technical layout (servers, layers, data, jobs) see the System Architecture document. Every diagram here was derived from the code in `EMS/backend` and `EMS/frontend`.

## 2.1 Authentication and access control

```mermaid
flowchart TD
  S(["User opens the site"]) --> L["Login page<br/>email or employee code + password"]
  L -->|"POST /auth/login"| V{"Valid user?"}
  V -->|"No"| ERR["Error: not found,<br/>inactive, or bad credentials"]
  V -->|"Yes"| T["Access token returned<br/>refresh token in httpOnly cookie"]
  T --> RL{"Role"}
  RL -->|"admin"| AD["/admin/dashboard/home"]
  RL -->|"employee"| PC{"Profile complete?"}
  PC -->|"No"| EH["Forced to Home / Profile / Settings only"]
  PC -->|"Yes"| ED["/employee/dashboard/home"]
  AD --> API["Every API call:<br/>verifyToken then checkRole"]
  ED --> API
  API -->|"Token expired"| RF["POST /auth/refresh-token"]
  RF --> API
  API --> LO["POST /auth/logout"]

  L --> FP["Forgot password"]
  FP -->|"email OTP"| OT["Verify OTP"]
  OT --> RP["Reset password"]
  RP --> L
```

## 2.2 Employee lifecycle

```mermaid
flowchart TD
  A1["Admin adds employee<br/>POST /employee/add<br/>employee code auto-generated"] --> A2["Onboarding status: draft"]
  A2 --> A3["Employee logs in and completes profile<br/>bank, ID, address, emergency contact"]
  A3 --> A4["Admin finishes setup"]
  A4 --> B1["Assign leave template"]
  A4 --> B2["Assign holiday template"]
  A4 --> B3["Set salary structure"]
  A4 --> B4["Set predefined check-in time<br/>default 09:30 IST"]
  A4 --> B5["Upload documents<br/>offer letter, Aadhaar, PAN"]
  B1 --> C["Status: active<br/>can check in, request leave, receive tasks and payroll"]
  B2 --> C
  B3 --> C
  B4 --> C
  B5 --> C
  C --> D{"Exit"}
  D -->|"Relieve"| E1["Status: relieved<br/>login blocked, history kept"]
  D -->|"Delete"| E2["Status: deleting<br/>background cascade delete resumes on restart"]
```

## 2.3 Daily attendance

```mermaid
flowchart TD
  S(["Employee starts work day"]) --> D{"On a desktop?"}
  D -->|"Yes"| Q["Desktop issues a QR<br/>POST /attendance/mobile-handoff"]
  Q --> P["Phone opens /mobile-check-in with a short-lived token"]
  D -->|"No, on phone"| P2["Phone page, signed in"]
  P --> CS["Create capture session"]
  P2 --> CS
  CS --> CAM["Fresh camera selfie + GPS location"]
  CAM --> CI["POST /attendance/checkin"]
  CI --> VAL{"Session valid, not already<br/>checked in today, eligible?"}
  VAL -->|"No"| REJ["Rejected: expired session,<br/>duplicate, or inactive"]
  VAL -->|"Yes"| LATE{"After check-in time + grace?"}
  LATE -->|"Yes"| LC["Marked late<br/>LateCheckIn record created"]
  LATE -->|"No"| ON["On time"]
  LC --> WORK
  ON --> WORK["Working: status Checked In"]
  WORK --> RC["Start recess then end recess<br/>break minutes tracked"]
  RC --> WORK
  WORK --> CO["POST /attendance/checkout"]
  CO --> CALC["Working minutes calculated<br/>full day, half day or short day"]
  CALC --> DR["Employee writes Daily Work Report"]
  CALC --> PAY["Credit used by payroll"]
  CI -.->|"saved photo expires after 90 days"| CLN["Hourly cleanup job"]
```

## 2.4 Attendance correction

```mermaid
sequenceDiagram
  participant E as Employee
  participant API as API
  participant A as Admin
  participant DB as MongoDB
  E->>API: POST /attendance/corrections (date, proposed times, reason)
  API->>DB: Save correction as pending, with base revision
  E-->>API: Optional: PATCH withdraw
  A->>API: GET /attendance/corrections
  A->>API: POST /corrections/:id/decision (approve or reject)
  API->>DB: Transaction: update attendance, bump revision, write audit
  API->>DB: Queue recalculation of payroll credit
  Note over API,DB: Scheduled retry every 5 minutes if recalculation fails
  E->>API: GET /attendance/:id/audit
  API-->>E: Full change history
```

Admins can also edit an attendance record directly (`PUT /attendance/update-attendance/:id`). That edit is audited the same way.

## 2.5 Leave and holidays

```mermaid
flowchart TD
  subgraph Setup["Admin setup"]
    LT["Create leave template<br/>allocation, carry-forward, paid, document, auto-approve"]
    LA["Assign template to employees"]
    HT["Create holiday template<br/>fixed or floating, per year"]
    HA["Assign holiday template to employees"]
  end
  LT --> LA
  HT --> HA

  subgraph Leave["Leave request"]
    R1["Employee requests leave<br/>template leave or special leave"]
    R2{"Template auto-approve?"}
    R3["Approved immediately<br/>balance deducted"]
    R4["Pending"]
    R5{"Admin decision"}
    R6["Approved<br/>attendance synced as leave"]
    R7["Rejected"]
  end
  LA --> R1
  R1 --> R2
  R2 -->|"Yes"| R3
  R2 -->|"No"| R4 --> R5
  R5 -->|"Approve"| R6
  R5 -->|"Reject"| R7

  subgraph Hol["Holiday credits"]
    H1["Fixed: holiday on set dates"]
    H2["Floating: employee gets credits"]
    H3["Employee redeems a credit for a date"]
    H4["Cancel redemption if payroll not locked"]
    H5["Unused credits expire at year end<br/>daily 00:05 IST job"]
  end
  HA --> H1
  HA --> H2 --> H3 --> H4
  H2 --> H5
```

## 2.6 Payroll

```mermaid
flowchart TD
  S1["Salary structure per employee<br/>base salary, effective date"] --> P
  S2["Attendance credit per day<br/>full, half, leave, absent, holiday"] --> P
  S3["Approved leave and holiday credits"] --> P
  S4["Late check-ins<br/>penalty by grace, block or percent"] --> P
  S5["Loans and advances<br/>monthly deduction"] --> P
  S6["Extra allowances<br/>including Sunday compensation"] --> P
  S7["Payroll settings<br/>overtime, professional tax, penalties"] --> P
  P["Payroll engine<br/>GET /payroll/preview and /breakdown"]
  P --> R{"Admin reviews"}
  R -->|"Adjust month setting<br/>or leave offset"| P
  R -->|"Process one or all"| PR["POST /payroll/process or /process-all<br/>history snapshot written"]
  PR --> PS["Payslip HTML generated"]
  PS --> EM["Email payslip to employee"]
  PS --> EV["Employee payslip API exists<br/>no employee screen yet"]
  PR --> LK["Month locked<br/>holiday redemption blocked"]
```

## 2.7 Tasks, daily work and reports

```mermaid
flowchart LR
  T1["Admin creates task<br/>assign to employee, department or designation<br/>priority, due date"] --> T2["Employee sees it in Tasks"]
  T2 --> T3["Employee updates status<br/>pending, in-progress, completed"]
  T2 --> T4["Comments by both sides"]
  T3 --> T5["Admin sees progress on task board"]

  D1["Employee daily work report<br/>draft and submit"] --> D2["Admin reads Daily Work Reports"]
  D2 --> D3["Admin can edit a report"]

  R1["Attendance Reports<br/>present, absent, half-day, late, averages"] --> R2["Admin Reports page"]
  R3["Attendance Master<br/>day-by-day grid with status and checkout edits"] --> R2
  D2 --> R2
```
