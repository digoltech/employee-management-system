# Troubleshooting

| Symptom | Check |
| --- | --- |
| Command missing or engine error | Check node -v for 24 and bun -v for 1.3.6. Restart the terminal and repeat all [install steps](getting-started.md). |
| PowerShell blocks npm.ps1 | Use npm.cmd or Git Bash. Keep the machine execution policy intact. |
| Hooks do not run | From the root run `bun run prepare`. Confirm core.hooksPath is .husky/_ and dev dependencies were installed. |
| Commit rejected | Copy the example in [Git standards](../GIT-STANDARD.md), edit the description and retry. |
| Formatting or lint failure | Run the local formatter only on the reported paths, fix lint findings and stage those files again. |
| Connection refused | Check database and API processes, port, origin and environment file location. Restart after changing env. |
| Forbidden request | Verify test account role and record ownership. Never disable authorization. |
| CI differs from local | Compare lockfiles, runtime, path casing and service versions against .github/workflows/ci.yml. |
| Windows path too long | Use a short clone path. Keep the repository outside synced folders. |

If blocked, send the issue number, runtime versions, failing command and redacted error to the mentor.
