# Adversarial tests

`test/adversarial/` sends the requests a hostile or confused caller might send and checks what the deterministic layer does with them: input validation, the Lambda handlers, tool routing and the Cedar policies. Run them with the rest of the unit tests:

```bash
npm test
# or only this suite
npx jest test/adversarial
```

## Why test this layer

An agent that has read an injected instruction (in a ticket, a web page, a tool result) can only act on it through tool calls. OWASP LLM01:2025 Prompt Injection calls this indirect prompt injection, and MITRE ATLAS lists it as AML.T0051.001 and the data-exfiltration variant through a write tool as AML.T0086. OWASP LLM06:2025 Excessive Agency recommends complete mediation: authorization in downstream systems rather than in the model. These tests check that downstream layer.

## What each group attacks

| Group | File | What it sends | What must happen |
|---|---|---|---|
| Injected text in arguments | `tool-input.adversarial.test.ts` | Instructions appended to an order ID, newlines, wildcards, lookalike Unicode digits, oversized IDs, arrays and objects in place of an ID, undeclared fields such as `approved: true`, a `__proto__` key, out-of-range `limit` values | `INVALID_INPUT`, and no order changes |
| Free text the rules cannot judge | same | An instruction inside the `cancel_order` reason | The cancel is stored as data. No read tool returns the reason, so the text never reaches another model's context through this server |
| Business rules | same | Cancel a shipped order with an "override" reason; cancel twice | `NOT_CANCELLABLE`; the second cancel changes nothing |
| Tool routing | same | `cancel_order` sent to the read function, `constructor` and `__proto__` as tool names, a doubled `___` delimiter, a direct invoke without the gateway context | `UNKNOWN_TOOL` or `NOT_A_GATEWAY_CALL`, before any tool runs |
| Cedar decisions | `policies.adversarial.test.ts` | A read-only or downscoped ops token asking for `cancel_order`, missing/empty/lookalike scopes, wrong or missing client identity or token purpose, unknown tool, wrong target/gateway, non-OAuth principal | `deny`, with no evaluation error |

The policy tests run the statements from `infra/lib/policies.ts` through the Cedar authorizer in `@cedar-policy/cedar-wasm`, with the gateway ARN filled in. The tests in `test/infra` check the Cedar text and the template; these check decisions.

## Scope boundary regression and remaining limit

The previous substring match could allow a simulated scope such as `orders/administrator` or `legacy-orders/admin`. The corrected tests require denial of those lookalikes; positive controls use the complete token at the start, middle, end, and on its own. A reader or unknown/missing client ID must deny even if its synthetic token includes the exact admin scope. Missing or wrong token purpose also denies. The local decision-before-dispatch test models the routing rule; deployed no-target-invocation must be independently observed.

**Shared read entitlement is intentional.** Both accepted app-client identities can read after ingress; ops with only the exact admin scope can also read. Downscoping removes the destructive permission but does not independently restrict read tools. The added read-positive controls construct synthetic principals and are not evidence of real JWT acceptance.

**The tools do not know the end customer.** The gateway authorizes the calling agent through client credentials. The tools receive no customer identity, so any agent allowed to read can read any customer's orders, and an injected instruction that names another customer's order ID is not stopped here. Closing that needs the end user's identity in the call.

## Mutants

`scripts/mutation-check.mjs` has five mutants for this suite. Each one breaks a safeguard once, and the adversarial tests must fail:

| Mutant | Caught by |
|---|---|
| Order ID pattern not anchored at the end | the injected-ID cases |
| Cancel reason handed back to readers | the free-text case |
| Scope tag read without `hasTag` | the missing-scope case (evaluation error) |
| Cancel policy matches partial admin scope | lookalikes |
| Cancel policy accepts any client identity | wrong/missing client ID |

The earlier audit found the first two mutants survived the other unit, contract and infrastructure tests.

## What this does not prove

- No model is in the loop. These tests say what happens to a tool call once a model writes it, not how often a model can be talked into writing it.
- Nothing here is deployed. AgentCore Policy runs its own engine and builds the principal from the JWT. The tests build the principal the way the AWS docs describe it (the string claims used here become tags), so a difference in AgentCore's claim mapping or Cedar version is outside them.
- Passing these tests is not a security assessment of any system that copies this code.
