export const OWN_CASH_INVESTOR_NAME = 'Invest_group';

export const isOwnCashInvestorName = (name?: string | null) =>
  name === OWN_CASH_INVESTOR_NAME;

export function shouldHideInvestorInvestment(
  investor?: { isCompany: boolean; balance?: number | null } | null,
  cashAccountingEnabled?: boolean
): boolean {
  return investor?.isCompany === true &&
    (cashAccountingEnabled === false || investor.balance == null);
}
