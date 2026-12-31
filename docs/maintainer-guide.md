# Maintaining Employee Management System

## Before onboarding

- Verify [rights](rights.md), the private reporting route and GitHub private vulnerability reporting. Review tracked files, Git history and build logs for credentials or personal data before publication. Treat binary documents as a separate manual review.
- Keep @digoltech as the fallback reviewer. Add another verified maintainer with write access to CODEOWNERS before the owner opens a PR requiring independent owner review. Never ask an author to approve their own work.
- Under Issues → Labels, create missing labels using `node scripts/labels.mjs` to preview and `node scripts/labels.mjs --apply` with an authorized GitHub CLI account to create missing entries. Existing labels are preserved.
- Create a GitHub Projects status board with Backlog → Ready → In Progress → In Review → Done. Give each issue one owner, a reviewer, acceptance criteria, a difficulty, priority and a verification path. Reserve good first issue for small independent tasks.

## Roll out protections

1. Run a pilot PR from a fork. Review the workflow changes before approving fork jobs. Keep Actions read-only by default and never share secrets with forks. Confirm valid and invalid commit titles and a failing application test produce the expected checks.
2. On GitHub under Settings → General, allow squash merging only, use PR title for the squash message and enable automatic branch deletion. Confirm dependency graph and private reporting are enabled. Review CodeQL setup for conflicts before enabling advanced workflows.
3. Under Rules → Rulesets, target main. Require a PR, one approving review, code owner approval, dismissal of stale approvals, resolved conversations and passing checks. Select the actual green checks **conventions**, **verify**, **secrets** and **dependencies** (public repositories). Block force pushes and deletion, apply rules to admins and leave bypass empty unless an emergency exception is documented.
4. Verify a failing PR cannot merge, a new commit invalidates approval and an approved green PR can squash. Never test by pushing to main. Monitor the first main run and enable a CI badge only after it passes.
5. If a check breaks, reproduce it on the same revision, assign a repair issue and revert the offending change through review if necessary. Keep required checks enabled.

## Weekly review and offboarding

Review dependency alerts, failed jobs and flaky tests. Track inherited warnings separately from new findings, with a reproducer, owner and target date. Review privileges, record scope, migration safety, tests and deployment effects before approving. Keep discussion respectful and explain requested changes.

At the end of an assignment transfer open work, remove temporary access, rotate shared sandbox credentials, close invitations and confirm disposal of private test data with the coordinator. Preserve required audit records.
