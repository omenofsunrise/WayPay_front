import type { PaginatedResponse } from "../api/types/common";
import type { InvestorPool } from "../api/types/investorPool";

export const hidesInvestorSection = (companyId?: number) => companyId === 58;

export function getOnlyPool(result: PaginatedResponse<InvestorPool> | null) {
  return result?.totalCount === 1 && result.items.length === 1
    ? result.items[0]
    : null;
}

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
