# Issue triage — 2026-12-29

Triage of the open items on this repo, done locally. Nothing here was
deployed to AWS, and no item below needs a live account to classify.

## Open issues: none

There are no open GitHub issues. The "4 open" count in the repo metadata
is GitHub's `open_issues_count`, which includes pull requests. All four
open items are Dependabot pull requests:

| PR | Title | Classification | Reasoning |
|---|---|---|---|
| #19 | Bump the aws-sdk group (5 updates: `@aws-sdk/client-dynamodb`, `lib-dynamodb`, `client-cloudformation`, `client-cognito-identity-provider` 3.1152.0 → 3.1189.0; `util-dynamodb` 3.996.9 → 3.996.10) | fix-now | Patch/minor SDK bumps within the same major. Merge once CI (`npm run check` + engine tests) is green on the PR. No code change expected. |
| #18 | Bump the dev-tools group (7 updates, incl. `typescript` 5.9.3 → 7.0.2, `eslint` 10.12.0 → 10.16.0, `@modelcontextprotocol/sdk` 1.32.1 → 1.32.2, `@cedar-policy/cedar-wasm` 4.14.0 → 4.15.0) | fix-now, with care | Most are routine, but TypeScript 5.9 → 7.0 is a major jump bundled into a group PR. Verify typecheck, lint (typescript-eslint 8.75.0) and the full test suite pass before merging; if the TS major breaks anything, split it out and merge the rest. Do not merge blind. |
| #17 | Bump actions/setup-node 7.0.0 → 7.2.0 | fix-now | CI-only patch bump of a pinned action. Merge once CI is green. |
| #15 | Bump the cdk group (`aws-cdk-lib`, `cdk-nag`, `aws-cdk`) | fix-now | CDK minor bumps. The infra tests synth the stack and run cdk-nag, so a green CI run is the check that matters. Note this PR is the oldest of the four (2026-12-04) and may need a rebase or a fresh Dependabot run by the time it is merged. |

None of the four is `needs-live-AWS`, `docs`, or `wontfix`: they are
dependency maintenance, and the existing CI (typecheck, lint, unit/MCP/
adversarial/infra tests, synth with cdk-nag, plus engine tests against
DynamoDB Local) is the right gate for each.

## Known proof gap (not an issue)

The README has no recorded run of the deployed stack. The local test
report in [local-test-report.md](local-test-report.md) covers what can
be proven without an AWS account and is labelled as local. A live smoke
artefact (`npm run smoke` output against a real deploy) still needs one
deploy in a Region with AgentCore Gateway and Policy, then destroy.
Until that exists, do not describe this repo as live-verified.
