const roundMoney = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;

export const calculatePayrollTotals = ({
  basicSalary,
  commissions,
  bonuses,
  deductions,
}: {
  basicSalary: number;
  commissions: number;
  bonuses: number;
  deductions: number;
}) => {
  const amounts = [basicSalary, commissions, bonuses, deductions];
  if (amounts.some((amount) => !Number.isFinite(amount) || amount < 0)) {
    throw new Error('مبالغ مسير الرواتب غير صالحة');
  }

  const roundedBasicSalary = roundMoney(basicSalary);
  const roundedCommissions = roundMoney(commissions);
  const roundedBonuses = roundMoney(bonuses);
  const roundedDeductions = roundMoney(deductions);
  const grossSalary = roundMoney(roundedBasicSalary + roundedCommissions + roundedBonuses);
  if (roundedDeductions > grossSalary) {
    throw new Error('إجمالي الخصومات يتجاوز إجمالي استحقاق الموظف');
  }

  return {
    basicSalary: roundedBasicSalary,
    commissions: roundedCommissions,
    bonuses: roundedBonuses,
    deductions: roundedDeductions,
    netSalary: roundMoney(grossSalary - roundedDeductions),
  };
};
