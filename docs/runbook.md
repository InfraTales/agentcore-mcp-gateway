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

## Roll out a new policy

1. Use an isolated test stack with disposable sample data. If you observe policy decisions in `LOG_ONLY`, do not rely on it to block a destructive call.
2. Return to `ENFORCE` before testing authorization. Seed a new OPEN sample order; check the reader and downscoped ops client receive an explicit policy denial and leave the order unchanged. Check the authorized ops control changes the order to CANCELLED.
The smoke parser accepts only the documented denied-by-default MCP tool-result envelope. A thrown MCP error, different envelope, timeout or malformed result fails the smoke test as unverified; inspect the actual response and logs before expanding the accepted format.
3. Correlate each negative request with gateway/policy decision and target logs or invocation metrics in a controlled, quiet test interval. Verify the denied call did not invoke the admin target; unchanged state or tool-list absence alone does not establish this.
4. A wrong-issuer/wrong-client token must be rejected at ingress. This M2M design does not validate a distinct `aud` claim: if you introduce resource-bound tokens, configure and test the expected audience before deployment.
5. Never roll back to broad wildcard permissions or LOG_ONLY on a shared destructive tool. Disable the destructive permit or stop the route on validation failure.
