# Dependency reachability and release hold

## Findings on January 1, 2027

The [exact pre-review correction CI](https://github.com/InfraTales/agentcore-mcp-gateway/actions/runs/53104821433) at `7d6eb1ee4eb4a2e28330ad063cc918d6c8cb7919` passed the high-severity threshold for `npm audit --omit=dev`, but reported four moderate findings; installation also reported 35 dev-inclusive findings (32 moderate, 2 high, 1 critical). This is not a zero-vulnerability result. Those were the baseline results before the targeted lockfile follow-up below.

The audit names these advisories in the CDK dependency graph:

- [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), minimatch glob amplification.
- [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4), minimatch escaping.
- [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6), semver range-parsing ReDoS.

The pinned lockfile lists CDK's minimatch 10.2.5 and semver 7.8.5, including semver under `@aws-cdk/cloud-assembly-schema`. npm classifies the infrastructure dependencies as non-dev; that classification does not establish inclusion in the deployed Lambda code.

## Targeted high/critical remediation

The exact full-tree `npm audit --json` on review head `dd70deb4730eb11a4d37e762921e33733b002a1f` confirmed 32 moderate, 2 high, and 1 critical npm findings. Only three existing transitive development dependency entries required compatible version changes.

| Package | Before | After | Dependency path / existing range | Advisory |
|---|---:|---:|---|---|
| `body-parser` | 2.3.0 | 2.4.0 | MCP SDK 1.32.1 → Express 5.3.0 → ^2.3.0 | [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828) |
| `cross-spawn` | 7.0.6 | 7.1.2 | MCP SDK ^7.0.5, ESLint/foreground-child ^7.0.6, execa ^7.0.3 | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) |
| `js-yaml` | 3.15.2 | 3.15.3 | @istanbuljs/load-nyc-config → ^3.13.1 | [GHSA-2xrw-5p2q-h55j](https://github.com/advisories/GHSA-2xrw-5p2q-h55j) |

Generated with `npm update js-yaml cross-spawn body-parser --package-lock-only --ignore-scripts --no-audit --prefer-offline` on Node 24.24.0/npm 11.21.3, without force, dependency-manifest changes, or broad dependency upgrades. The npm-generated lockfile diff modifies only those three package entries (24 changed lines), including the new body-parser dependency ranges already satisfied by the locked tree. Verified exact generated Git blob `8d0c25f542ba16c768998bdc3273098088c4c3c6`.

Post-update lock-only audit against the public npm advisory service on January 1, 2027: **32 moderate, zero high and zero critical** in the full tree; **4 moderate, zero high and zero critical** under `--omit=dev`. CI now gates both audit scopes at high severity. Moderate findings remain and must not be described as resolved; audit counts are point-in-time and not a guarantee of no vulnerabilities.

## Bundle reachability check

`npm run bundle` emits esbuild metafiles outside the packaged function directories. The infrastructure suite now checks all input files, for both reader and admin, against `aws-cdk-lib`, `cdk-nag`, `@aws-cdk/cloud-assembly-schema`, `minimatch`, `semver`, `body-parser`, `cross-spawn` and `js-yaml` package paths. A match fails the test. Existing tests also reject any non-Node-built-in external import and ensure deployed folders contain only `index.js` and `index.js.map`.

A green gate establishes absence of these named modules from this build's esbuild input graph; it does not prove all dependency findings are unreachable, rule out embedded vulnerable functionality elsewhere, cover dynamic behavior not captured by the bundler, or establish production security. CDK and other dev dependencies execute during installation, tests, synth and deployment, where malicious inputs and repository changes could still affect the pipeline.

## Release requirement

Before shared/production release, dependency owners must remediate or explicitly accept residual moderate build/deployment risks and separately validate the identified live security and operational gates. No acceptance is recorded here. Review the existing separate CDK/dev-tool upgrade PRs rather than conflating them with the authorization change. Re-run exact-head full dependency audit, dependency reachability, CI and synthesis after updates; for any unresolved advisory record package/version, affected path, execution phase, remediation or time-bounded risk approval. No risk acceptance is recorded here.
