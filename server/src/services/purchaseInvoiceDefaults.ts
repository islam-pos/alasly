import type { Prisma } from '@prisma/client';

export const ensureDefaultPurchaseWarehouse = async (
  tx: Prisma.TransactionClient,
  branchId?: string | null,
) => {
  const mainWarehouse = await tx.warehouse.findFirst({
    where: { code: 'WH-MAIN', active: true },
  });
  if (mainWarehouse) return mainWarehouse;

  const activeWarehouse = await tx.warehouse.findFirst({
    where: { active: true },
    orderBy: { createdAt: 'asc' },
  });
  if (activeWarehouse) return activeWarehouse;

  const existingMainWarehouse = await tx.warehouse.findUnique({
    where: { code: 'WH-MAIN' },
  });
  if (existingMainWarehouse) {
    return tx.warehouse.update({
      where: { id: existingMainWarehouse.id },
      data: { active: true },
    });
  }

  return tx.warehouse.create({
    data: {
      code: 'WH-MAIN',
      name: 'المخزن الرئيسي',
      active: true,
      ...(branchId ? { branchId } : {}),
    },
  });
};
