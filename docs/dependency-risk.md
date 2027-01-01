# Dependency reachability and release hold

## Findings on January 1, 2027

The [exact pre-review correction CI](https://github.com/InfraTales/agentcore-mcp-gateway/actions/runs/53104821433) at `7d6eb1ee4eb4a2e28330ad063cc918d6c8cb7919` passed the high-severity threshold for `npm audit --omit=dev`, but reported four moderate findings; installation also reported 35 dev-inclusive findings (32 moderate, 2 high, 1 critical). This is not a zero-vulnerability result. The lockfile was not changed in the authorization correction.

The audit names these advisories in the CDK dependency graph:

- [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), minimatch glob amplification.
- [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4), minimatch escaping.
- [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6), semver range-parsing ReDoS.

The pinned lockfile lists CDK's minimatch 10.2.5 and semver 7.8.5, including semver under `@aws-cdk/cloud-assembly-schema`. npm classifies the infrastructure dependencies as non-dev; that classification does not establish inclusion in the deployed Lambda code.

## Bundle reachability check

`npm run bundle` emits esbuild metafiles outside the packaged function directories. The infrastructure suite now checks all input files, for both reader and admin, against `aws-cdk-lib`, `cdk-nag`, `@aws-cdk/cloud-assembly-schema`, `minimatch` and `semver` package paths. A match fails the test. Existing tests also reject any non-Node-built-in external import and ensure deployed folders contain only `index.js` and `index.js.map`.

A green gate establishes absence of these named modules from this build's esbuild input graph; it does not prove all dependency findings are unreachable, rule out embedded vulnerable functionality elsewhere, cover dynamic behavior not captured by the bundler, or establish production security. CDK and other dev dependencies execute during installation, tests, synth and deployment, where malicious inputs and repository changes could still affect the pipeline.

## Release requirement

Keep the PR on HOLD until dependency owners remediate or explicitly accept residual build/deployment risks. Review the existing separate CDK/dev-tool upgrade PRs rather than conflating them with the authorization change. Re-run exact-head full dependency audit, dependency reachability, CI and synthesis after updates; for any unresolved advisory record package/version, affected path, execution phase, remediation or time-bounded risk approval. No risk acceptance is recorded here.
