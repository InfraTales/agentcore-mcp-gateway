import { isPolicyDenial, readOrder, readSuccessfulCancel } from '../../scripts/smoke-evidence';

const envelope = (body: unknown, isError = false) => ({
  isError,
  content: [{ type: 'text', text: JSON.stringify(body) }],
});
const deny = {
  isError: true,
  content: [{
    type: 'text',
    text: 'AuthorizeActionException - Tool Execution Denied: Tool call not allowed due to policy enforcement [No policy applies to the request (denied by default).]',
  }],
};
const orderId = 'ord-1003';

test('requires documented explicit policy denial, not any tool error', () => {
  expect(isPolicyDenial(deny)).toBe(true);
  expect(isPolicyDenial({ ...deny, isError: false })).toBe(false);
  expect(isPolicyDenial(envelope({ error: { code: 'NOT_FOUND' } }, true))).toBe(false);
  expect(isPolicyDenial({ isError: true, content: [{ type: 'text', text: 'timeout' }] })).toBe(false);
  expect(isPolicyDenial(undefined)).toBe(false);
});

test('reads exact order identity and status, not substring matches', () => {
  expect(readOrder(envelope({ order: { orderId, status: 'OPEN' } }), orderId)).toEqual({ orderId, status: 'OPEN' });
  expect(readOrder(envelope({ order: { orderId: 'ord-1004', status: 'OPEN' } }), orderId)).toBeUndefined();
  expect(readOrder(envelope({ error: 'not OPEN' }), orderId)).toBeUndefined();
  expect(readOrder(envelope({ order: { orderId, status: 'OPEN' } }, true), orderId)).toBeUndefined();
  expect(readOrder({ content: [{ type: 'text', text: 'not JSON' }] }, orderId)).toBeUndefined();
});

test('requires successful fresh cancellation of the expected order', () => {
  const order = { orderId, status: 'CANCELLED' };
  expect(readSuccessfulCancel(envelope({ cancelled: true, order }), orderId)).toBe(true);
  expect(readSuccessfulCancel(envelope({ cancelled: true, alreadyCancelled: true, order }), orderId)).toBe(false);
  expect(readSuccessfulCancel(envelope({ cancelled: true, order: { ...order, status: 'OPEN' } }), orderId)).toBe(false);
  expect(readSuccessfulCancel(envelope({ cancelled: true, order }, true), orderId)).toBe(false);
});
