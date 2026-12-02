export interface ZakatInputs {
  cashAmount: number;
  bankAmount: number;
  inventoryAmount: number;
  receivablesAmount: number;
  liabilitiesAmount: number;
  goldPricePerGram: number;
}

export const calculateZakat = (inputs: ZakatInputs) => {
  const amounts = [
    inputs.cashAmount,
    inputs.bankAmount,
    inputs.inventoryAmount,
    inputs.receivablesAmount,
    inputs.liabilitiesAmount,
  ];
  if (amounts.some((amount) => !Number.isFinite(amount) || amount < 0)) {
    throw new Error('يجب أن تكون مبالغ الأصول والالتزامات أرقامًا صحيحة غير سالبة');
  }
  if (!Number.isFinite(inputs.goldPricePerGram) || inputs.goldPricePerGram <= 0) {
    throw new Error('أدخل سعر جرام الذهب لتحديد النصاب');
  }

  const roundMoney = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;
  const grossAssets = roundMoney(
    inputs.cashAmount + inputs.bankAmount + inputs.inventoryAmount + inputs.receivablesAmount,
  );
  const netAssets = roundMoney(Math.max(0, grossAssets - inputs.liabilitiesAmount));
  const nisabAmount = roundMoney(inputs.goldPricePerGram * 85);

  return {
    grossAssets,
    netAssets,
    nisabAmount,
    zakatRate: 0.025,
    zakatAmount: netAssets >= nisabAmount ? roundMoney(netAssets * 0.025) : 0,
  };
};
