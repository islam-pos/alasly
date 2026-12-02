export type PosPaymentMethod = 'CASH' | 'CARD' | 'CREDIT' | 'SPLIT';

export type PosPaymentAllocationInput = {
  grandTotal: number;
  paymentMethod: PosPaymentMethod;
  cashPaid?: unknown;
  cardPaid?: unknown;
  bankPaid?: unknown;
};

export type PosPaymentAllocation = {
  cash: number;
  card: number;
  bank: number;
  paid: number;
  remainingAmount: number;
};

const toCents = (value: number) => Math.round((value + Number.EPSILON) * 100);
const fromCents = (value: number) => value / 100;

const parseAmount = (value: unknown) => {
  if (value === undefined || value === null || value === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

export const calculatePosPaymentAllocation = (
  input: PosPaymentAllocationInput,
): PosPaymentAllocation | null => {
  const total = Number(input.grandTotal);
  if (!Number.isFinite(total) || total < 0) return null;

  const totalCents = toCents(total);
  let cashCents = 0;
  let cardCents = 0;
  let bankCents = 0;

  if (input.paymentMethod === 'CASH') {
    cashCents = totalCents;
  } else if (input.paymentMethod === 'CARD') {
    cardCents = totalCents;
  } else if (input.paymentMethod === 'SPLIT') {
    const cash = parseAmount(input.cashPaid);
    const card = parseAmount(input.cardPaid);
    const bank = parseAmount(input.bankPaid);
    if ([cash, card, bank].some((amount) => !Number.isFinite(amount) || amount < 0)) return null;
    cashCents = toCents(cash);
    cardCents = toCents(card);
    bankCents = toCents(bank);
    if (cashCents + cardCents + bankCents > totalCents) return null;
  } else if (input.paymentMethod !== 'CREDIT') {
    return null;
  }

  const paidCents = cashCents + cardCents + bankCents;
  if (paidCents > totalCents) return null;
  return {
    cash: fromCents(cashCents),
    card: fromCents(cardCents),
    bank: fromCents(bankCents),
    paid: fromCents(paidCents),
    remainingAmount: fromCents(totalCents - paidCents),
  };
};
