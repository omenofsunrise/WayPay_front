import { useState } from "react";
import styled from "styled-components";
import BaseModal from "./BASE/modalCRUBase";
import CustomInput from "../ui/fields/CustomInput";
import Portal from "../../utils/Portal";
import { formatDate } from "../../utils/dateFormatter";
import { useAuth } from "../../сontext/AuthContext";
import paymentService from "../../api/services/paymentService";
import type { Payment } from "../../api/types/payment";
import { extractErrorMessage } from "../../api/utils/errorMessage";

export function usePaymentEditor(
  rows: unknown[][],
  payments: Payment[] | undefined,
  refresh: () => void
) {
  const { authInfo, denyPermission, hasRole } = useAuth();
  const [selected, setSelected] = useState<Payment | null>(null);
  const enabled =
    authInfo?.employee.companyId === 191 &&
    denyPermission("FORBID_CREATING_PAYMENTS") &&
    denyPermission("FORBID_DELETING_PAYMENTS");

  const editablePayment = (row: unknown[]) => {
    const payment = payments?.[rows.indexOf(row)];
    if (!enabled || !payment || payment.isFirstPayment) return null;
    if (payment.accepted && !hasRole(["директор", "суперадмин"])) return null;
    return payment;
  };

  return {
    action: {
      label: "Редактировать",
      color: "#007D88",
      shouldShow: (row: unknown[]) => !!editablePayment(row),
      action: (row: unknown[]) => setSelected(editablePayment(row)),
    },
    modal: enabled && selected && (
      <EditPaymentModal
        key={selected.id}
        payment={selected}
        onClose={() => setSelected(null)}
        onSaved={() => {
          setSelected(null);
          refresh();
        }}
      />
    ),
  };
}

interface Props {
  payment: Payment;
  onClose: () => void;
  onSaved: () => void;
}

function EditPaymentModal({ payment, onClose, onSaved }: Props) {
  const initialDate = formatDate(payment.paymentDate).split("-").reverse().join("-");
  const [date, setDate] = useState(initialDate);
  const [amount, setAmount] = useState(String(payment.paymentAmount));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const value = Number(amount.replace(",", "."));
  const valid = value > 0 && value < 1e13 && /^\d+([.,]\d{1,2})?$/.test(amount);
  const unchanged = date === initialDate && value === payment.paymentAmount;
  const disabled = !valid || !date || unchanged || saving;
  const close = () => {
    if (!saving) onClose();
  };

  const save = async () => {
    if (disabled) return;
    setSaving(true);
    setError("");
    try {
      await paymentService.updatePayment(payment.id, {
        paymentAmount: value,
        paymentDate: date === initialDate ? undefined : date,
      });
    } catch (err) {
      setError(extractErrorMessage(err, "Не удалось изменить платёж"));
      setSaving(false);
      return;
    }
    onSaved();
  };

  return (
    <Portal>
      <BaseModal
        mode="edit"
        title="Редактировать платёж"
        width="460px"
        onClose={close}
        onCancel={close}
        isSubmitting={saving}
        isSaveDisabled={disabled}
        onSave={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Fields>
          <strong>Договор № {payment.creditId} · {payment.clientFullName}</strong>
          <label>
            Сумма платежа, ₽
            <CustomInput
              autoFocus
              inputMode="decimal"
              disabled={saving}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              hasError={!valid}
              errorMessage="Введите положительную сумму с точностью до копеек"
            />
          </label>
          <label>
            Дата платежа
            <CustomInput type="date" disabled={saving} value={date}
              onChange={(event) => setDate(event.target.value)} />
          </label>
          {error && <span role="alert">{error}</span>}
        </Fields>
      </BaseModal>
    </Portal>
  );
}

const Fields = styled.div`
  display: grid;
  gap: 18px;
  label { display: grid; gap: 6px; }
  [role="alert"] { color: #b91c1c; }
`;
