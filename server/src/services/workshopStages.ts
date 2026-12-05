export const repairTaskStages = [
  'INSPECTION',
  'DIAGNOSIS',
  'APPROVAL',
  'WAITING_PARTS',
  'REPAIR',
  'QUALITY_CHECK',
  'DELIVERY',
] as const;

export const isRepairTaskStage = (value: unknown): value is typeof repairTaskStages[number] =>
  typeof value === 'string' && repairTaskStages.some((stage) => stage === value);

export const isRepairInvoiceSettled = (remainingAmount: unknown): boolean =>
  typeof remainingAmount === 'number'
  && Number.isFinite(remainingAmount)
  && Math.round(remainingAmount * 100) === 0;
