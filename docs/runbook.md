# Runbook

## A tool call fails

1. 401 from the gateway: the token is missing, expired or from another client. Check that the agent sends `Authorization: Bearer <access token>` and that its client ID is in the gateway's allowed clients.
2. The tool is missing from the list or invocation is denied: check the signed token's exact `client_id`, `token_use` and space-delimited scope membership, then the policies in `infra/lib/policies.ts`. The list filter is best effort; it is not the invocation authorization gate.
3. The engine denies every call, even with permit policies: the gateway role is missing `GetPolicyEngine`, `AuthorizeAction` or `PartiallyAuthorizeActions`. The stack grants all three; check whether someone edited the role.
4. A policy is stuck in `CREATE_FAILED` with "Insufficient permissions to call gateway": the identity that created the policy needs `bedrock-agentcore:InvokeGateway` on the gateway. CDK's default deploy role has it.
5. The call reaches Lambda and returns `{ error }`: that's a tool-level answer such as `NOT_FOUND` or `NOT_CANCELLABLE`. The function's log has one line per call with the tool, gateway ID, request IDs and the error code.

## Find a call in the logs

Each function writes one JSON line per tool call to its log group. Search by `gatewayRequestId` to follow one call:

```bash
aws logs filter-log-events --log-group-name <AdminFn log group> --filter-pattern '{ $.errorCode = "NOT_CANCELLABLE" }'
```

Tool arguments are not logged, because they can hold customer data.

## Release hold: staging evidence required

This is a local demonstration. A successful local CI run does not prove cloud-side authorization. Do not deploy until the owner approves a specific disposable AWS account, Region, sample-data run, cost budget, cleanup owner and schedule. No live AWS evidence has been recorded.

1. Inspect the change set and policies. Confirm the exact expected gateway ARN, allowed user pool, client IDs, at least one allowed scope, token purpose, `ENFORCE` mode and active policies. Restrict `UpdateGateway` and policy/target mutation to audited, trusted deployment principals. Review the effective permission boundary, including direct Lambda invocation, and alert on enforcement-mode or policy changes. Do not deploy shared data under `LOG_ONLY`.
2. Enable [policy metrics/spans](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/observability-policy-metrics.html) and Lambda invocation telemetry. Gateway application logs alone do not contain the policy decision. Capture correlation identifiers, policy mode, decision, tool, and start/end time without recording bearer tokens, client secrets or order arguments. Establish a positive-control target invocation so absence of negative invocation can be interpreted.
3. With real Cognito M2M tokens and fresh OPEN synthetic orders, test no-token, expired, wrong issuer, wrong client, missing/incorrect permitted scope and token purpose at ingress. Reader and downscoped ops tokens must allow reads but deny direct (guessed-name) `tools/call` cancellation. Ops admin-only and admin+read tokens may read and cancel; validate both scope orders. For lookalike scopes, use an isolated IdP fixture or controlled synthetic JWT configuration that can genuinely issue them; do not weaken the sample pool or manufacture evidence. Keep independent exact-order before/after observations.
4. The smoke parser accepts only the documented denied-by-default MCP tool-result envelope. A thrown MCP error, different envelope, timeout or malformed result fails as unverified. Inspect actual response and policy traces before expanding the accepted format. For each denied invocation, correlate the explicit `DENY` policy span and gateway mode `ENFORCE` with target logs/metrics in an isolated quiet interval. Verify zero destructive target invocations, unchanged order, and a separate successful ops invocation with a subsequent independent read of CANCELLED status. A successful `tools/list` filter or unchanged state alone does not prove the Lambda was never invoked; missing spans or telemetry are inconclusive.
5. This dedicated Cognito M2M design intentionally has no independent resource-audience validation. AWS excludes client-credentials M2M grants from its resource-binding feature. Do not claim full MCP resource-bound authorization. Before shared/production use, choose an issuer/flow that supports resource-bound access tokens, configure the exact expected audience and require real wrong/missing audience rejection. That is a separate release gate, not a passing test in this sample.
6. Record the tested immutable commit, actual stack configuration (redacted), timestamps, IDs and sanitized results. If any check fails or evidence is missing, stop access to the destructive tool or remove its permit while staying in `ENFORCE`. Never roll back to the broad scope wildcard or switch a shared tool to `LOG_ONLY`. Delete approved sample resources after the run.

References: [AWS enforcement modes](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy-enforcement-modes.html), [policy responses/listing](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/use-gateway-with-policy.html), [Cognito resource binding](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-define-resource-servers.html), [MCP authorization](https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization).

## Dependency findings

See [dependency reachability and release hold](dependency-risk.md).
