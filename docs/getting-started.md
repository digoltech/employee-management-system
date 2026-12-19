# Set up Employee Management System

1. Install Git, Node.js 24 (includes npm) and Bun 1.3.6. Check versions in a new terminal. Use a short path such as C:/dev on Windows. Use PowerShell, Git Bash or a POSIX shell.
2. Clone your fork using the [workflow](development-workflow.md). Run the installation commands below from the root. Keep the committed lockfiles. Install dev dependencies so the root prepare script can set up Husky.

```sh
bun install --frozen-lockfile
bun install --cwd backend --frozen-lockfile
bun install --cwd frontend --frozen-lockfile
```

3. Copy each of `backend/.env.example` and `frontend/.env.example` to a file named `.env` in the same folder using your editor without overwriting existing values. Run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` separately for each local signing secret. Never paste results into issues.
4. Use a disposable MongoDB replica set with MONGO_URL pointing to the local ems_dev database. Set PORT to 5000 and VITE_BACKEND_URL to http://localhost:5000/api/v1. Generate distinct JWT_ACCESS_SECRET and JWT_REFRESH_SECRET values. Set CORS_ORIGIN to the client origin and ATTENDANCE_STORAGE_DIR to an absolute, private directory outside Git. Use fixtures or a synthetic account from your mentor. Never upload a real selfie.
5. Run `bun run dev` and open the URL printed by the client. Check the sign-in page and confirm network requests go to your sandbox. Use synthetic accounts only.
6. Run `bun run check:push`. Verify `git config --get core.hooksPath` shows .husky/_. See [troubleshooting](troubleshooting.md) before reporting an error.
