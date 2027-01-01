/**
 * Checks a deployed stack end to end: Cognito tokens, the gateway's JWT check,
 * AgentCore Policy, and the Lambda tools. Run `npm run seed` first.
 *
 * Run only against a freshly seeded, disposable ENFORCE stack.
 * Reader and downscoped ops must receive explicit denials with unchanged order
 * state; correctly scoped ops must cancel and an independent read must confirm.
 * The list is advisory; verify no target invocation via correlated AWS logs.
 */
import { CognitoIdentityProviderClient, DescribeUserPoolClientCommand } from '@aws-sdk/client-cognito-identity-provider';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { stackOutputs } from './stack-outputs';
import { isPolicyDenial, readOrder, readSuccessfulCancel } from './smoke-evidence';
import { isDeepStrictEqual } from 'node:util';

const deadline = (ms: number) => AbortSignal.timeout(ms);

async function token(tokenUrl: string, userPoolId: string, clientId: string, scope: string): Promise<string> {
  const cognito = new CognitoIdentityProviderClient({});
  const { UserPoolClient } = await cognito.send(new DescribeUserPoolClientCommand({ UserPoolId: userPoolId, ClientId: clientId }));
  const basic = Buffer.from(`${clientId}:${UserPoolClient!.ClientSecret!}`).toString('base64');
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope }),
    signal: deadline(15_000),
  });
  if (!res.ok) throw new Error(`token request failed: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

async function connect(url: string, bearer: string): Promise<Client> {
  const client = new Client({ name: 'smoke-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${bearer}` } } }));
  return client;
}

function check(ok: boolean, what: string): asserts ok {
  if (!ok) throw new Error(`FAIL  ${what}`);
  console.log(`PASS  ${what}`);
}

async function main() {
  const out = await stackOutputs();
  const url = out.GatewayUrl!.endsWith('/mcp') ? out.GatewayUrl! : `${out.GatewayUrl!.replace(/\/$/, '')}/mcp`;

  const anonymous = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    signal: deadline(15_000),
  });
  check(anonymous.status === 401, `no token is refused (got ${anonymous.status})`);

  const readerToken = await token(out.TokenUrl!, out.UserPoolId!, out.ReaderClientId!, 'orders/read');
  const opsToken = await token(out.TokenUrl!, out.UserPoolId!, out.OpsClientId!, 'orders/read orders/admin');
  const opsReadToken = await token(out.TokenUrl!, out.UserPoolId!, out.OpsClientId!, 'orders/read');

  const reader = await connect(url, readerToken);
  const ops = await connect(url, opsToken);
  const opsRead = await connect(url, opsReadToken);
  try {
    const orderId = 'ord-1003';
    const get = { name: 'orders-read___get_order', arguments: { orderId } };
    const cancel = { name: 'orders-admin___cancel_order', arguments: { orderId, reason: 'smoke test' } };
    const before = readOrder(await reader.callTool(get), orderId);
    check(before?.status === 'OPEN', 'fresh sample order is OPEN before testing');

    const readerTools = (await reader.listTools()).tools.map((t) => t.name);
    check(readerTools.includes(get.name), 'reader agent sees get_order');
    console.log(`OBSERVATION  reader list contains cancel_order: ${readerTools.includes(cancel.name)} (advisory only)`);

    for (const [name, caller] of [['reader', reader], ['downscoped ops', opsRead]] as const) {
      // A timeout or unrelated MCP error is inconclusive, not proof of denial.
      const denied = await caller.callTool(cancel);
      check(isPolicyDenial(denied), `${name} receives an explicit policy denial`);
      const after = readOrder(await reader.callTool(get), orderId);
      check(after?.status === 'OPEN' && isDeepStrictEqual(after, before), `${name} denial leaves the order unchanged`);
    }

    const opsTools = (await ops.listTools()).tools.map((t) => t.name);
    check(opsTools.includes(cancel.name), 'ops agent sees cancel_order');
    check(readSuccessfulCancel(await ops.callTool(cancel), orderId), 'ops agent can cancel a fresh OPEN order');
    check(readOrder(await reader.callTool(get), orderId)?.status === 'CANCELLED', 'independent read confirms CANCELLED');
    console.log('REMAINING CHECK  Correlate gateway and admin target logs to confirm no denied target calls.');
  } finally {
    await Promise.all([reader.close(), ops.close(), opsRead.close()]);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
