/**
 * AgentCore Policy statements (Cedar), as Fn::Sub templates.
 *
 * Rules worth knowing before you edit these:
 * - The engine denies by default. A tool call goes through only when a permit
 *   matches and no forbid does. An engine with no policies blocks every call.
 * - Naming a specific action requires naming a specific gateway ARN, so each
 *   statement carries `${GatewayArn}`, filled in by CloudFormation.
 * - The action name is the gateway tool name: `<target>___<tool>`.
 * - The signed OAuth claims used here are string tags on the principal. Check
 *   `hasTag` before `getTag`: a missing tag would error. Cedar skips erroneous
 *   policies. An errored permit grants nothing; another permit may still match,
 *   and an errored forbid is not a guaranteed deny.
 * - The scope tag is a space-separated OAuth scope string, not a Cedar set.
 *   Match complete tokens at either end, between spaces, or as the whole string.
 * - Bind the destructive action to the exact signed client_id of the ops client.
 *   A scope supplied by the model/tool input is never a trusted permission.
 */
import { ADMIN_TARGET, cancelOrder, gatewayToolName, READ_TARGET, READ_TOOLS } from '../../app/src/tools/definitions';

export const ADMIN_SCOPE = 'orders/admin';
export const READ_SCOPE = 'orders/read';

export interface PolicyTemplate {
  name: string;
  description: string;
  /** Cedar text with deployment placeholders for Fn::Sub. */
  statement: string;
}

const readActions = READ_TOOLS.map((t) => `AgentCore::Action::"${gatewayToolName(READ_TARGET, t.name)}"`).join(',\n    ');

export const POLICIES: readonly PolicyTemplate[] = [
  {
    name: 'allow_read_tools',
    description: 'Both dedicated clients accepted by gateway authentication may use the read-only order tools.',
    statement: `permit(
  principal is AgentCore::OAuthUser,
  action in [
    ${readActions}
  ],
  resource == AgentCore::Gateway::"\${GatewayArn}"
);`,
  },
  {
    name: 'allow_cancel_for_admin_scope',
    description: `Only the ops client with exact ${ADMIN_SCOPE} scope may cancel orders.`,
    statement: `permit(
  principal is AgentCore::OAuthUser,
  action == AgentCore::Action::"${gatewayToolName(ADMIN_TARGET, cancelOrder.name)}",
  resource == AgentCore::Gateway::"\${GatewayArn}"
)
when {
  principal.hasTag("client_id") &&
  principal.getTag("client_id") == "\${OpsClientId}" &&
  principal.hasTag("token_use") &&
  principal.getTag("token_use") == "access" &&
  principal.hasTag("scope") &&
  (
    principal.getTag("scope") == "${ADMIN_SCOPE}" ||
    principal.getTag("scope") like "${ADMIN_SCOPE} *" ||
    principal.getTag("scope") like "* ${ADMIN_SCOPE}" ||
    principal.getTag("scope") like "* ${ADMIN_SCOPE} *"
  )
};`,
  },
];
