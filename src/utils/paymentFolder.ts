import type { Payment } from "../api/types/payment";

export const PAYMENT_FOLDER_DISPLAY_COMPANY_ID = 58;

export function formatPaymentFolder(payment: Payment): string {
  return payment.paymentFolderName?.trim() ||
    (payment.paymentFolderId == null ? "Без папки" : `Папка №${payment.paymentFolderId}`);
}
