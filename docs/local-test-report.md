# Local test report — 2026-12-29 (local only, not a live deploy)

This is a record of a local run. **Nothing was deployed to AWS and no
AWS credentials were used.** It does not prove the deployed gateway,
Cognito JWT check, or AgentCore Policy enforcement in AWS — those need
`npm run smoke` against a real deploy, which has not been recorded yet.

- Commit: `61ababe` ("Add adversarial tests for tool inputs, routing and Cedar decisions (#9)")
- Environment: Node.js v24.22.1, npm 10.9.4, Linux sandbox
- Date: 2026-12-29

## Commands and results

| Command | Result |
|---|---|
| `npm ci` | Passed — 523 packages installed |
| `npm run build` (`tsc --noEmit`) | Passed |
| `npm run bundle` | Passed — `build/reader/index.js` and `build/admin/index.js` bundled (about 2,687 KiB each with source map) |
| `npx jest --runInBand` (the suite behind `npm test`, run serially to fit sandbox memory) | **9 test suites passed, 105 tests passed, 0 failed** (about 30 s) |
| `npm run synth` (`cdk synth --quiet`, no AWS credentials in environment) | Passed — `cdk.out/OrdersMcpGateway.template.json` synthesised |
| `npm run lint` (`eslint .`) | **Not completed locally** — the type-aware ESLint run was killed by sandbox memory limits (exit 137) twice. A single-file lint (`npx eslint app/src/tools/validate.ts`) passed. CI runs the full lint; treat the local result as unverified, not passing. |
| `npm run test:engine` | **Not run** — needs DynamoDB Local via Docker, which is not available in this sandbox. CI runs it with a DynamoDB Local service. |
| `npm run smoke` | **Not run** — needs a deployed stack. This is the remaining live-proof gap. |

## What the 105 local tests cover

Unit tests (tool definitions, validation, handlers, gateway context),
the MCP contract test (official MCP TypeScript SDK client against the
local MCP server built from the same handlers), adversarial tests
(hostile tool inputs and Cedar policy decisions), and infra tests
(CDK template assertions, cdk-nag, bundle checks). The local MCP server
has no JWT check and no policy — those only exist in AWS, so this run
says nothing about them beyond the Cedar policy evaluation in tests.
