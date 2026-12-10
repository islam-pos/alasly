import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPricingIssueReport,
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

test('assistant report tools expose shortage, pricing, customer, supplier, and repair order reports', () => {
  const declarations = buildAssistantAgentTools();
  const getReports = declarations.find((tool) => tool.name === 'get_reports');
  const repairLookup = declarations.find((tool) => tool.name === 'create_or_update_repair_order');
  const reportEnum = (getReports?.parameters.properties as Record<string, { enum?: string[] }>).report.enum;
  assert.deepEqual(reportEnum, [
    'today_revenue',
    'open_repair_orders',
    'inventory_shortages',
    'pricing_errors',
    'inventory_issues',
    'customer_statement',
    'supplier_statement',
  ]);
  assert.deepEqual(
    Object.keys((repairLookup?.parameters.properties as Record<string, unknown>) || {}),
    ['action', 'customerId', 'vehicleId', 'orderId', 'orderNumber', 'query', 'currentOdometer', 'fuelLevel', 'customerComplaint', 'intakeNotes', 'status'],
  );
});

test('pricing issue report identifies zero prices and inconsistent price tiers', () => {
  const report = buildPricingIssueReport([
    {
      id: 'item-1',
      sku: 'ZERO-1',
      name: 'فلتر زيت',
      sellPrice: 0,
      specialSellPrice: 0,
      wholesaleSellPrice: 0,
      workshopSellPrice: 0,
      purchasePrice: 50,
      avgCost: 45,
    },
    {
      id: 'item-2',
      sku: 'BAD-2',
      name: 'طقم فرامل',
      sellPrice: 100,
      specialSellPrice: 120,
      wholesaleSellPrice: 90,
      workshopSellPrice: 80,
      purchasePrice: 130,
      avgCost: 125,
    },
  ]);
  assert.equal(report.zeroPriceCount, 1);
  assert.equal(report.inconsistentCount, 1);
  assert.deepEqual(report.items.map((item) => item.sku), ['ZERO-1', 'BAD-2']);
  assert.match(report.items[0].reasons.join(' '), /سعر البيع صفر/);
  assert.match(report.items[1].reasons.join(' '), /سعر الشراء/);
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
  assert.equal(validateAssistantAction({
    toolName: 'get_reports',
    action: 'pricing_errors',
    role: 'cashier',
    permissions: ['manage_inventory'],
  }), true);
  assert.equal(validateAssistantAction({
    toolName: 'get_reports',
    action: 'customer_statement',
    role: 'staff',
    permissions: ['manage_sales'],
  }), true);
  assert.equal(validateAssistantAction({
    toolName: 'get_reports',
    action: 'supplier_statement',
    role: 'staff',
    permissions: ['manage_purchases'],
  }), true);
});

test('general questions are answered by Gemini in conversational Egyptian Arabic', async () => {
  let requestBody: Record<string, unknown> = {};
  const result = await createAssistantAgentReply(
    [{ role: 'user', content: 'ازيك يا مساعد؟' }],
    { userId: 'user-1', userRole: 'staff', permissions: [] },
    { apiKey: 'test-key', model: 'gemini-2.5-flash' },
    async (_input, init) => {
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'أهلاً بيك يا فندم، أنا تمام. أقدر أساعدك إيه النهارده؟' }] } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  );
  assert.equal(result.reply, 'أهلاً بيك يا فندم، أنا تمام. أقدر أساعدك إيه النهارده؟');
  const systemInstruction = requestBody.systemInstruction as { parts?: Array<{ text?: string }> };
  assert.match(systemInstruction.parts?.[0]?.text || '', /عامية مصرية/);
  assert.match(systemInstruction.parts?.[0]?.text || '', /أي سؤال عام/);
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
