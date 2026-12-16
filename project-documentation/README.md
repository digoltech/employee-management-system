# EMS Documentation

Documentation for the Employee Management System (`EMS/`), derived from the code in `backend` and `frontend`. The repository had no usable docs, so the code is the source of truth.

Four separate documents, each with its own PDF:

| # | Document | Markdown | PDF | What it answers |
| --- | --- | --- | --- | --- |
| 1 | System Architecture | [01-system-architecture.md](01-system-architecture.md) | [PDF](pdf/EMS-01-System-Architecture.pdf) | Tech stack, layers, data model, security, deployment, background jobs |
| 2 | System Flow | [02-system-flow.md](02-system-flow.md) | [PDF](pdf/EMS-02-System-Flow.pdf) | How the software flows: login, employee lifecycle, attendance, corrections, leave and holidays, payroll, tasks |
| 3 | Modules and Features | [03-modules.md](03-modules.md) | [PDF](pdf/EMS-03-Modules-and-Features.pdf) | The 19 modules, features of each, API appendix, gaps found |
| 4 | Roles and Role Flows | [04-roles.md](04-roles.md) | [PDF](pdf/EMS-04-Roles-and-Role-Flows.pdf) | Admin, Employee and Public/Mobile: feature matrix and a flow for each |

Other outputs:
- `html/index.html`: all four documents on one page, with navigation. `html/<document>.html` shows a single document. Open them directly in a browser. They work offline.
- `diagrams/*.mmd`: the Mermaid source of every diagram (20 in total).

## Rebuilding
The Markdown files are the source. After editing them, run this from this folder (needs Node 20+ and Chrome or Edge):

```powershell
node tools/build.mjs
```

This regenerates `diagrams/`, the HTML pages and the four PDFs. Add `--no-pdf` to skip the PDFs.
