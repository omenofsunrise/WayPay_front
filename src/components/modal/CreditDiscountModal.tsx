import { useState } from "react";
import styled from "styled-components";
import BaseModal from "./BASE/modalCRUBase";
import CustomInput from "../ui/fields/CustomInput";
import CustomSelect from "../ui/fields/CustomSelect";
import Portal from "../../utils/Portal";
import creditService from "../../api/services/creditService";
import type { Credit, CreditDiscountBasis } from "../../api/types/credit";
import { extractErrorMessage } from "../../api/utils/errorMessage";
import { previewDiscount } from "../../utils/creditDiscount";
import { formatMoney } from "../../utils/formatPrice";

interface Props {
  credit: Credit;
  onClose: () => void;
  onSaved: () => void;
}

const money = (value: number) => formatMoney(String(value / 100));

export default function CreditDiscountModal({ credit, onClose, onSaved }: Props) {
  const [basis, setBasis] = useState<CreditDiscountBasis>(credit.discountBasis ?? "price");
  const [input, setInput] = useState(String(credit.discountAmount ?? ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const { previous, price, amount, total, rest, unchanged, invalid } =
    previewDiscount(credit, basis, input);

  const save = async () => {
    if (saving || invalid || unchanged) return;
    setSaving(true);
    try {
      await creditService.updateDiscount(credit.id, {
        discountBasis: basis,
        discountAmount: amount / 100,
        expectedTotalAmount: credit.totalAmount,
      });
    } catch (err) {
      setError(extractErrorMessage(err, "Не удалось сохранить скидку"));
      setSaving(false);
      return;
    }
    onSaved();
  };

  const close = () => {
    if (!saving) onClose();
  };

  return (
    <Portal>
      <BaseModal
        title={previous ? "Изменить скидку" : "Добавить скидку"}
        width="510px"
        onCancel={close}
        onClose={close}
        isSubmitting={saving}
        isSaveDisabled={!!invalid || unchanged}
        onSave={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Content>
          <Contract>
            Договор № {credit.name || credit.id}
            <strong>{credit.clientFullName}</strong>
          </Contract>
          <Field>
            <span id="discount-basis-label">Вид скидки</span>
            <CustomSelect<CreditDiscountBasis>
              aria-labelledby="discount-basis-label"
              dropdownInPortal
              disabled={saving}
              value={basis}
              onChange={({ target }) => {
                setBasis(target.value);
                setError("");
              }}
              options={[
                { value: "price", label: "От стоимости договора" },
                { value: "markup", label: "От надбавки" },
              ]}
            />
          </Field>
          <Field>
            <label htmlFor="discount-amount">Сумма скидки, ₽</label>
            <CustomInput
              id="discount-amount"
              autoFocus
              inputMode="decimal"
              placeholder="0,00"
              disabled={saving}
              value={input}
              hasError={!!input && !!invalid}
              errorMessage={invalid}
              onChange={({ target }) => {
                if (/^\d*(?:[.,]\d{0,2})?$/.test(target.value)) {
                  setInput(target.value);
                  setError("");
                }
              }}
            />
          </Field>
          <Summary aria-live="polite">
            <dt>Стоимость без скидки</dt>
            <dd>{money(price)}</dd>
            <dt>Итого со скидкой</dt>
            <dd>{invalid ? "—" : money(total)}</dd>
            <dt>Остаток к оплате</dt>
            <dd>{invalid ? "—" : money(rest)}</dd>
          </Summary>
          <Note role={error ? "alert" : "status"}>
            {error || (!invalid && rest === 0
              ? "После сохранения договор будет закрыт."
              : "")}
          </Note>
        </Content>
      </BaseModal>
    </Portal>
  );
}

const Content = styled.div`
  display: grid;
  gap: 16px;
  padding: 20px 30px 0;
  text-align: left;
  font-size: 14px;
  color: #333;

  @media (max-width: 430px) {
    padding: 16px 0 0;
  }
`;

const Contract = styled.div`
  color: #50555c;
  overflow-wrap: anywhere;

  strong {
    display: block;
    margin-top: 4px;
    font-size: 16px;
    color: #007d88;
    font-weight: 500;
  }
`;

const Field = styled.div`
  display: grid;
  gap: 8px;
  font-weight: 500;
`;

const Summary = styled.dl`
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  gap: 10px 12px;
  border-top: 1px solid #d1d5db;
  padding-top: 16px;
  margin: 4px 0 0;

  dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
  }

  dt:last-of-type, dd:last-of-type {
    color: #007d88;
    font-weight: 600;
  }
`;

const Note = styled.div`
  color: #50555c;
  font-size: 13px;
  line-height: 1.4;

  &[role="alert"] {
    color: #dc2626;
  }
`;
