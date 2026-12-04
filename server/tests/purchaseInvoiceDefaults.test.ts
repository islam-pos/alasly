import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Prisma } from '@prisma/client';
import { ensureDefaultPurchaseWarehouse } from '../src/services/purchaseInvoiceDefaults';

test('uses the active main warehouse for purchase invoices', async () => {
  const tx = {
    warehouse: {
      findFirst: async ({ where }: { where: { code?: string } }) =>
        where.code === 'WH-MAIN' ? { id: 'main-warehouse' } : null,
    },
  } as unknown as Prisma.TransactionClient;

  const warehouse = await ensureDefaultPurchaseWarehouse(tx);

  assert.equal(warehouse.id, 'main-warehouse');
});

test('creates a main warehouse when no active warehouse exists', async () => {
  let createdData: Record<string, unknown> | undefined;
  const tx = {
    warehouse: {
      findFirst: async () => null,
      findUnique: async () => null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        createdData = data;
        return { id: 'main-warehouse', ...data };
      },
    },
  } as unknown as Prisma.TransactionClient;

  const warehouse = await ensureDefaultPurchaseWarehouse(tx, 'branch-1');

  assert.equal(warehouse.id, 'main-warehouse');
  assert.deepEqual(createdData, {
    code: 'WH-MAIN',
    name: 'المخزن الرئيسي',
    active: true,
    branchId: 'branch-1',
  });
});
