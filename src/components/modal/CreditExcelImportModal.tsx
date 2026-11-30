import { useState } from "react";
import { isAxiosError } from "axios";
import styled from "styled-components";
import apiClient from "../../api/client";
import { extractErrorMessage } from "../../api/utils/errorMessage";
import DarkCyanButton from "../ui/Buttons/DarkCyanButton";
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
      onClose={close}
      onCancel={close}
      onSave={event => { event.preventDefault(); submit("confirm"); }}
      width="920px"
      saveButtonText="Импортировать договоры"
      cancelButtonText="Закрыть"
      hideSaveButton={finished}
      isSubmitting={busy}
      submittingText="Обрабатываем книгу…"
      isSaveDisabled={!canConfirm}
    >
      <Content>
        <p>Выберите книгу .xlsx или .xlsm с реестром договоров и графиком оставшихся платежей. Укажите одинаковый номер договора в реестре и графике.</p>
        <label>
          Книга Excel
          <input type="file" accept=".xlsx,.xlsm" disabled={busy} onChange={event => selectFile(event.target.files?.[0])} />
        </label>
        {file && <Options>
          <label>Структура книги
            <select value={blockMode ? "blocks" : "tables"} disabled={busy || finished}
              onChange={event => changeMode(event.target.value === "blocks")}>
              <option value="tables">Отдельные таблицы договоров и взносов</option>
              <option value="blocks">Договоры блоками строк</option>
            </select>
          </label>
          {sources.contracts?.preview.sheets.includes(groupedRegister) &&
            <DarkCyanButton type="button" disabled={busy || finished} onClick={useGroupedRegister}>
              Использовать шаблон «Все оформления»
            </DarkCyanButton>}
        </Options>}
        {blockMode && <>
          <p>Выберите колонку с вертикально объединёнными номерами договоров. График читается из строк под первой строкой каждого блока.</p>
          <label>
            <span><input type="checkbox" checked={firstPaymentInNextRow} disabled={busy || finished} onChange={event => {
              setFirstPaymentInNextRow(event.target.checked);
              setResult(undefined);
            }} /> Первый взнос находится в следующей строке после данных договора</span>
          </label>
          <label>
            <span><input type="checkbox" checked={importValidOnly} disabled={busy || finished} onChange={event => {
              setImportValidOnly(event.target.checked);
              setResult(undefined);
            }} /> Импортировать только блоки без ошибок</span>
          </label>
        </>}
        {kinds.map(kind => {
          const source = sourceFor(kind);
          if (!source) return null;
          const previewMatches = source.sheetName === source.preview.sheetName &&
            source.headerRow === String(source.preview.headerRow);

          return (
            <fieldset key={kind} disabled={busy || finished}>
              <legend>{sourceTitles[kind]}</legend>
              {(!blockMode || kind === "contracts") && <Options>
                <label>Лист
                  <select value={source.sheetName} onChange={event =>
                    changeSource(kind, { ...source, sheetName: event.target.value, headerRow: "" })}>
                    {source.preview.sheets.map(sheet => <option key={sheet}>{sheet}</option>)}
                  </select>
                </label>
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
                      <thead><tr><th>Строка</th>{source.preview.columns.map(column =>
                        <th key={column.index}>{column.letter}{column.header && ` · ${column.header}`}</th>
                      )}</tr></thead>
                      <tbody>{source.preview.rows.map(row =>
                        <tr key={row.rowNumber}><th>{row.rowNumber}</th>{row.values.map((value, index) =>
                          <td key={source.preview.columns[index].index}>{value}</td>
                        )}</tr>
                      )}</tbody>
                    </table>
                  </Preview>}
                  <Options>
                    {kind === "contracts" && <label>Поиск существующего клиента
                      <select value={clientField} onChange={event => {
                        setClientField(event.target.value === "clientPhone" ? "clientPhone" : "clientId");
                        const columns = { ...source.columns };
                        delete columns.clientId;
                        delete columns.clientPhone;
                        changeSource(kind, { ...source, columns });
                      }}>
                        <option value="clientId">По ID WayPay</option>
                        <option value="clientPhone">По телефону</option>
                      </select>
                    </label>}
                    {sourceFields(kind).map(field => (
                      <label key={field.key}>
                        {field.label}{field.required ? " *" : ""}
                        <select value={source.columns[field.key] ?? ""} onChange={event => {
                          const columns = { ...source.columns };
                          if (event.target.value) columns[field.key] = Number(event.target.value);
                          else delete columns[field.key];
                          changeSource(kind, { ...source, columns });
                        }}>
                          <option value="">{field.required ? "Выберите колонку" : "Пропустить"}</option>
                          {source.preview.columns.map(column => <option key={column.index} value={column.index}>
                            {column.letter}{column.header && ` · ${column.header}`}
                          </option>)}
                        </select>
                      </label>
                    ))}
                  </Options>
                </>
              )}
            </fieldset>
          );
        })}
        {!finished && <DarkCyanButton type="button" disabled={!canValidate || busy} onClick={() => submit("validate")}>
          Проверить данные
        </DarkCyanButton>}
        {error && <p role="alert">{error}</p>}
        {busy && <p role="status">Обрабатываем книгу…</p>}
        {result && <section aria-live="polite">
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
        </section>}
      </Content>
    </BaseModal>
  );
}

const Content = styled.div`
  display: grid;
  gap: 14px;
  p { margin: 0 0 8px; }
  fieldset { border: 1px solid #dce5eb; border-radius: 8px; min-width: 0; padding: 12px; }
  label { display: grid; gap: 4px; min-width: 0; }
  select, input:not([type="checkbox"]) { width: 100%; min-height: 34px; border: 1px solid #c7d4dc; border-radius: 5px; padding: 4px 8px; }
`;
const Options = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  align-items: end;
  gap: 10px;
`;
const Preview = styled.div`
  overflow: auto;
  max-height: 220px;
  margin: 12px 0;
  th, td { padding: 4px 8px; border-bottom: 1px solid #e7edf0; text-align: left; white-space: nowrap; }
`;
const Issues = styled.ol`max-height: 240px; overflow: auto; padding-left: 24px;`;
