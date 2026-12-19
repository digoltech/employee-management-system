# Report a vulnerability privately

We triage the current main branch. Use **Security → Report a vulnerability** on GitHub if enabled. Otherwise contact the owner through the verified private project channel provided during onboarding. If you have no channel, request a private contact without sharing details. Do not open a public issue or pull request describing an unpatched vulnerability.

Provide the affected revision, impact, minimal reproduction with invented data, and suggested fix. Do not include keys, personal records, screenshots of real accounts or production responses. Test only against your own isolated instance.

## If a credential or personal record was exposed

1. Stop further sharing and notify the maintainer privately. Do not copy the value into chat or CI output.
2. The service owner should revoke and rotate exposed credentials, restrict access and review relevant audit events.
3. Coordinate remediation with the owner, including any history cleanup and notification obligations. Deleting a file in a new commit leaves earlier copies accessible.
4. Verify the fix with a regression test before coordinated disclosure.

## Development boundaries

Keep local secrets in ignored environment files. Client builds are public. Use sandbox providers, synthetic records and separate test databases. Do not start real delivery workers, use production storage or send external messages. Review changes to workflows, access checks, payments, exports and migrations with the owner. Run fork code without repository secrets or privileged pull_request_target jobs.
