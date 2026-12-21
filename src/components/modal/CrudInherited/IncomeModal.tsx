import { OperationFields } from "../OperationFields";
import { useOperationDate } from "../useOperationDate";
import React from 'react';
import BaseModal from '../BASE/modalCRUBase';
import CustomInput from '../../ui/fields/CustomInput';
import CustomSelect from '../../ui/fields/CustomSelect';
import EntitySelectContainer from '../../ui/Layouts/EntitySelectContainer';
import { ProgressBar } from '../../ui/ProgressBar';
import { PayoutSource } from '../../../api/types/budget';
import styled from 'styled-components';

interface Investor {
  id: number;
  nickname: string;
  fullName: string;
  phoneNumber: string;
  investorPie: number;
  investmentAmount: number;
  balance: number;
  isCompany: boolean;
}

interface SelectedEntity {
  id: number;
  type: 'investor' | 'pool';
  nickname?: string;
  name?: string;
  fullName?: string;
  phoneNumber?: string;
  balance?: number;
  currentIncome?: number;
  investmentAmount?: number;
  isCompany?: boolean;
  investorPie?: number;
  pie?: number;
  companyCurrentIncome?: number;
  selfCurrentIncome?: number;
}

interface IncomeModalProps {
  show: boolean;
  onClose: () => void;
  onSave: (date?: string) => void;
  newIncome: {
    amount: string;
    comment: string;
    investorId: string;
    investorPoolId: string;
    companyShare: number;
    payoutSource: PayoutSource;
  };
  setNewIncome: React.Dispatch<React.SetStateAction<{
    amount: string;
    comment: string;
    investorId: string;
    investorPoolId: string;
    companyShare: number;
    payoutSource: PayoutSource;
  }>>;
  selectedEntity: SelectedEntity | null;
  onEntitySelect: () => void;
  onEntityClear: () => void;
}

const payoutSourceOptions = [
  { value: String(PayoutSource.Income), label: 'Доход' },
  { value: String(PayoutSource.Investment), label: 'Инвестиция' },
];

// Отрицательные суммы не допускаются — приводим к 0
const normalizeAmount = (raw: string): string => {
  if (!raw) return '';
  const trimmed = raw.trim();
  const parsed = parseInt(trimmed, 10);
  if (trimmed.startsWith('-') || (!Number.isNaN(parsed) && parsed < 0)) {
    return '0';
  }
  return raw;
};

// Отрицательные лимиты/балансы приводим к 0
const nonNegative = (value: number | undefined | null): number | undefined => {
  if (value === undefined || value === null) return undefined;
  return value < 0 ? 0 : value;
};

const IncomeModal: React.FC<IncomeModalProps> = ({
  show,
  onClose,
  onSave,
  newIncome,
  setNewIncome,
  selectedEntity,
  onEntitySelect,
  onEntityClear,
}) => {
  const [displayAmount, setDisplayAmount] = React.useState('');
  const [companyPercentage, setCompanyPercentage] = React.useState('100');
  const [investorPercentage, setInvestorPercentage] = React.useState('0');

  const isInvestor = selectedEntity?.type === 'investor';
  const isPool = selectedEntity?.type === 'pool';

  // Пул всегда работает через «Доход» — принудительно выставляем источник
  React.useEffect(() => {
    if (isPool && newIncome.payoutSource !== PayoutSource.Income) {
      setNewIncome(prev => ({ ...prev, payoutSource: PayoutSource.Income }));
    }
  }, [isPool, newIncome.payoutSource, setNewIncome]);

  React.useEffect(() => {
    if (show) {
      // Отрицательное значение прихода приводим к 0
      const normalized = normalizeAmount(newIncome.amount);
      if (normalized !== newIncome.amount) {
        setNewIncome(prev => ({ ...prev, amount: normalized }));
      }

      const numericValue = normalized.replace(/\D/g, '');
      if (numericValue) {
        const formatted = new Intl.NumberFormat('ru-RU').format(parseInt(numericValue, 10));
        setDisplayAmount(formatted);
      } else {
        setDisplayAmount('');
      }

      if (selectedEntity?.type === 'investor' && !selectedEntity.isCompany) {
        setCompanyPercentage(newIncome.companyShare.toString());
        setInvestorPercentage((100 - newIncome.companyShare).toString());
      } else {
        setCompanyPercentage('100');
        setInvestorPercentage('0');
        setNewIncome(prev => ({ ...prev, companyShare: 100 }));
      }
    } else {
      setDisplayAmount('');
      setCompanyPercentage('100');
      setInvestorPercentage('0');
    }
  }, [show, newIncome.amount, newIncome.companyShare, selectedEntity]);

  const getIncomeSourceBalance = (
    entity: SelectedEntity | null,
    companyShare: number,
  ): number | undefined => {
    if (!entity) return undefined;
    if (entity.isCompany) return entity.currentIncome;

    const safeCompanyShare = Math.max(0, Math.min(100, companyShare));
    const investorShare = 100 - safeCompanyShare;

    const selfCurrentIncome = nonNegative(entity.selfCurrentIncome);
    const companyCurrentIncome = nonNegative(entity.companyCurrentIncome);

    // Обратная совместимость: если разбивки по доходам нет — используем общий currentIncome
    if (selfCurrentIncome === undefined && companyCurrentIncome === undefined) {
      return entity.currentIncome;
    }

    // Сколько максимум можно распределить, чтобы лимиты обеих сторон не были превышены:
    //   X * companyShare/100  <= companyCurrentIncome
    //   X * investorShare/100 <= selfCurrentIncome
    const limits: number[] = [];

    if (safeCompanyShare > 0) {
      limits.push(((companyCurrentIncome ?? 0) * 100) / safeCompanyShare);
    }
    if (investorShare > 0) {
      limits.push(((selfCurrentIncome ?? 0) * 100) / investorShare);
    }

    if (limits.length === 0) return 0;
    return Math.floor(Math.min(...limits));
  };

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;

    // Явно введённый минус — записываем 0
    if (value.trim().startsWith('-')) {
      setNewIncome(prev => ({ ...prev, amount: '0' }));
      setDisplayAmount('0');
      return;
    }

    const cleanedValue = value.replace(/[^\d,.]/g, '');
    const numericValue = cleanedValue.replace(/[.,]/g, '');

    // Отрицательное значение (например, из вставки) — записываем 0
    const parsed = parseInt(numericValue, 10);
    if (!Number.isNaN(parsed) && parsed < 0) {
      setNewIncome(prev => ({ ...prev, amount: '0' }));
      setDisplayAmount('0');
      return;
    }

    setNewIncome(prev => ({ ...prev, amount: numericValue }));

    if (numericValue) {
      const formatted = new Intl.NumberFormat('ru-RU').format(parseInt(numericValue, 10));
      setDisplayAmount(formatted);
    } else {
      setDisplayAmount('');
    }
  };

  const handleCompanyPercentageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (selectedEntity?.type !== 'investor' || selectedEntity.isCompany) return;
    const value = e.target.value.replace(/[^0-9]/g, '');
    if (value === '' || (parseInt(value) >= 0 && parseInt(value) <= 100)) {
      setCompanyPercentage(value);
      if (value !== '') {
        const companyPercent = parseInt(value);
        const investorPercent = 100 - companyPercent;
        setInvestorPercentage(investorPercent.toString());
        setNewIncome(prev => ({ ...prev, companyShare: companyPercent }));
      }
    }
  };

  const handleInvestorPercentageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (selectedEntity?.type !== 'investor' || selectedEntity.isCompany) return;
    const value = e.target.value.replace(/[^0-9]/g, '');
    if (value === '' || (parseInt(value) >= 0 && parseInt(value) <= 100)) {
      setInvestorPercentage(value);
      if (value !== '') {
        const investorPercent = parseInt(value);
        const companyPercent = 100 - investorPercent;
        setCompanyPercentage(companyPercent.toString());
        setNewIncome(prev => ({ ...prev, companyShare: companyPercent }));
      }
    }
  };

  const handleProgressChange = (percentage: number) => {
    if (selectedEntity?.type !== 'investor' || selectedEntity.isCompany) return;
    setCompanyPercentage(percentage.toString());
    setInvestorPercentage((100 - percentage).toString());
    setNewIncome(prev => ({ ...prev, companyShare: percentage }));
  };

  const totalBalance = nonNegative(selectedEntity?.balance);

  const rawSourceBalance = isInvestor
    ? newIncome.payoutSource === PayoutSource.Investment
      ? selectedEntity?.investmentAmount ?? selectedEntity?.balance
      : getIncomeSourceBalance(selectedEntity, newIncome.companyShare ?? 100)
    : undefined;

  const sourceBalance = nonNegative(rawSourceBalance);

  const maxAvailable =
    isInvestor && totalBalance !== undefined
      ? Math.min(totalBalance, sourceBalance ?? totalBalance)
      : undefined;

  // Отрицательные суммы приводим к 0
  const amountNumber = Math.max(0, parseInt(newIncome.amount, 10) || 0);
  const isAmountExceedingBalance =
    maxAvailable !== undefined && amountNumber > maxAvailable;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (operation.invalid) return;

    if (!newIncome.amount || (!newIncome.investorId && !newIncome.investorPoolId)) {
      alert('Пожалуйста, заполните все обязательные поля');
      return;
    }

    if (isInvestor && maxAvailable !== undefined && amountNumber > maxAvailable) {
      alert(
        `Нельзя вывести больше доступного лимита. Доступно: ${new Intl.NumberFormat('ru-RU').format(maxAvailable)} руб.`
      );
      return;
    }

    try {
      await onSave(operation.iso);
    } catch (error) {
      console.error('Ошибка при сохранении:', error);
    }
  };

  const getEntityDisplayName = () => {
    if (!selectedEntity) return '';
    if (selectedEntity.type === 'investor') {
      return selectedEntity.nickname || selectedEntity.fullName || '';
    }
    return selectedEntity.name || '';
  };

  const getEntityTypeLabel = () => {
    if (!selectedEntity) return '';
    return selectedEntity.type === 'investor' ? 'Инвестор' : 'Пул';
  };

  const showDistributionSection =
    selectedEntity?.type === 'investor' && !selectedEntity.isCompany;

  const sourceLabel =
    newIncome.payoutSource === PayoutSource.Investment ? 'инвестиция' : 'доход';

  const operation = useOperationDate(show, "Дата операции");
  if (!show) return null;

  return (
    <>
      <BaseModal
        title="Добавить приход"
        onClose={onClose}
        onCancel={onClose}
        onSave={handleSave}
        isSaveDisabled={operation.invalid || !newIncome.amount || !selectedEntity || isAmountExceedingBalance}
      >
        <OperationFields $padded>
          {operation.field}
          {/* Поле источника выплаты показываем только после выбора инвестора (не пула) */}
          {isInvestor && (

            <CustomSelect
              placeholder="Источник выплаты"
              value={String(newIncome.payoutSource ?? PayoutSource.Income)}
              onChange={(e) =>
                setNewIncome((prev) => ({
                  ...prev,
                  payoutSource: Number(e.target.value) as PayoutSource,
                }))
              }
              options={payoutSourceOptions}
            />
          )}

          <div>
            <CustomInput
              type="text"
              value={displayAmount}
              onChange={handleAmountChange}
              placeholder="Введите сумму"
              inputType="text"
              required
              hasError={isAmountExceedingBalance}
            />

            {isInvestor && maxAvailable !== undefined && (
              <BalanceInfo>
                <BalanceLabel>
                  Доступно для вывода ({sourceLabel}):
                </BalanceLabel>
                <BalanceAmount>
                  {new Intl.NumberFormat('ru-RU').format(maxAvailable)} руб.
                </BalanceAmount>
                {isAmountExceedingBalance && (
                  <BalanceError>
                    Превышен лимит на{' '}
                    {new Intl.NumberFormat('ru-RU').format(amountNumber - maxAvailable)} руб.
                  </BalanceError>
                )}
                {totalBalance !== undefined &&
                  sourceBalance !== undefined &&
                  sourceBalance !== totalBalance && (
                    <></>
                  )}
              </BalanceInfo>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <EntitySelectContainer
              mode="create"
              primaryValue={getEntityDisplayName()}
              secondaryValue={selectedEntity ? `${getEntityTypeLabel()}` : ''}
              placeholder="Выберите инвестора или пул"
              onSelect={onEntitySelect}
              onClear={onEntityClear}
            />
          </div>

          {showDistributionSection && (
            <PercentageSection>
              <PercentageTitle>Распределение дохода</PercentageTitle>
              <PercentageSubtitle>
                Укажите, как распределить сумму между компанией и инвестором
              </PercentageSubtitle>

              <PercentageInputsContainer>
                <PercentageInputGroup>
                  <PercentageLabel>Компания (%)</PercentageLabel>
                  <CustomInput
                    type="text"
                    value={companyPercentage}
                    onChange={handleCompanyPercentageChange}
                    placeholder="0"
                    inputType="text"
                    suffix="%"
                  />
                  <PercentageAmount>
                    {amountNumber > 0 ? (
                      <>{formatMoney(Math.round(amountNumber * parseInt(companyPercentage) / 100))} руб.</>
                    ) : '—'}
                  </PercentageAmount>
                </PercentageInputGroup>

                <PercentageInputGroup>
                  <PercentageLabel>Инвестор (%)</PercentageLabel>
                  <CustomInput
                    type="text"
                    value={investorPercentage}
                    onChange={handleInvestorPercentageChange}
                    placeholder="0"
                    inputType="text"
                    suffix="%"
                  />
                  <PercentageAmount>
                    {amountNumber > 0 ? (
                      <>{formatMoney(Math.round(amountNumber * parseInt(investorPercentage) / 100))} руб.</>
                    ) : '—'}
                  </PercentageAmount>
                </PercentageInputGroup>
              </PercentageInputsContainer>

              <ProgressBarContainer>
                <ProgressBarLabels>
                  <ProgressBarLabel>
                    <ColorSquare color="company" />
                    Компания: {companyPercentage}%
                  </ProgressBarLabel>
                  <ProgressBarLabel>
                    <ColorSquare color="investor" />
                    Инвестор: {investorPercentage}%
                  </ProgressBarLabel>
                </ProgressBarLabels>

                <ProgressBar
                  percentage={parseInt(companyPercentage) || 0}
                  onChange={handleProgressChange}
                  draggable={true}
                  colors={{
                    primary: '#007D88',
                    secondary: '#25CBA1',
                  }}
                />
              </ProgressBarContainer>
            </PercentageSection>
          )}

          <CustomInput
            type="text"
              value={newIncome.comment}
            onChange={(e) =>
              setNewIncome({ ...newIncome, comment: e.target.value })
            }
            placeholder="Введите комментарий"
          />
        </OperationFields>
      </BaseModal>
    </>
  );
};

const formatMoney = (amount: string | number) => {
  const num = typeof amount === 'number' ? amount : parseInt(amount) || 0;
  return new Intl.NumberFormat('ru-RU').format(num);
};

const PercentageSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px;
  background: #f8f9fa;
  border-radius: 8px;
  border: 1px solid #e9ecef;
`;

const PercentageTitle = styled.h3`
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: #333;
  text-align: center;
`;

const PercentageSubtitle = styled.p`
  margin: 0;
  font-size: 14px;
  color: #666;
  text-align: center;
`;

const PercentageInputsContainer = styled.div`
  display: flex;
  gap: 16px;
  justify-content: space-between;

  @media (max-width: 480px) {
    flex-direction: column;
    gap: 12px;
  }
`;

const PercentageInputGroup = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const PercentageLabel = styled.label`
  font-size: 14px;
  font-weight: 500;
  color: #555;
  text-align: center;
`;

const PercentageAmount = styled.div`
  font-size: 12px;
  color: #666;
  text-align: center;
  min-height: 16px;
`;

const ProgressBarContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const ProgressBarLabels = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
`;

const ProgressBarLabel = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: #666;
`;

const ColorSquare = styled.div<{ color: 'company' | 'investor' }>`
  width: 12px;
  height: 12px;
  border-radius: 2px;
  background-color: ${props =>
    props.color === 'company' ? '#007D88' : '#25CBA1'};
`;

const TotalAmountInfo = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 12px;
  border-top: 1px solid #e9ecef;
  margin-top: 8px;
`;

const TotalLabel = styled.div`
  font-size: 14px;
  font-weight: 500;
  color: #333;
`;

const TotalAmount = styled.div`
  font-size: 16px;
  font-weight: 600;
  color: #007D88;
`;

const BalanceInfo = styled.div`
  margin: 5px 0 0 0;
  padding: 0;
`;

const BalanceLabel = styled.div`
  font-size: 12px;
  color: #666;
  margin-bottom: 4px;
`;

const BalanceAmount = styled.div`
  font-size: 14px;
  font-weight: 600;
  color: #333;
  margin-bottom: 4px;
`;

const BalanceError = styled.div`
  font-size: 12px;
  color: #dc3545;
  font-weight: 500;
  margin-top: 4px;
`;

const BalanceSuccess = styled.div`
  font-size: 12px;
  color: #28a745;
  font-weight: 500;
  margin-top: 4px;
`;

const BalanceNote = styled.div`
  font-size: 12px;
  color: #6c757d;
  margin-top: 4px;
`;

export default IncomeModal;
