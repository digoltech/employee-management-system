# Engineering standards for Employee Management System

The Vite React client in frontend/src calls the Express API in backend/src. Routes run authentication, role and input checks before controllers access MongoDB. Attendance photos belong in private storage outside the checkout. Corrections require replica-set transactions. Test date boundaries and rejected role changes.

## Implementation

- Use descriptive camelCase variables and functions, PascalCase React components and types, and UPPER_SNAKE_CASE environment keys. Match neighboring module filenames and existing persisted names.
- Keep parsing, permissions, business logic and persistence distinct. Reuse an existing module before adding another abstraction. Keep the established import and module conventions.
- Use const by default, explicit returns and small async functions. Handle failed promises and forward errors to centralized middleware.
- Use ESLint and Prettier from the relevant package. Run its local Prettier with --write only on your files, then inspect the diff. Avoid mass formatting.
- Explain non-obvious constraints with a short comment. Remove debug output. Keep generated files out of source unless the project tracks them deliberately.

## User interface

Use functional components, stable keys, unconditional hooks and effect cleanup. Derive state when possible. Handle loading, empty, failed and retry states. Prevent duplicate submission. Provide meaningful labels, focus order, contrast and accessible error feedback.
Test narrow widths and keyboard-only use. Prefer semantic HTML and visible focus. Check existing components before introducing a new pattern.

## Trust and data

Authenticate on the server, validate every untrusted field, authorize the role and the specific record, and return only permitted fields. Never rely on hidden buttons. Preserve API status and payload contracts. Use bounded pagination with deterministic ordering. Do not leak stack traces, credentials or personal records.

Review query plans before adding indexes. Apply schema changes to disposable databases first. Describe compatibility, backfill and rollback. Use a transaction for changes that must succeed together. Keep credentials server-side and avoid sending private data to analytics.

## Review evidence

A fix needs a regression test. New behavior needs success, denial and invalid-input cases. Document changed commands, API responses, configuration and migration order in the same PR. Include measurements for performance claims.
