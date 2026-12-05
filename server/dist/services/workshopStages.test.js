"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const workshopStages_1 = require("./workshopStages");
(0, node_test_1.default)('repair workflow defines seven validated stages including parts waiting', () => {
    strict_1.default.equal(workshopStages_1.repairTaskStages.length, 7);
    strict_1.default.equal((0, workshopStages_1.isRepairTaskStage)('WAITING_PARTS'), true);
    strict_1.default.equal((0, workshopStages_1.isRepairTaskStage)('UNKNOWN'), false);
});
(0, node_test_1.default)('repair handover requires the invoice balance to be settled to the nearest piastre', () => {
    strict_1.default.equal((0, workshopStages_1.isRepairInvoiceSettled)(0), true);
    strict_1.default.equal((0, workshopStages_1.isRepairInvoiceSettled)(0.004), true);
    strict_1.default.equal((0, workshopStages_1.isRepairInvoiceSettled)(0.01), false);
    strict_1.default.equal((0, workshopStages_1.isRepairInvoiceSettled)(12), false);
    strict_1.default.equal((0, workshopStages_1.isRepairInvoiceSettled)(Number.NaN), false);
});
