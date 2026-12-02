"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isRepairTaskStage = exports.repairTaskStages = void 0;
exports.repairTaskStages = [
    'INSPECTION',
    'DIAGNOSIS',
    'APPROVAL',
    'WAITING_PARTS',
    'REPAIR',
    'QUALITY_CHECK',
    'DELIVERY',
];
const isRepairTaskStage = (value) => typeof value === 'string' && exports.repairTaskStages.some((stage) => stage === value);
exports.isRepairTaskStage = isRepairTaskStage;
