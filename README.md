# Employee Management System

Employee attendance, leave and task management. Check the assigned issue and the current implementation with your mentor before changing behavior.

**First contribution** · [Onboarding](docs/intern-onboarding.md) · [Setup](docs/getting-started.md) · [Architecture](docs/architecture.md) · [Testing](docs/testing.md)

**Working agreements** · [Contributing](CONTRIBUTING.md) · [Code](CODING-STANDARD.md) · [Git](GIT-STANDARD.md) · [Agents](AGENTS.md) · [Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Rights](docs/rights.md)

## Local development

The Vite React client in frontend/src calls the Express API in backend/src. Routes run authentication, role and input checks before controllers access MongoDB. Attendance photos belong in private storage outside the checkout. Corrections require replica-set transactions. Test date boundaries and rejected role changes.

Install Node.js 24 and npm plus Bun 1.3.6. Start with [environment setup](docs/getting-started.md) before running the app. From the repository root:

```sh
bun install --frozen-lockfile
bun install --cwd backend --frozen-lockfile
bun install --cwd frontend --frozen-lockfile
bun run dev
```

Use `bun run check:push` for fast checks and `bun run verify` for the [full suite](docs/testing.md). Reviewers should read the [maintainer guide](docs/maintainer-guide.md).

## Deployment and operations

The frontend deploys on Vercel with `frontend` as its project root. Its `vercel.json` uses Bun for installation and building and publishes `dist`. The backend runs on Render: set its root directory to `backend`, build command to `bun install --frozen-lockfile`, and start command to `bun run start`. The backend `.bun-version` pins Render to Bun 1.3.6. Keep the existing environment variables from `backend/.env.example` on Render and `frontend/.env.example` on Vercel.

The three `bun.lock` files pin dependencies independently. Run `bun install` in the corresponding package when dependencies change, then commit its updated lockfile.

## Selfie attendance on a VPS

Attendance corrections and audited admin edits additionally require MongoDB transactions. Test both approval and denial against a local replica set.

Check-in requires a fresh phone-camera selfie and GPS. Desktop users receive a QR code for phone check-in. Photos are private and expire after 90 days; attendance time, location and accuracy remain. Set `ATTENDANCE_STORAGE_DIR` to a persistent absolute directory outside the checkout before enabling check-in. See the [service](deploy/employee-management.service) and [proxy](deploy/nginx-attendance.conf) examples. This VPS setup replaces the Render API deployment described above when using local photo storage.
