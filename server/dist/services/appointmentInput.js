"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasExactlyOneAppointmentReference = exports.normalizeAppointmentManualName = void 0;
const normalizeAppointmentManualName = (value, maxLength) => {
    if (typeof value !== 'string')
        return null;
    const name = value.trim();
    return name.length > 0 && name.length <= maxLength ? name : null;
};
exports.normalizeAppointmentManualName = normalizeAppointmentManualName;
const hasExactlyOneAppointmentReference = (id, manualName) => {
    const hasId = typeof id === 'string' && id.trim().length > 0;
    return hasId !== Boolean(manualName);
};
exports.hasExactlyOneAppointmentReference = hasExactlyOneAppointmentReference;
