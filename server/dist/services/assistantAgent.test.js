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
