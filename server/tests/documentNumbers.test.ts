import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Prisma } from '../src/lib/prisma-client';
import { nextInvoiceNumber } from '../src/services/documentNumbers';

const createTransaction = (lastValue: number) => {
  let executedSql = '';
  let queryValues: unknown[] = [];
  const tx = {
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      executedSql = Array.from(strings).join('?');
      queryValues = values;
      return 1;
    },
    numberSequence: {
      findUniqueOrThrow: async () => ({ lastValue }),
    },
  } as unknown as Prisma.TransactionClient;

  return {
    tx,
    getExecutedSql: () => executedSql,
    getQueryValues: () => queryValues,
  };
};

test('allocates independent yearly document series with three-digit minimum formatting', async () => {
  for (const series of ['POS', 'MINV', 'PINV', 'QUO', 'RET', 'PRET'] as const) {
    const mock = createTransaction(1);
    const numberPrefix = series === 'RET' ? 'RET' : series;
    assert.equal(await nextInvoiceNumber(mock.tx, series, 2027), `${numberPrefix}-2027-001`);

    const query = mock.getExecutedSql();
    const expectedTable = series === 'PINV'
      ? '"PurchaseInvoice"'
      : series === 'PRET'
        ? '"PurchaseReturn"'
        : series === 'RET'
          ? '"SalesReturn"'
          : '"SalesInvoice"';
    assert.ok(query.includes(expectedTable));
    assert.ok(query.includes('MAX("NumberSequence"."lastValue" + 1, excluded."lastValue")'));
    assert.ok(mock.getQueryValues().includes(`${series}-2027`));
    assert.ok(mock.getQueryValues().includes(`${numberPrefix}-2027-%`));
  }
});

test('starts a new sequence for the next year', async () => {
  const thisYear = createTransaction(12);
  const nextYear = createTransaction(1);

  assert.equal(await nextInvoiceNumber(thisYear.tx, 'RET', 2027), 'RET-2027-012');
  assert.equal(await nextInvoiceNumber(nextYear.tx, 'RET', 2028), 'RET-2028-001');
  assert.ok(thisYear.getQueryValues().includes('RET-2027'));
  assert.ok(nextYear.getQueryValues().includes('RET-2028'));
});
