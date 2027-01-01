/** Fail-closed evidence checks for the live smoke runner; all values are untrusted response data. */
type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : undefined;
}

function textBlock(result: unknown): string | undefined {
  const content = record(result)?.content;
  if (!Array.isArray(content) || content.length !== 1) return undefined;
  const part = record(content[0]);
  return part?.type === 'text' && typeof part.text === 'string' ? part.text : undefined;
}

/** AgentCore's documented policy-denial result. Unexpected shape cannot pass the negative test. */
export function isPolicyDenial(result: unknown): boolean {
  const text = textBlock(result);
  return record(result)?.isError === true &&
    text === 'AuthorizeActionException - Tool Execution Denied: Tool call not allowed due to policy enforcement [No policy applies to the request (denied by default).]';
}

function successRecord(result: unknown): JsonRecord | undefined {
  const flag = record(result)?.isError;
  if (flag !== undefined && flag !== false) return undefined;
  const text = textBlock(result);
  if (text === undefined) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    const parsed = record(value);
    return parsed && !Object.hasOwn(parsed, 'error') ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function readOrder(result: unknown, orderId: string): JsonRecord | undefined {
  const order = record(successRecord(result)?.order);
  return order?.orderId === orderId && typeof order.status === 'string' ? order : undefined;
}

export function readSuccessfulCancel(result: unknown, orderId: string): boolean {
  const parsed = successRecord(result);
  return parsed?.cancelled === true && parsed.alreadyCancelled !== true && readOrder(result, orderId)?.status === 'CANCELLED';
}
