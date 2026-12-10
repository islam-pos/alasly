"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const assistantAgent_1 = require("./assistantAgent");
(0, node_test_1.default)('assistant agent tools expose the six required system actions', () => {
    const declarations = (0, assistantAgent_1.buildAssistantAgentTools)();
    strict_1.default.deepEqual(declarations.map((tool) => tool.name), [
        'create_or_update_repair_order',
        'manage_inventory',
        'manage_customer',
        'create_invoice_or_payment',
        'get_reports',
        'navigate_or_print',
    ]);
});
(0, node_test_1.default)('assistant report tools expose shortage, pricing, customer, supplier, and repair order reports', () => {
    const declarations = (0, assistantAgent_1.buildAssistantAgentTools)();
    const getReports = declarations.find((tool) => tool.name === 'get_reports');
    const repairLookup = declarations.find((tool) => tool.name === 'create_or_update_repair_order');
    const reportEnum = (getReports?.parameters.properties).report.enum;
    strict_1.default.deepEqual(reportEnum, [
        'today_revenue',
        'open_repair_orders',
        'inventory_shortages',
        'pricing_errors',
        'inventory_issues',
        'customer_statement',
        'supplier_statement',
    ]);
    strict_1.default.deepEqual(Object.keys(repairLookup?.parameters.properties || {}), ['action', 'customerId', 'vehicleId', 'orderId', 'orderNumber', 'query', 'currentOdometer', 'fuelLevel', 'customerComplaint', 'intakeNotes', 'status']);
});
(0, node_test_1.default)('pricing issue report identifies zero prices and inconsistent price tiers', () => {
    const report = (0, assistantAgent_1.buildPricingIssueReport)([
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
    strict_1.default.equal(report.zeroPriceCount, 1);
    strict_1.default.equal(report.inconsistentCount, 1);
    strict_1.default.deepEqual(report.items.map((item) => item.sku), ['ZERO-1', 'BAD-2']);
    strict_1.default.match(report.items[0].reasons.join(' '), /سعر البيع صفر/);
    strict_1.default.match(report.items[1].reasons.join(' '), /سعر الشراء/);
});
(0, node_test_1.default)('mutating proposals require confirmation and carry an idempotency key', () => {
    const proposal = (0, assistantAgent_1.createProposal)({
        toolName: 'manage_inventory',
        title: 'خصم قطعة من المخزن',
        summary: 'خصم قطعتين',
        data: { itemId: 'item-1', quantity: 2 },
    });
    strict_1.default.equal(proposal.requiresConfirmation, true);
    strict_1.default.equal(proposal.idempotencyKey.length > 10, true);
    strict_1.default.equal(proposal.data.quantity, 2);
});
(0, node_test_1.default)('assistant actions are rejected when the role lacks the required permission', () => {
    strict_1.default.equal((0, assistantAgent_1.validateAssistantAction)({
        toolName: 'manage_inventory',
        action: 'adjust',
        role: 'cashier',
        permissions: ['pos_access'],
    }), false);
    strict_1.default.equal((0, assistantAgent_1.validateAssistantAction)({
        toolName: 'manage_inventory',
        action: 'search',
        role: 'cashier',
        permissions: ['manage_inventory'],
    }), true);
    strict_1.default.equal((0, assistantAgent_1.validateAssistantAction)({
        toolName: 'get_reports',
        action: 'pricing_errors',
        role: 'cashier',
        permissions: ['manage_inventory'],
    }), true);
    strict_1.default.equal((0, assistantAgent_1.validateAssistantAction)({
        toolName: 'get_reports',
        action: 'customer_statement',
        role: 'staff',
        permissions: ['manage_sales'],
    }), true);
    strict_1.default.equal((0, assistantAgent_1.validateAssistantAction)({
        toolName: 'get_reports',
        action: 'supplier_statement',
        role: 'staff',
        permissions: ['manage_purchases'],
    }), true);
});
(0, node_test_1.default)('general questions are answered by Gemini in conversational Egyptian Arabic', async () => {
    let requestBody = {};
    const result = await (0, assistantAgent_1.createAssistantAgentReply)([{ role: 'user', content: 'ازيك يا مساعد؟' }], { userId: 'user-1', userRole: 'staff', permissions: [] }, { apiKey: 'test-key', model: 'gemini-2.5-flash' }, async (_input, init) => {
        requestBody = JSON.parse(String(init?.body));
        return new Response(JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'أهلاً بيك يا فندم، أنا تمام. أقدر أساعدك إيه النهارده؟' }] } }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    strict_1.default.equal(result.reply, 'أهلاً بيك يا فندم، أنا تمام. أقدر أساعدك إيه النهارده؟');
    const systemInstruction = requestBody.systemInstruction;
    strict_1.default.match(systemInstruction.parts?.[0]?.text || '', /عامية مصرية/);
    strict_1.default.match(systemInstruction.parts?.[0]?.text || '', /أي سؤال عام/);
});
(0, node_test_1.default)('Gemini function calls are processed and navigation actions are returned', async () => {
    let requestCount = 0;
    let requestBody = {};
    const result = await (0, assistantAgent_1.createAssistantAgentReply)([{ role: 'user', content: 'افتح المخزون' }], {
        userId: 'user-1',
        userRole: 'staff',
        permissions: ['manage_inventory'],
        branchId: 'branch-1',
    }, { apiKey: 'test-key', model: 'gemini-2.5-flash' }, async (_input, init) => {
        requestCount += 1;
        requestBody = JSON.parse(String(init?.body));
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
    });
    strict_1.default.equal(requestCount, 2);
    strict_1.default.equal(requestBody.model, undefined);
    strict_1.default.deepEqual(result.navigation, { to: '/warehouses', label: 'فتح الصفحة' });
    strict_1.default.equal(result.reply, 'فتحت شاشة المخزون.');
});
