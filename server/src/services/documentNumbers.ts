import type { Prisma, PrismaClient } from '../lib/prisma-client';

type InvoiceSeries = 'POS' | 'MINV' | 'PINV' | 'QUO' | 'RET' | 'PRET';

let invoiceTransactionQueue: Promise<void> = Promise.resolve();

const getCairoYear = () => Number(
  new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', year: 'numeric' }).format(new Date()),
);

export const withInvoiceTransaction = async <T>(
  prisma: PrismaClient,
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
) => {
  const previous = invoiceTransactionQueue;
  let release: () => void = () => {};
  invoiceTransactionQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await prisma.$transaction(operation);
  } finally {
    release();
  }
};

export const nextInvoiceNumber = async (
  tx: Prisma.TransactionClient,
  series: InvoiceSeries,
  year = getCairoYear(),
) => {
  const key = `${series}-${year}`;
  const prefix = `${series}-${year}-`;
  const suffixStart = prefix.length + 1;
  const pattern = `${prefix}%`;

  if (series === 'PINV') {
    await tx.$executeRaw`
      INSERT INTO "NumberSequence" ("key", "lastValue")
      VALUES (
        ${key},
        COALESCE((
          SELECT MAX(CAST(substr("invoiceNumber", ${suffixStart}) AS INTEGER))
          FROM "PurchaseInvoice"
          WHERE "invoiceNumber" LIKE ${pattern}
        ), 0) + 1
      )
      ON CONFLICT("key") DO UPDATE SET
        "lastValue" = MAX("NumberSequence"."lastValue" + 1, excluded."lastValue")
    `;
  } else if (series === 'PRET') {
    await tx.$executeRaw`
      INSERT INTO "NumberSequence" ("key", "lastValue")
      VALUES (
        ${key},
        COALESCE((
          SELECT MAX(CAST(substr("returnNumber", ${suffixStart}) AS INTEGER))
          FROM "PurchaseReturn"
          WHERE "returnNumber" LIKE ${pattern}
        ), 0) + 1
      )
      ON CONFLICT("key") DO UPDATE SET
        "lastValue" = MAX("NumberSequence"."lastValue" + 1, excluded."lastValue")
    `;
  } else if (series === 'RET') {
    await tx.$executeRaw`
      INSERT INTO "NumberSequence" ("key", "lastValue")
      VALUES (
        ${key},
        COALESCE((
          SELECT MAX(CAST(substr("returnNumber", ${suffixStart}) AS INTEGER))
          FROM "SalesReturn"
          WHERE "returnNumber" LIKE ${pattern}
        ), 0) + 1
      )
      ON CONFLICT("key") DO UPDATE SET
        "lastValue" = MAX("NumberSequence"."lastValue" + 1, excluded."lastValue")
    `;
  } else {
    await tx.$executeRaw`
      INSERT INTO "NumberSequence" ("key", "lastValue")
      VALUES (
        ${key},
        COALESCE((
          SELECT MAX(CAST(substr("invoiceNumber", ${suffixStart}) AS INTEGER))
          FROM "SalesInvoice"
          WHERE "invoiceNumber" LIKE ${pattern}
        ), 0) + 1
      )
      ON CONFLICT("key") DO UPDATE SET
        "lastValue" = MAX("NumberSequence"."lastValue" + 1, excluded."lastValue")
    `;
  }

  const sequence = await tx.numberSequence.findUniqueOrThrow({ where: { key } });
  return `${prefix}${String(sequence.lastValue).padStart(3, '0')}`;
};
