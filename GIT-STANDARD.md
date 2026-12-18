# Git and review standards

Start from upstream main. Use a fork, one issue per branch and a short slug such as `fix/145-login-validation`, `feat/123-attendance` or `docs/156-installation`. Never develop on main. Keep commits small enough to explain independently.

## Commit and pull request titles

Write `type(scope): imperative description`. Scope is optional. Use a lowercase type, no final period and at most 100 characters in the header. Explain the reason in the body and reference the issue. For an incompatible contract use `feat(api)!: require a cursor` with a `BREAKING CHANGE:` footer and migration notes.

| Type | Use |
| --- | --- |
| feat, fix | User capability or defect |
| docs, style | Documentation or formatting only |
| refactor, perf | Internal restructuring or measurable optimization |
| test, build, ci | Tests, build tooling or automation |
| chore, revert | Maintenance or reverting an earlier change |

Good examples include `fix(auth): reject expired sessions` and `test(api): cover empty pages`. Messages like `updated`, `final changes` and `bug fixed` will fail validation.

## Keep review history safe

- Fetch upstream before starting. To update during review, use `git fetch upstream` and `git merge upstream/main`. Resolve conflicts with the author of unfamiliar code. Re-run checks.
- Stage named files and inspect `git diff --cached`. Never force-push shared branches, skip hooks or include unrelated lockfiles.
- Pre-commit runs ESLint and Prettier on staged application files. Commit-msg validates the message. Pre-push runs the project checks listed in the testing guide.
- CI checks each proposed commit and the PR title. A maintainer resolves conversations and squash merges with the validated title. Delete the merged fork branch and start fresh.
