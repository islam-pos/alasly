export const normalizeAppointmentManualName = (value: unknown, maxLength: number): string | null => {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name.length > 0 && name.length <= maxLength ? name : null;
};

export const hasExactlyOneAppointmentReference = (id: unknown, manualName: string | null): boolean => {
  const hasId = typeof id === 'string' && id.trim().length > 0;
  return hasId !== Boolean(manualName);
};
