https://company.theonebranding.com
---
https://apicompany.theonebranding.com

## Development with Bun

Use Bun 1.3.6. Install dependencies once in each package:

```sh
bun install --frozen-lockfile
bun install --cwd backend --frozen-lockfile
bun install --cwd frontend --frozen-lockfile
```

Run `bun run dev` from the repository root to start the Vite frontend and Express backend. Other commands are `bun run build`, `bun run --cwd backend test`, `bun run --cwd frontend test`, and `bun run lint-all`. Production backend startup is `bun run --cwd backend start`.

The frontend deploys on Vercel with `frontend` as its project root. Its `vercel.json` uses Bun for installation and building and publishes `dist`. The backend runs on Render: set its root directory to `backend`, build command to `bun install --frozen-lockfile`, and start command to `bun run start`. The backend `.bun-version` pins Render to Bun 1.3.6. Keep the existing environment variables from `backend/.env.example` on Render and `frontend/.env.example` on Vercel.

The three `bun.lock` files pin dependencies independently. Run `bun install` in the corresponding package when dependencies change, then commit its updated lockfile.

## Selfie attendance on a VPS

Attendance corrections and audited admin edits additionally require MongoDB transactions. See [correction workflow, replica-set rollout, API changes and request limits](docs/attendance-corrections.md).

Check-in requires a fresh phone-camera selfie and GPS. Desktop users receive a QR code for phone check-in. Photos are private and expire after 90 days; attendance time, location and accuracy remain. Set `ATTENDANCE_STORAGE_DIR` to a persistent absolute directory outside the checkout before enabling check-in. See [VPS setup, API contract, retention, and rollout checks](docs/attendance-selfie-vps.md) and the examples in `deploy/`. This VPS setup replaces the Render API deployment described above when using local photo storage.
