"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const appointmentInput_1 = require("./appointmentInput");
(0, node_test_1.default)('appointment references accept either an existing record or a bounded manual name', () => {
    const name = (0, appointmentInput_1.normalizeAppointmentManualName)('  Ahmed  ', 120);
    strict_1.default.equal(name, 'Ahmed');
    strict_1.default.equal((0, appointmentInput_1.hasExactlyOneAppointmentReference)(null, name), true);
    strict_1.default.equal((0, appointmentInput_1.hasExactlyOneAppointmentReference)('customer-id', null), true);
});
(0, node_test_1.default)('appointment references reject missing, duplicate, and invalid manual names', () => {
    strict_1.default.equal((0, appointmentInput_1.normalizeAppointmentManualName)('   ', 120), null);
    strict_1.default.equal((0, appointmentInput_1.normalizeAppointmentManualName)('x'.repeat(121), 120), null);
    strict_1.default.equal((0, appointmentInput_1.hasExactlyOneAppointmentReference)(null, null), false);
    strict_1.default.equal((0, appointmentInput_1.hasExactlyOneAppointmentReference)('customer-id', 'Ahmed'), false);
});
