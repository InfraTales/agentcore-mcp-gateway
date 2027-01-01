# Security

An agent that can cancel orders is a risk, so this stack checks MCP tool invocations in four places. Each layer stops something the others can't. This is an isolated demonstration with synthetic orders, not production authorization evidence.

## 1. The caller: the gateway's JWT check

The gateway uses `CUSTOM_JWT` inbound auth. It reads Cognito's OpenID discovery document, checks each access token's signature and expiry, and requires one of the two agent app client IDs, at least one allowed scope, and the signed `token_use=access` claim.

We check `allowedClients`, not `allowedAudience`. [Cognito's resource-binding documentation](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-define-resource-servers.html) explicitly excludes client-credentials M2M grants from that feature. This demonstration uses dedicated Cognito M2M clients with restricted client IDs and scopes; it does not independently enforce JWT audience binding and is not a fully resource-bound implementation of the [MCP authorization specification](https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization). Keep this pool and both clients exclusive to the sample gateway. Reusing the credentials/scopes elsewhere would enable token reuse across resources. Before any shared/production use, choose an issuer/flow that can actually issue a token for the intended resource, configure the exact expected audience, and verify wrong/missing audience rejection. Neither that design nor a live resource-bound token has been tested here.

The user pool has no self sign-up and no human users. Each agent app client uses the client-credentials flow with a secret. That's why we acknowledged cdk-nag's password, MFA and threat-protection rules, and wrote the reason next to each one.

## 2. The tools it may call: AgentCore Policy

The policy engine runs in `ENFORCE` mode and denies by default. Two Cedar policies open it up:

- `allow_read_tools` intentionally gives both accepted dedicated client identities access to `get_order` and `list_customer_orders` after ingress. Ingress requires at least one of the allowed scopes, not specifically `orders/read`: an ops token with only `orders/admin` can read too. Downscoping ops to `orders/read` removes cancellation, not its shared read entitlement. This is not a per-operation read-scope ACL; add a separately reviewed exact read-scope condition if that becomes a requirement.
- `allow_cancel_for_admin_scope` requires the exact signed ops `client_id`, `token_use=access`, and membership of the complete `orders/admin` scope in the signed scope claim. An ops token downscoped to read-only is denied.

Policy also attempts to filter `tools/list`. AWS documents listing as best effort: a tool may still be visible, including when filtering fails. Only the enforced decision on `tools/call` governs tool invocation; a guessed tool name does not grant permission. AgentCore Policy's MCP enforcement applies to tools, not MCP prompts or resources (`prompts/list`, `prompts/get`, `resources/list`, `resources/read`, `resources/templates/list` are outside this engine's policy boundary). This sample exposes only tools. Do not expose sensitive prompts/resources without separate protection.

Rules to keep in mind when you edit the policies:

- JWT claims are principal tags. Check `hasTag` before `getTag`: a missing tag would error. Cedar skips erroneous policies: an errored permit grants nothing, another valid permit could still match, and an errored forbid does not guarantee denial.
- `like "*orders/admin*"` matches a substring and is unsafe for scope membership. This policy checks equality, start followed by a space, end preceded by a space, and a token between spaces. Under the OAuth space-delimited grammar this rejects scope lookalikes even if new resource servers are added. Missing required claims grant no cancellation permit; claims are from the authenticated JWT, not tool arguments.
- The stack substitutes the dedicated ops client ID into the policy; exact identity plus exact scope keeps the destructive permission narrow.
- A policy that names a specific action must name a specific gateway ARN. The stack fills it in with `Fn::Sub`.

Use `LOG_ONLY` only in a separate sandbox with disposable data. This demonstration relies on input authorization in `ENFORCE`; audit logs or tool-list filtering cannot replace a deny decision.

## 3. The gateway's reach: its IAM role

The role trusts `bedrock-agentcore.amazonaws.com` only for gateways in this account and Region. It may invoke the two tool functions, read its policy engine, and call `AuthorizeAction` and `PartiallyAuthorizeActions`. Those two need the gateway's ARN, and CloudFormation only knows it after it creates the gateway with this role. So the gateway half of that statement is a pattern for this account and Region, and the cdk-nag acknowledgement says why.

### Deployment control plane

The gateway execution role is not a deployment role. Restrict `bedrock-agentcore:UpdateGateway` to trusted release principals, since it can detach the policy engine or switch to `LOG_ONLY`. Also limit policy/target mutations, execution-role changes and direct Lambda invocation to the approved deployment/operations boundary. This repo does not provision account-wide service control policies, human release roles, or their boundaries. Verify effective permissions and CloudTrail alert coverage in the target account before release. See [AWS enforcement modes](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy-enforcement-modes.html) and [AWS security reference architecture](https://docs.aws.amazon.com/prescriptive-guidance/latest/security-reference-architecture-generative-ai/agent-execution-and-actions.html).

## 4. The function's own checks: input and conditions

The gateway's tool schema only knows types, required fields and nesting. Each handler checks the rest: ID formats, reason length, list limits and unknown fields. Anything IAM allows can invoke a Lambda function, so the handler doesn't trust that the caller checked.

Cancelling uses a DynamoDB condition, `#s = :open`. Two agents racing to cancel one order get one cancel and one "already cancelled". A stale read can't cancel a shipped order either, and the engine tests prove both against DynamoDB Local.

The reader function's role can only `GetItem` and `Query`. The admin function's role can only `UpdateItem`.

## What we chose not to add

- **A KMS customer managed key** for the gateway and policy engine. Both support one through `kmsKeyArn`. AWS-owned encryption is enough for sample data, and a key costs $1 a month.
- **AWS WAF** in front of the gateway. Add it if the gateway faces untrusted networks at volume.
- **`DEBUG` exception level.** It returns internal error detail to the agent. A test keeps it off.

## Source and evidence boundary

- [AgentCore inbound JWT configuration](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/inbound-jwt-authorizer.html)
- [AgentCore Cedar conditions and JWT claims](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy-conditions.html)
- [Cognito access token claims](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-access-token.html)
- [Cedar string operators](https://docs.cedarpolicy.com/policies/syntax-operators.html)
- [Cedar authorization/error semantics](https://docs.cedarpolicy.com/auth/authorization.html)
- [AgentCore tool-list filtering and policy responses](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/use-gateway-with-policy.html)

Local Cedar tests construct simulated verified identities, so they do not prove AWS claim mapping, JWT verification, deployed policy validation, or that a denied tool never reached Lambda. Validate those in an isolated deployed ENFORCE stack with a fresh sample order and correlated gateway and target logs before relying on the control. No end-customer identity or tenant authorization is implemented here.
