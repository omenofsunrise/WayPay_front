import { useId, useState } from "react";
import { isAxiosError } from "axios";
import styled from "styled-components";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  UploadCloud,
} from "lucide-react";
import apiClient from "../../api/client";
import { extractErrorMessage } from "../../api/utils/errorMessage";
import DarkCyanButton from "../ui/Buttons/DarkCyanButton";
import CustomSelect from "../ui/fields/CustomSelect";
import BaseModal from "./BASE/modalCRUBase";

type SourceKind = "contracts" | "schedule";
type SheetPreview = {
  sheets: string[];
  sheetName: string;
  headerRow: number;
  columns: { index: number; letter: string; header: string }[];
  rows: { rowNumber: number; values: string[] }[];
};
type Source = {
  preview: SheetPreview;
  sheetName: string;
  headerRow: string;
  columns: Record<string, number>;
};
type ImportResult = {
  contracts: number;
  installments: number;
  outstanding: number;
  alreadyImported: number;
  imported: number;
  closed: number;
  errorCount: number;
  errors: { sheet: string; row: number; message: string }[];
};
type Field = { key: string; label: string; required?: boolean };

const fields: Record<SourceKind, Field[]> = {
  contracts: [
    { key: "key", label: "Номер договора", required: true },
    { key: "name", label: "Название" },
    { key: "creditDate", label: "Дата договора", required: true },
    { key: "totalAmount", label: "Общая сумма", required: true },
    { key: "totalClean", label: "Стоимость без надбавки", required: true },
    { key: "firstPayment", label: "Первый взнос" },
    { key: "outstanding", label: "Остаток к оплате", required: true },
    { key: "termMonths", label: "Срок в месяцах" },
  ],
  schedule: [
    { key: "key", label: "Номер договора", required: true },
    { key: "paymentDate", label: "Дата платежа", required: true },
    { key: "amount", label: "Остаток взноса", required: true },
  ],
};
const blockScheduleFields: Field[] = [
  { key: "paymentDate", label: "Дата взноса по графику", required: true },
  { key: "amount", label: "Сумма взноса по графику", required: true },
  { key: "paidAmount", label: "Уже оплачено по взносу" },
];
const groupedRegister = "Все оформления";
const sourceTitles: Record<SourceKind, string> = { contracts: "Договоры", schedule: "График" };
const kinds = ["contracts", "schedule"] as const;
const money = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" });

function sourceFromPreview(preview: SheetPreview): Source {
  return { preview, sheetName: preview.sheetName, headerRow: String(preview.headerRow), columns: {} };
}

function visiblePreviewColumns(preview: SheetPreview) {
  const visible = preview.columns
    .map((column, sourceIndex) => ({ column, sourceIndex }))
    .filter(({ column, sourceIndex }) =>
      column.header.trim() !== "" ||
      preview.rows.some(row => (row.values[sourceIndex] ?? "").trim() !== ""),
    );

  // Для полностью пустого листа сохраняем исходные колонки: пользователь всё
  // равно должен иметь возможность выбрать сопоставление вручную.
  return visible.length > 0
    ? visible
    : preview.columns.map((column, sourceIndex) => ({ column, sourceIndex }));
}

async function sendWorkbook<T>(action: string, file: File, fields: Record<string, string> = {}) {
  const form = new FormData();
  form.append("file", file);
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return (await apiClient.post<T>(`/Credit/import/${action}`, form, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 60_000,
  })).data;
}

export default function CreditExcelImportModal({
  onClose, onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const fileInputId = useId();
  const [file, setFile] = useState<File>();
  const [sources, setSources] = useState<Partial<Record<SourceKind, Source>>>({});
  const [clientField, setClientField] = useState<"clientId" | "clientPhone">("clientId");
  const [blockMode, setBlockMode] = useState(false);
  const [firstPaymentInNextRow, setFirstPaymentInNextRow] = useState(false);
  const [importValidOnly, setImportValidOnly] = useState(false);
  const [result, setResult] = useState<ImportResult>();
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const sourceFields = (kind: SourceKind): Field[] => {
    if (kind === "schedule") return blockMode ? blockScheduleFields : fields.schedule;
    return [
      { key: clientField, label: clientField === "clientId" ? "ID клиента" : "Телефон клиента", required: true },
      ...fields.contracts.map(field => field.key === "firstPayment" && blockMode && firstPaymentInNextRow
        ? { ...field, required: true }
        : field),
    ];
  };

  const sourceFor = (kind: SourceKind) => {
    if (kind !== "schedule" || !blockMode) return sources[kind];
    const source = sources.contracts;
    return source && { ...source, columns: sources.schedule?.columns ?? {} };
  };

  const canValidate = !!file && kinds.every(kind => {
    const source = sourceFor(kind);
    return !!source && source.sheetName === source.preview.sheetName &&
      source.headerRow === String(source.preview.headerRow) &&
      sourceFields(kind).every(field => !field.required || source.columns[field.key] > 0);
  });
  const canConfirm = canValidate && !!result?.contracts &&
    (!result.errorCount || (blockMode && importValidOnly)) && !finished && !busy;

  const run = async (operation: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try {
      await operation();
    } catch (failure) {
      if (isAxiosError<ImportResult>(failure) && failure.response?.status === 422 && failure.response.data?.errors) {
        setResult(failure.response.data);
      } else {
        setError(extractErrorMessage(failure, "Не удалось обработать книгу."));
      }
    } finally {
      setBusy(false);
    }
  };

  const selectFile = (next?: File) => {
    setFile(next);
    setSources({});
    setBlockMode(false);
    setFirstPaymentInNextRow(false);
    setImportValidOnly(false);
    setResult(undefined);
    setFinished(false);
    setError("");
    if (!next) return;
    void run(async () => {
      const contracts = await sendWorkbook<SheetPreview>("preview", next);
      const schedule = contracts.sheets.length > 1
        ? await sendWorkbook<SheetPreview>("preview", next, { sheetName: contracts.sheets[1] })
        : contracts;
      setSources({ contracts: sourceFromPreview(contracts), schedule: sourceFromPreview(schedule) });
    });
  };

  const changeSource = (kind: SourceKind, source: Source) => {
    setSources(current => ({ ...current, [kind]: source }));
    setResult(undefined);
    setFinished(false);
  };

  const refreshSource = (kind: SourceKind, source: Source) => {
    if (!file) return;
    void run(async () => {
      const preview = await sendWorkbook<SheetPreview>("preview", file, {
        sheetName: source.sheetName,
        ...(source.headerRow.trim() && { headerRow: source.headerRow }),
      });
      if (blockMode && kind === "contracts") {
        const source = sourceFromPreview(preview);
        setSources({ contracts: source, schedule: source });
      } else {
        changeSource(kind, sourceFromPreview(preview));
      }
    });
  };

  const useGroupedRegister = () => {
    if (!file) return;
    void run(async () => {
      const preview = await sendWorkbook<SheetPreview>("preview", file, { sheetName: groupedRegister, headerRow: "2" });
      const header = (index: number) => preview.columns.find(column => column.index === index)?.header ?? "";
      if (!/телефон/i.test(header(3)) || !/срок/i.test(header(8)) || !/дата договора/i.test(header(9)) ||
          !/сумма договора/i.test(header(10)) || !/задолженность/i.test(header(11)) || !/себестоимость/i.test(header(13))) {
        setError("Колонки листа «Все оформления» не совпадают с шаблоном. Выберите режим блоков и сопоставьте их вручную.");
        return;
      }

      const source = sourceFromPreview(preview);
      setSources({
        contracts: { ...source, columns: {
          key: 1, clientPhone: 3, termMonths: 8, creditDate: 9,
          totalAmount: 10, firstPayment: 10, outstanding: 11, totalClean: 13,
        } },
        schedule: { ...source, columns: { paymentDate: 9, amount: 10, paidAmount: 11 } },
      });
      setClientField("clientPhone");
      setBlockMode(true);
      setFirstPaymentInNextRow(true);
      setImportValidOnly(false);
      setResult(undefined);
      setFinished(false);
    });
  };

  const changeMode = (blocks: boolean) => {
    setBlockMode(blocks);
    setFirstPaymentInNextRow(false);
    setImportValidOnly(false);
    setSources(current => Object.fromEntries(
      Object.entries(current).map(([kind, source]) => [kind, { ...source, columns: {} }]),
    ));
    setResult(undefined);
    setFinished(false);
  };

  const submit = (action: "validate" | "confirm") => {
    if (!file || !canValidate || busy) return;
    if (action === "confirm" && !canConfirm) return;

    const mapping = Object.fromEntries(kinds.map(kind => {
      const { preview, columns } = sourceFor(kind)!;
      return [kind, { sheetName: preview.sheetName, headerRow: preview.headerRow, columns }];
    }));
    setResult(undefined);
    void run(async () => {
      const response = await sendWorkbook<ImportResult>(action, file, {
        mapping: JSON.stringify({
          ...mapping,
          ...(blockMode && { blocks: { firstPaymentInNextRow, importValidOnly } }),
        }),
      });
      setResult(response);
      if (action === "confirm") {
        setFinished(true);
        onImported();
      }
    });
  };

  const close = () => { if (!busy) onClose(); };

  return (
    <BaseModal
      title="Импорт договоров из Excel"
      subtitle="Загрузите книгу и сопоставьте колонки перед импортом"
      onClose={close}
      onCancel={close}
      onSave={event => { event.preventDefault(); submit("confirm"); }}
      width="960px"
      maxHeight="calc(100vh - 32px)"
      saveButtonText="Импортировать договоры"
      cancelButtonText="Закрыть"
      hideSaveButton={finished}
      isSubmitting={busy}
      submittingText="Обрабатываем книгу…"
      isSaveDisabled={!canConfirm}
    >
      <Content>
        <HelperText>
          В реестре договоров и графике платежей должен использоваться одинаковый номер договора.
        </HelperText>

        <FileInput
          id={fileInputId}
          type="file"
          accept=".xlsx,.xlsm"
          disabled={busy}
          onChange={event => selectFile(event.target.files?.[0])}
        />
        <UploadArea htmlFor={fileInputId} $disabled={busy}>
          <UploadIcon><UploadCloud size={22} /></UploadIcon>
          <UploadCopy>
            <strong>{file ? file.name : "Выберите книгу Excel"}</strong>
            <span>{file ? "Нажмите, чтобы выбрать другой файл" : "Форматы .xlsx и .xlsm"}</span>
          </UploadCopy>
          {file && <FileBadge><FileSpreadsheet size={16} /> Файл выбран</FileBadge>}
        </UploadArea>

        {file && <SectionCard>
          <SectionHeading>
            <span>Структура книги</span>
            <small>Выберите способ расположения договоров и платежей</small>
          </SectionHeading>
          <Options>
          <SelectField>
            <FieldLabel>Формат данных</FieldLabel>
            <CustomSelect<"tables" | "blocks">
              value={blockMode ? "blocks" : "tables"}
              disabled={busy || finished}
              dropdownInPortal
              onChange={event => changeMode(event.target.value === "blocks")}
              options={[
                { value: "tables", label: "Отдельные таблицы договоров и взносов" },
                { value: "blocks", label: "Договоры блоками строк" },
              ]}
            />
          </SelectField>
          {sources.contracts?.preview.sheets.includes(groupedRegister) &&
            <DarkCyanButton type="button" disabled={busy || finished} onClick={useGroupedRegister}>
              Использовать шаблон «Все оформления»
            </DarkCyanButton>}
          </Options>
        </SectionCard>}
        {blockMode && <SectionCard>
          <SectionHeading>
            <span>Настройка блоков</span>
            <small>График будет прочитан из строк под первой строкой каждого договора</small>
          </SectionHeading>
          <ToggleList>
          <ToggleRow>
            <input type="checkbox" checked={firstPaymentInNextRow} disabled={busy || finished} onChange={event => {
              setFirstPaymentInNextRow(event.target.checked);
              setResult(undefined);
            }} />
            <span><strong>Первый взнос в следующей строке</strong><small>Использовать строку после основных данных договора</small></span>
          </ToggleRow>
          <ToggleRow>
            <input type="checkbox" checked={importValidOnly} disabled={busy || finished} onChange={event => {
              setImportValidOnly(event.target.checked);
              setResult(undefined);
            }} />
            <span><strong>Импортировать только корректные блоки</strong><small>Строки с ошибками будут пропущены</small></span>
          </ToggleRow>
          </ToggleList>
        </SectionCard>}
        {kinds.map(kind => {
          const source = sourceFor(kind);
          if (!source) return null;
          const visibleColumns = visiblePreviewColumns(source.preview);
          const previewMatches = source.sheetName === source.preview.sheetName &&
            source.headerRow === String(source.preview.headerRow);

          return (
            <SourceFieldset key={kind} disabled={busy || finished}>
              <legend>{sourceTitles[kind]}</legend>
              {(!blockMode || kind === "contracts") && <Options>
                <SelectField>
                  <FieldLabel>Лист</FieldLabel>
                  <CustomSelect
                    value={source.sheetName}
                    dropdownInPortal
                    onChange={event =>
                      changeSource(kind, { ...source, sheetName: event.target.value, headerRow: "" })}
                    options={source.preview.sheets.map(sheet => ({ value: sheet, label: sheet }))}
                  />
                </SelectField>
                <label>Строка заголовков (0 — без заголовков)
                  <input type="number" min={0} max={1048576} value={source.headerRow}
                    onChange={event => changeSource(kind, { ...source, headerRow: event.target.value })} />
                </label>
                {!previewMatches &&
                  <DarkCyanButton type="button" onClick={() => refreshSource(kind, source)}>Показать колонки</DarkCyanButton>}
              </Options>}
              {previewMatches && (
                <>
                  {(!blockMode || kind === "contracts") && <Preview>
                    <table>
                      <thead><tr><th>Строка</th>{visibleColumns.map(({ column }) =>
                        <th key={column.index}>{column.letter}{column.header && ` · ${column.header}`}</th>
                      )}</tr></thead>
                      <tbody>{source.preview.rows.map(row =>
                        <tr key={row.rowNumber}><th>{row.rowNumber}</th>{visibleColumns.map(({ column, sourceIndex }) =>
                          <td key={column.index}>{row.values[sourceIndex] ?? ""}</td>
                        )}</tr>
                      )}</tbody>
                    </table>
                  </Preview>}
                  <Options>
                    {kind === "contracts" && <SelectField>
                      <FieldLabel>Поиск существующего клиента</FieldLabel>
                      <CustomSelect<"clientId" | "clientPhone">
                        value={clientField}
                        dropdownInPortal
                        onChange={event => {
                        setClientField(event.target.value);
                        const columns = { ...source.columns };
                        delete columns.clientId;
                        delete columns.clientPhone;
                        changeSource(kind, { ...source, columns });
                      }}
                        options={[
                          { value: "clientId", label: "По ID WayPay" },
                          { value: "clientPhone", label: "По телефону" },
                        ]}
                      />
                    </SelectField>}
                    {sourceFields(kind).map(field => (
                      <SelectField key={field.key}>
                        <FieldLabel>{field.label}{field.required ? " *" : ""}</FieldLabel>
                        <CustomSelect<number>
                          value={source.columns[field.key] ?? 0}
                          placeholder={field.required ? "Выберите колонку" : "Пропустить"}
                          dropdownInPortal
                          onChange={event => {
                          const columns = { ...source.columns };
                          if (event.target.value) columns[field.key] = Number(event.target.value);
                          else delete columns[field.key];
                          changeSource(kind, { ...source, columns });
                        }}
                          options={[
                            { value: 0, label: field.required ? "Выберите колонку" : "Пропустить" },
                            ...visibleColumns.map(({ column }) => ({
                              value: column.index,
                              label: `${column.letter}${column.header ? ` · ${column.header}` : ""}`,
                            })),
                          ]}
                        />
                      </SelectField>
                    ))}
                  </Options>
                </>
              )}
            </SourceFieldset>
          );
        })}
        {!finished && <ValidateButton type="button" disabled={!canValidate || busy} onClick={() => submit("validate")}>
          <CheckCircle2 size={17} /> Проверить данные
        </ValidateButton>}
        {error && <StatusBox $tone="error" role="alert"><AlertCircle size={18} /><div>{error}</div></StatusBox>}
        {busy && <StatusBox $tone="info" role="status"><UploadCloud size={18} /><div>Обрабатываем книгу…</div></StatusBox>}
        {result && <ResultBox aria-live="polite" $success={finished}>
          {finished ? <CheckCircle2 size={20} /> : <FileSpreadsheet size={20} />}
          <ResultContent>
          {finished
            ? <p>Импортировано договоров: {result.imported}.</p>
            : <p>К импорту: {result.contracts} договоров, {result.installments} взносов, остаток {money.format(result.outstanding)}.</p>}
          {result.closed > 0 && <p>Пропущено закрытых договоров с нулевым остатком: {result.closed}.</p>}
          {result.alreadyImported > 0 && <p>Ранее импортировано: {result.alreadyImported}.</p>}
          {result.errorCount > 0 && <>
            <p>Ошибок: {result.errorCount}. {blockMode && importValidOnly
              ? "Блоки с ошибками пропускаются."
              : "Исправьте данные и повторите проверку."}</p>
            <Issues>{result.errors.map((issue, index) =>
              <li key={index}>{issue.sheet}, строка {issue.row}. {issue.message}</li>
            )}</Issues>
          </>}
          </ResultContent>
        </ResultBox>}
      </Content>
    </BaseModal>
  );
}

const Content = styled.div`
  display: grid;
  gap: 16px;
  padding-bottom: 18px;
  color: #1f2937;

  p { margin: 0; }
  label { display: grid; gap: 6px; min-width: 0; font-size: 13px; color: #475569; }
  input:not([type="checkbox"]):not([type="file"]) {
    width: 100%;
    min-height: 40px;
    box-sizing: border-box;
    border: 1px solid #d5dee5;
    border-radius: 8px;
    padding: 8px 10px;
    background: #fff;
    color: #1f2937;
    font: inherit;
    outline: none;
    transition: border-color .2s ease, box-shadow .2s ease;
  }
  input:not([type="checkbox"]):not([type="file"]):focus {
    border-color: #078b96;
    box-shadow: 0 0 0 3px rgba(7, 139, 150, .12);
  }
`;

const HelperText = styled.p`
  color: #667085;
  font-size: 14px;
  line-height: 1.5;
`;

const FileInput = styled.input`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
`;

const UploadArea = styled.label<{ $disabled: boolean }>`
  display: flex !important;
  grid-template-columns: unset !important;
  align-items: center;
  gap: 12px !important;
  min-height: 72px;
  padding: 14px 16px;
  box-sizing: border-box;
  border: 1px dashed #91aab2;
  border-radius: 10px;
  background: #f7fbfb;
  cursor: ${({ $disabled }) => $disabled ? "not-allowed" : "pointer"};
  opacity: ${({ $disabled }) => $disabled ? .65 : 1};
  transition: border-color .2s ease, background .2s ease;

  &:hover { border-color: #078b96; background: #f0f9f9; }
`;

const UploadIcon = styled.span`
  width: 42px;
  height: 42px;
  flex: 0 0 42px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  color: #078b96;
  background: #e6f5f5;
`;

const UploadCopy = styled.span`
  display: grid;
  gap: 3px;
  min-width: 0;
  flex: 1;
  strong { color: #1f2937; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  span { color: #7b8794; font-size: 12px; }
`;

const FileBadge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  padding: 6px 9px;
  border-radius: 999px;
  color: #087c86;
  background: #e5f5f5;
  font-size: 12px;
  font-weight: 600;

  @media (max-width: 560px) { display: none; }
`;

const SectionCard = styled.section`
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 1px solid #e1e8ed;
  border-radius: 10px;
  background: #fbfcfd;
`;

const SectionHeading = styled.div`
  display: grid;
  gap: 2px;
  span { font-size: 14px; font-weight: 600; color: #1f2937; }
  small { font-size: 12px; color: #83909d; }
`;

const SelectField = styled.div`
  display: grid;
  gap: 6px;
  min-width: 0;
`;

const FieldLabel = styled.span`
  color: #475569;
  font-size: 13px;
  line-height: 1.35;
`;

const ToggleList = styled.div`
  display: grid;
  gap: 8px;
`;

const ToggleRow = styled.label`
  display: flex !important;
  align-items: flex-start;
  grid-template-columns: unset !important;
  gap: 10px !important;
  padding: 10px 12px;
  border: 1px solid #e3eaee;
  border-radius: 8px;
  background: #fff;
  cursor: pointer;
  input { margin-top: 3px; accent-color: #078b96; }
  span { display: grid; gap: 2px; }
  strong { color: #344054; font-size: 13px; font-weight: 600; }
  small { color: #83909d; font-size: 12px; }
`;

const SourceFieldset = styled.fieldset`
  min-width: 0;
  margin: 0;
  padding: 14px;
  border: 1px solid #dce5eb;
  border-radius: 10px;
  background: #fff;
  legend { padding: 0 7px; color: #243142; font-size: 14px; font-weight: 600; }
`;
const Options = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  align-items: end;
  gap: 12px;

  & > button { min-height: 40px; margin: 0; }
`;
const Preview = styled.div`
  overflow: auto;
  max-height: 220px;
  margin: 12px 0;
  border: 1px solid #e4eaee;
  border-radius: 8px;
  th, td { padding: 7px 9px; border-bottom: 1px solid #e7edf0; text-align: left; white-space: nowrap; font-size: 12px; }
  th { position: sticky; top: 0; background: #f7f9fa; color: #526170; }
`;
const Issues = styled.ol`max-height: 240px; overflow: auto; padding-left: 24px;`;

const ValidateButton = styled(DarkCyanButton)`
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 40px;
  margin: 0;
`;

const StatusBox = styled.div<{ $tone: "error" | "info" }>`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid ${({ $tone }) => $tone === "error" ? "#f2c8ce" : "#bfe1e4"};
  border-radius: 9px;
  color: ${({ $tone }) => $tone === "error" ? "#b4233b" : "#087c86"};
  background: ${({ $tone }) => $tone === "error" ? "#fff6f7" : "#f1fafa"};
  font-size: 13px;
`;

const ResultBox = styled.section<{ $success: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 14px;
  border: 1px solid ${({ $success }) => $success ? "#b8e3ce" : "#bfe1e4"};
  border-radius: 10px;
  color: ${({ $success }) => $success ? "#157347" : "#087c86"};
  background: ${({ $success }) => $success ? "#f1fbf6" : "#f1fafa"};
`;

const ResultContent = styled.div`
  display: grid;
  gap: 7px;
  min-width: 0;
  color: #344054;
  font-size: 13px;
`;
