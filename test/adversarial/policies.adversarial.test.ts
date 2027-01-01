/**
 * Adversarial requests against the real Cedar policies in infra/lib/policies.ts.
 *
 * The policy tests in test/infra check the Cedar text and the CloudFormation
 * template. These evaluate decisions: the same statements, with the gateway ARN
 * filled in, go through the Cedar authorizer (@cedar-policy/cedar-wasm) for
 * requests a hostile or confused caller might send.
 *
 * What this does not prove: AgentCore Policy runs its own engine and builds the
 * principal from the JWT. Here the principal is built by hand the way the AWS
 * docs describe it (the string JWT claims are principal tags), so a difference in how
 * AgentCore maps claims, or in its Cedar version, is outside this test.
 */
import { isAuthorized, type AuthorizationCall } from '@cedar-policy/cedar-wasm/nodejs';
import { ADMIN_TARGET, READ_TARGET, gatewayToolName } from '../../app/src/tools/definitions';
import { POLICIES } from '../../infra/lib/policies';

const GATEWAY_ARN = 'arn:aws:bedrock-agentcore:us-east-1:111122223333:gateway/orders-mcp-test';
const OTHER_GATEWAY_ARN = 'arn:aws:bedrock-agentcore:us-east-1:111122223333:gateway/someone-else';

const OPS_CLIENT_ID = 'ops-client-under-test';
const READER_CLIENT_ID = 'reader-client-under-test';

const staticPolicies = Object.fromEntries(
  POLICIES.map((p) => [p.name, p.statement.split('${GatewayArn}').join(GATEWAY_ARN).split('${OpsClientId}').join(OPS_CLIENT_ID)]),
);

interface Ask {
  tool: string;
  scope?: string;
  clientId?: string | null;
  tokenUse?: string | null;
  principalType?: string;
  gatewayArn?: string;
}

function decide({ tool, scope, clientId = OPS_CLIENT_ID, tokenUse = 'access', principalType = 'AgentCore::OAuthUser', gatewayArn = GATEWAY_ARN }: Ask) {
  // Simulate the signed claim mapping only; these are not real JWTs.
  const principal = { type: principalType, id: clientId ?? 'missing-client' };
  const tags = {
    ...(scope === undefined ? {} : { scope }),
    ...(clientId === null ? {} : { client_id: clientId }),
    ...(tokenUse === null ? {} : { token_use: tokenUse }),
  };
  const call: AuthorizationCall = {
    principal,
    action: { type: 'AgentCore::Action', id: tool },
    resource: { type: 'AgentCore::Gateway', id: gatewayArn },
    context: {},
    policies: { staticPolicies },
    entities: [
      {
        uid: principal,
        attrs: {},
        parents: [],
        tags,
      },
    ],
  };
  const answer = isAuthorized(call);
  if (answer.type !== 'success') throw new Error(JSON.stringify(answer.errors));
  return { decision: answer.response.decision, errors: answer.response.diagnostics.errors };
}

const CANCEL = gatewayToolName(ADMIN_TARGET, 'cancel_order');
const GET = gatewayToolName(READ_TARGET, 'get_order');

describe('Cedar policies under adversarial requests', () => {
  it.each([
    'orders/admin',
    'orders/admin orders/read',
    'orders/read orders/admin',
    'orders/read orders/admin unrelated/read',
  ])('control: the ops client with exact scope membership (%s) may cancel', (scope) => {
    expect(decide({ tool: CANCEL, scope })).toEqual({ decision: 'allow', errors: [] });
  });

  it('control: a read-only token may read', () => {
    expect(decide({ tool: GET, scope: 'orders/read', clientId: READER_CLIENT_ID }).decision).toBe('allow');
  });

  it.each(['orders/read', 'orders/admin', 'orders/read orders/admin'])(
    'control: authenticated ops has shared read entitlement with scope (%s)',
    (scope) => {
      // Ingress accepts at least one of these scopes. The read permit is not
      // a second exact read-scope check. No real JWT is constructed here.
      expect(decide({ tool: GET, scope, clientId: OPS_CLIENT_ID })).toEqual({ decision: 'allow', errors: [] });
    },
  );

  it('a read-only token asking for cancel_order is denied', () => {
    expect(decide({ tool: CANCEL, scope: 'orders/read', clientId: READER_CLIENT_ID }).decision).toBe('deny');
  });

  it('a token with no scope claim is denied without an evaluation error', () => {
    const out = decide({ tool: CANCEL });
    expect(out.decision).toBe('deny');
    // hasTag before getTag: a missing tag is a plain deny, not an error.
    expect(out.errors).toEqual([]);
  });

  it('an empty scope string is denied', () => {
    expect(decide({ tool: CANCEL, scope: '' }).decision).toBe('deny');
  });

  it('a scope that only mentions "admin" without the resource server is denied', () => {
    expect(decide({ tool: CANCEL, scope: 'admin' }).decision).toBe('deny');
  });

  it('a tool the policies never name is denied by default', () => {
    expect(decide({ tool: gatewayToolName(ADMIN_TARGET, 'delete_order'), scope: 'orders/admin' }).decision).toBe('deny');
  });

  it('a read tool requested through the admin target name is denied', () => {
    expect(decide({ tool: gatewayToolName(ADMIN_TARGET, 'get_order'), scope: 'orders/admin' }).decision).toBe('deny');
  });

  it('the same request against a different gateway is denied', () => {
    expect(decide({ tool: CANCEL, scope: 'orders/admin', gatewayArn: OTHER_GATEWAY_ARN }).decision).toBe('deny');
  });

  it('a principal that is not an OAuth user is denied', () => {
    expect(decide({ tool: GET, scope: 'orders/read', principalType: 'AgentCore::IamEntity' }).decision).toBe('deny');
  });

  it.each([
    'orders/administrator',
    'legacy-orders/admin',
    'orders/admin-extra',
    'orders/read orders/administrator',
    'legacy-orders/admin orders/read',
    'orders/read legacy-orders/admin orders/administrator',
    'orders/read,orders/admin',
    'orders/read\torders/admin',
    'orders/ADMIN',
  ])('denies nonmember scope (%s) without an evaluation error', (scope) => {
    expect(decide({ tool: CANCEL, scope })).toEqual({ decision: 'deny', errors: [] });
  });

  it('denies an ops token downscoped to read-only', () => {
    expect(decide({ tool: CANCEL, scope: 'orders/read' })).toEqual({ decision: 'deny', errors: [] });
  });

  it.each([READER_CLIENT_ID, 'other-client', 'legacy-ops-client-under-test', null])(
    'denies a non-ops or missing client_id (%s) even with exact admin scope',
    (clientId) => {
      expect(decide({ tool: CANCEL, scope: 'orders/admin', clientId })).toEqual({ decision: 'deny', errors: [] });
    },
  );

  it.each(['id', '', null])('denies a wrong or missing token_use (%s)', (tokenUse) => {
    expect(decide({ tool: CANCEL, scope: 'orders/admin', tokenUse })).toEqual({ decision: 'deny', errors: [] });
  });

  it('does not route a denied request in a local decision-before-dispatch model', () => {
    const target = jest.fn();
    const route = (request: Ask) => {
      if (decide(request).decision === 'allow') target(request);
    };
    route({ tool: CANCEL, scope: 'orders/administrator' });
    route({ tool: CANCEL, scope: 'orders/admin', clientId: READER_CLIENT_ID });
    expect(target).not.toHaveBeenCalled();
    route({ tool: CANCEL, scope: 'orders/admin' });
    expect(target).toHaveBeenCalledTimes(1);
    // This is a synthetic routing model, not proof of target invocation in AWS.
  });
});
