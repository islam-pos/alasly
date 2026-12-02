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
