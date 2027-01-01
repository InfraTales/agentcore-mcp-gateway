# Existing Lambda functions as MCP tools with AgentCore Gateway

This repo takes two ordinary AWS Lambda functions from an order system and gives AI agents access to them as Model Context Protocol (MCP) tools. Amazon Bedrock AgentCore Gateway is the MCP server. Amazon Cognito issues each agent a token, and AgentCore Policy decides which agent may call the one tool that changes data.

It's written in AWS CDK (TypeScript). The tests run the official MCP TypeScript SDK client against a local MCP server built from the same tool definitions and handlers, and they run the real DynamoDB condition expressions against DynamoDB Local.

## Architecture

![Agent gets a Cognito token, calls AgentCore Gateway, Policy checks it, a Lambda tool runs](docs/architecture.png)

The figure depicts the original reference flow; use the current security text for the distinction between best-effort listing and invocation enforcement. It does not establish resource-audience binding or live deployment evidence.

## What the agents get

| Tool name an agent sees | Lambda function | What it does |
|---|---|---|
| `orders-read___get_order` | reader | One order by ID |
| `orders-read___list_customer_orders` | reader | A customer's recent orders, newest first |
| `orders-admin___cancel_order` | admin | Cancels an OPEN order. Refuses shipped orders. Safe to retry |

The gateway names each tool `<target>___<tool>`, joining the two parts with `___`. Your function gets the full name and has to strip the prefix itself.

## How a tool call flows

1. The agent gets an access token from Cognito with the client-credentials flow. The reader agent's token carries `orders/read`. The ops agent's token also carries `orders/admin`.
2. The agent calls the gateway's `/mcp` URL with the token. The gateway checks the JWT against Cognito's discovery URL, the two allowed client IDs, an allowed scope, and `token_use=access`.
3. AgentCore Policy evaluates two Cedar policies. Both accepted dedicated clients can use the read tools (including ops with only the admin scope). To call `cancel_order`, the signed token must identify the exact ops client and contain the complete `orders/admin` scope. Tool-list filtering is best effort, never an authorization boundary; `tools/call` gets its own decision.
4. The gateway invokes the right Lambda function with its own IAM role. The tool arguments arrive as the event. The tool name and gateway IDs arrive in the client context.
5. The function validates the input, talks to DynamoDB and returns JSON.

## Layout

| Path | What's there |
|---|---|
| `app/src/tools/definitions.ts` | The tool contract, written once. CDK deploys it; the local server lists it |
| `app/src/tools/validate.ts` | Input checks, including the rules the gateway's schema subset can't express |
| `app/src/handlers/` | The two Lambda handlers and the gateway context parsing |
| `app/src/orders/` | DynamoDB access and the tool logic |
| `app/src/local/mcp-server.ts` | A local MCP server over Streamable HTTP, built from the same handlers |
| `infra/lib/orders-mcp-stack.ts` | The stack: table, functions, Cognito, gateway, targets, policy engine |
| `infra/lib/policies.ts` | The Cedar policies |

## Deploy (isolated sample only; release HOLD)

The two dedicated Cognito M2M client IDs and scopes restrict sample access, but this is not an independently resource-audience-bound MCP implementation. Both accepted clients can read, including ops with admin-only scope. Exact destructive-tool authorization is locally tested; no live JWT, policy or denied-target evidence is recorded. AgentCore Policy applies to MCP tools, not prompts or resources. See [security boundary](docs/security.md).

After a separately authorized sandbox plan and change-set review, you need Node.js 24, AWS credentials and a CDK-bootstrapped account in a supported Region (us-east-1 default). Use disposable synthetic orders only and follow [the staging release gate](docs/runbook.md). Do not deploy to shared/production accounts based on local CI.

```bash
npm ci
npm run check            # type check, lint, tests, synth with cdk-nag
npm run deploy           # add -c domainPrefix=<unique> if the Cognito domain is taken
npm run seed             # three sample orders
npm run smoke            # tokens, JWT check, policy and tools, end to end
```

For an isolated sandbox with disposable sample data, you can observe decisions using `-c policyMode=LOG_ONLY`. Do not use this mode to protect destructive tools. Return to `ENFORCE` before the authorization smoke test or any shared use.

## Tests

| Command | What runs | Needs |
|---|---|---|
| `npm test` | Unit, handler flow, MCP contract, adversarial, CDK template, cdk-nag and bundle tests | Nothing |
| `npm run test:engine` | Condition expressions and the full MCP path against DynamoDB Local | Docker |
| `npm run smoke` | Checks against your deployed stack | A deploy |

To run the engine tests on your machine:

```bash
docker run -d --rm -p 8020:8000 amazon/dynamodb-local:3.3.2
AWS_ENDPOINT_URL_DYNAMODB=http://127.0.0.1:8020 npm run test:engine
```

We broke each safeguard on purpose once and confirmed a test failed (`npm run test:mutation`, with DynamoDB Local running). That run also turned up a condition clause that did nothing, so we removed it; the comment on `OrderStore.cancel` has the story.

The adversarial tests in `test/adversarial/` send the tool calls an agent might write after reading an injected instruction, and run the Cedar policies against hostile requests. They also document the remaining end-customer identity limit. [docs/adversarial-tests.md](docs/adversarial-tests.md) lists every case and what it does not prove.

To try the tools with an MCP client on your laptop:

```bash
ORDERS_TABLE=<table> AWS_ENDPOINT_URL_DYNAMODB=http://127.0.0.1:8020 npm run mcp:local
```

Then point MCP Inspector or any MCP client at `http://127.0.0.1:3333/mcp`. The local server has no JWT check and no policy. Those only exist in AWS.

## Cost

AgentCore Gateway, AgentCore Policy and Cognito machine-to-machine tokens have no free tier. Modelled from published prices (not measured on a live bill), at 100,000 MCP operations a month the stack costs about $6 before credits, and most of that is tokens and policy checks. If your agents fetch a new token for every session, the token line alone can pass $50, so [docs/cost.md](docs/cost.md) shows the math and the fix.

## More docs

- [docs/security.md](docs/security.md): the auth layers and what each one stops
- [docs/adversarial-tests.md](docs/adversarial-tests.md): hostile tool calls and policy requests, and the scope-boundary regressions and remaining identity limit
- [docs/cost.md](docs/cost.md): prices, a worked month, and the token trap
- [docs/runbook.md](docs/runbook.md): failure triage and pending live validation/release gates
- [docs/dependency-risk.md](docs/dependency-risk.md): audit findings and bundle reachability evidence
- [docs/local-test-report.md](docs/local-test-report.md): a historical local test run on commit 61ababe (105 tests, synth), not evidence for later changes or deployed enforcement
- [docs/issue-triage.md](docs/issue-triage.md): triage of the open Dependabot PRs (there are no open issues)

## Clean up

```bash
npm run destroy
```

The stack deletes the table, user pool and log groups with it, because they hold sample data only. Change their removal policies before you use real data.

---

Created by [Rahul Ladumor](https://rahulladumor.com) / [InfraTales](https://github.com/InfraTales), under the MIT-0 license. More production-AI-on-AWS work at [rahulladumor.com](https://rahulladumor.com).
