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
