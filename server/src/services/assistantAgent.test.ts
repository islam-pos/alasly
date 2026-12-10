import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAssistantAgentTools,
  createAssistantAgentReply,
  createProposal,
  validateAssistantAction,
} from './assistantAgent';

test('assistant agent tools expose the six required system actions', () => {
  const declarations = buildAssistantAgentTools();
  assert.deepEqual(declarations.map((tool) => tool.name), [
    'create_or_update_repair_order',
    'manage_inventory',
    'manage_customer',
    'create_invoice_or_payment',
    'get_reports',
    'navigate_or_print',
  ]);
});

test('mutating proposals require confirmation and carry an idempotency key', () => {
  const proposal = createProposal({
    toolName: 'manage_inventory',
    title: 'خصم قطعة من المخزن',
    summary: 'خصم قطعتين',
    data: { itemId: 'item-1', quantity: 2 },
  });
  assert.equal(proposal.requiresConfirmation, true);
  assert.equal(proposal.idempotencyKey.length > 10, true);
  assert.equal(proposal.data.quantity, 2);
});

test('assistant actions are rejected when the role lacks the required permission', () => {
  assert.equal(validateAssistantAction({
    toolName: 'manage_inventory',
    action: 'adjust',
    role: 'cashier',
    permissions: ['pos_access'],
  }), false);
  assert.equal(validateAssistantAction({
    toolName: 'manage_inventory',
    action: 'search',
    role: 'cashier',
    permissions: ['manage_inventory'],
  }), true);
});

test('Gemini function calls are processed and navigation actions are returned', async () => {
  let requestCount = 0;
  let requestBody: Record<string, unknown> = {};
  const result = await createAssistantAgentReply(
    [{ role: 'user', content: 'افتح المخزون' }],
    {
      userId: 'user-1',
      userRole: 'staff',
      permissions: ['manage_inventory'],
      branchId: 'branch-1',
    },
    { apiKey: 'test-key', model: 'gemini-2.5-flash' },
    async (_input, init) => {
      requestCount += 1;
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      if (requestCount === 1) {
        return new Response(JSON.stringify({
          candidates: [{
            content: {
              parts: [{
                functionCall: {
                  name: 'navigate_or_print',
                  args: { action: 'navigate', to: '/warehouses' },
                },
              }],
            },
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'فتحت شاشة المخزون.' }] } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  );

  assert.equal(requestCount, 2);
  assert.equal(requestBody.model, undefined);
  assert.deepEqual(result.navigation, { to: '/warehouses', label: 'فتح الصفحة' });
  assert.equal(result.reply, 'فتحت شاشة المخزون.');
});
